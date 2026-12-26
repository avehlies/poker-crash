# Deploying to Amazon EC2

This guide runs Poker Crash on its own EC2 server at pokercrash.com: one
Arm server running k3s, with Cloudflare in front. Publishing a GitHub release
deploys; merging to `main` doesn't.

It follows the structure of
[bringo-terraform](https://github.com/avehlies/bringo-terraform) but shares
nothing with it. Poker Crash has its own AWS account, state bucket, budget alert,
GitHub sign-in for AWS, Cloudflare zone and Cloudflare token.

```
player ──► Cloudflare (DNS, TLS, proxy; free)
              │  HTTPS, Origin CA certificate; port 443 open to Cloudflare's IP ranges only
              ▼
   EC2 t4g.small, us-east-2 · k3s
   Traefik ingress ──► web ×2 (nginx serving the game)

player ──► API Gateway ──► intake Lambda ──► SNS ──► SQS ──► Discord Lambda ──► Discord
           (a finished Daily Tide, if the player agreed to post it)
```

| Path | What |
| --- | --- |
| `terraform/bootstrap/` | One-time setup: the S3 bucket for Terraform state, and a $15/month budget alert. Uses local state |
| `terraform/aws/` | EC2 and Elastic IP, security group, IAM (server role, GitHub OIDC provider and deploy role), ECR, the release bucket, the origin certificate, Cloudflare DNS and TLS, and the Discord score service |
| `services/intake/` | The intake Lambda: replays a finished Daily Tide to work out its score |
| `deploy/k3s/base/` | Kubernetes manifests (kustomize) |
| `deploy/k3s/host/poker-crash-deploy.sh` | Runs on the server: syncs the certificate and ECR login, applies a release, waits for the rollout |
| `.github/workflows/deploy.yml` | On a published release: runs CI, builds the arm64 image, pushes it to ECR, deploys through SSM Run Command |

HTTPS matters: browsers allow offline play and installing only over HTTPS, and
may hide controllers from pages without it.

Two things are simpler than in bringo. You apply the Terraform yourself, as no
workflow plans or applies it. And there is no Valkey, Grafana or uptime alarm,
because the game is a static site. Discord only gets [Daily Tide scores](#discord-scores).

## Monthly cost (us-east-2)

| Item | Cost |
| --- | --- |
| t4g.small Spot | about $4-5 (on-demand would be $12.26) |
| Elastic IP | $3.65 |
| 12 GB gp3 disk | $0.96 |
| ECR, S3, Parameter Store, Budgets | a few cents |
| Discord scores: API Gateway, Lambda, SNS, SQS, DynamoDB | under $1 at normal traffic |
| Cloudflare | $0 |
| **Total** | **about $9-10** |

The whole account should cost about this much, as nothing else runs in it. Spot
prices move, and traffic out of AWS is free up to 100 GB a month. The budget
alert emails you at 80% and 100% of $15.

AWS's sign-up credits are only for new customers, so don't count on them if you
already have another AWS account.

A Spot server stops when AWS needs the capacity and starts again when there is
some. The site is down in between, though players who have opened the game before
can keep playing offline. Set `spot = false` in `terraform.tfvars` to avoid that
for about $8 more. Changing it replaces the server.

## One-time setup

You need Node.js 22.12 or newer, Terraform 1.10 or newer, AWS CLI 2.32 or newer with the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html),
and `gh`.

### 1. Create the AWS account

1. [Create an account](https://signin.aws.amazon.com/signup?request_type=register)
   with an email address that no other AWS account uses. An alias such as
   `you+pokercrash@example.com` works if your provider supports it. Don't create
   it from inside another account's AWS Organizations, which would join the two
   accounts' billing.
2. Choose the **Paid** plan. An account on the Free plan is closed after six
   months, or when its credits run out.
3. Turn on MFA for the root user, under **Security credentials** in the account
   menu.
4. In **IAM → Users**, create a user for yourself with console access and the
   `AdministratorAccess` policy, and turn on MFA for it too. Use this user from now
   on, not root.
5. Sign in on your computer under a profile of its own:

   ```sh
   aws login --profile poker-crash-login
   ```

   Terraform reads that sign-in through a second profile:

   ```sh
   aws configure set region us-east-2 --profile poker-crash
   aws configure set credential_process "aws configure export-credentials --profile poker-crash-login --format process" --profile poker-crash
   ```

**In every new terminal,** choose the profile first, so nothing goes to another
account:

```sh
export AWS_PROFILE=poker-crash
aws sts get-caller-identity --query Account --output text
```

That prints the account ID, which the next steps need. Terraform also checks it,
and refuses to run against any other account. When the sign-in runs out, after 12
hours at most, run the `aws login` command again.

### 2. Bootstrap (state bucket and budget alert)

```sh
cd terraform/bootstrap
cp terraform.tfvars.example terraform.tfvars  # aws_account_id and budget_email
terraform init
terraform apply
```

It prints `state_bucket`, which step 4 needs. This folder keeps its own state in a
local `terraform.tfstate`. Git ignores it, so keep a copy somewhere safe.

### 3. Move DNS to Cloudflare

pokercrash.com gets its own zone in Cloudflare, separate from any other domain.

1. In Cloudflare: **Add a domain** → `pokercrash.com` → **Free** plan. It imports
   any existing records and shows two nameservers. Delete imported `A`, `AAAA` or
   `CNAME` records for `pokercrash.com` and `www`, which are usually the
   registrar's parking page. Terraform adds the right ones.
2. Where you bought the domain, turn off DNSSEC if it is on, then replace the
   nameservers with Cloudflare's two. In Namecheap that is **Domain List →
   pokercrash.com → Manage → Nameservers → Custom DNS**. If you bought it from
   Cloudflare, skip this step.
3. Wait for Cloudflare's email saying the zone is active. It often takes under an
   hour, but can take a day. To check, this should list Cloudflare's nameservers:

   ```sh
   dig +short NS pokercrash.com
   ```

4. Copy the **Zone ID** from the zone's Overview page.
5. Create a token under **My Profile → API Tokens → Create Token → Custom**,
   scoped to the `pokercrash.com` zone, with these permissions:
   - Zone · DNS · Edit
   - Zone · Zone Settings · Edit
   - Zone · SSL and Certificates · Edit
   - Zone · Single Redirect · Edit (sends `www` to the main address)

### 4. Create the server

Terraform uploads a small Lambda that is built from the game's own code, so build
that first:

```sh
cd ../..
npm ci
npm run build:intake
cd terraform/aws
cp backend.hcl.example backend.hcl            # bucket = state_bucket from step 2
cp terraform.tfvars.example terraform.tfvars  # aws_account_id and cloudflare_zone_id
export CLOUDFLARE_API_TOKEN=...
terraform init -backend-config=backend.hcl
terraform plan
terraform apply
```

Terraform also sets the zone to Full (strict) TLS and Always Use HTTPS, and
redirects `www.pokercrash.com` to `pokercrash.com`. The redirect happens in
Cloudflare, so it works before the game is deployed.

The server installs k3s on first boot, which takes about 2 minutes. Until the
first deploy, the site shows an error.

### 5. GitHub

From `terraform/aws`:

```sh
gh api -X PUT repos/avehlies/poker-crash/environments/production
terraform output -raw github_variables_commands | sh
```

Check how GitHub identifies this repository to AWS:

```sh
gh api repos/avehlies/poker-crash/actions/oidc/customization/sub
```

If that shows `"use_immutable_subject": true`, copy `sub_claim_prefix` into
`terraform.tfvars` as `github_oidc_sub_prefix`, and run `terraform apply` again.
Without it, AWS refuses the Deploy workflow.

Optional: for a Pushover message after each deploy, create an application for
Poker Crash in Pushover, then set its token and your user key:

```sh
gh secret set PUSHOVER_APP_TOKEN --repo avehlies/poker-crash --env production
gh secret set PUSHOVER_USER_KEY --repo avehlies/poker-crash --env production
```

### 6. Discord webhook

The game can post Daily Tide scores to a Discord channel. To set that up:

1. In Discord, open the channel's **Edit Channel → Integrations → Webhooks**,
   create a webhook and copy its URL. Anyone with that URL can post to the channel,
   so don't put it in the repository or in a GitHub variable.
2. Store it in AWS:

   ```sh
   aws ssm put-parameter --region us-east-2 --overwrite --type SecureString \
     --name /poker-crash/discord/daily-scores-webhook --value '<webhook URL>'
   ```

3. Send a test message, from `terraform/aws`:

   ```sh
   aws sns publish --region us-east-2 --topic-arn "$(terraform output -raw daily_scores_topic_arn)" \
     --message '{"event_type":"daily.finished","day":1,"name":"Salty Otter","score":4200,"time_up":true,"seconds":180}'
   ```

To leave the feature out instead, delete the variable that step 5 set. The game
then has no trace of it:

```sh
gh variable delete SCORES_URL --repo avehlies/poker-crash --env production
```

### 7. First deploy

```sh
gh release create v1.0.0 --repo avehlies/poker-crash --target main --generate-notes
gh run watch --repo avehlies/poker-crash
```

Then open https://pokercrash.com.

## How a deploy works

1. Publishing a release runs the usual CI checks on the tagged commit.
   Pre-releases and drafts don't deploy.
2. The workflow builds the `linux/arm64` image and pushes it to ECR, tagged with
   the commit SHA. If that image is already there, it skips the build.
3. It uploads the rendered manifests and `poker-crash-deploy.sh` to
   `s3://poker-crash-deploy-…/releases/<sha>/`, and runs the script on the server
   through SSM.
4. New pods start before old ones stop, so the site stays up.
5. It checks `/healthz` through Cloudflare, then writes the SHA to
   `s3://…/current`. If the apply or the check fails, it goes back to the release
   that was live before, and the job still ends as failed.

Players keep the old version until they have closed every tab of it, as the game
works offline.

**Rolling back:** run Deploy on an earlier tag. The last 10 images are kept, and
an older one is rebuilt.

```sh
gh workflow run deploy.yml --repo avehlies/poker-crash --ref v1.0.0
```

## Discord scores

After a player's first finished run of the day's tide, the results offer **Post to
Discord**. Nothing is sent until they agree. From then on their daily score posts by
itself, under a nickname from the game such as "Salty Otter", until they turn it off
in Settings. Practice runs and tides played late are never posted.

The browser sends the player's moves, not a score. The intake Lambda replays them on
that day's tiles and works out the score itself. It also limits what it accepts:

- 5 requests a second in total, and 20 a day from one address
- 300 posts a day
- each run once, and only while its day is today somewhere on earth

This does not stop a program that plays the game, someone replaying a day in private
windows until a run goes well, or someone using many addresses to fill the 300 posts.
To count requests, it keeps a scrambled form of the caller's IP address, which
DynamoDB deletes a few days later.

**When the game's rules or tile dealing change,** run `npm run build:intake` and
`terraform apply` along with the release. Until both are done, real scores are refused.

**Changing `SCORES_URL`** takes effect with the next release of a new commit, as the
address is built into the game.

**Hosting somewhere else:** only `https://pokercrash.com` may post scores. A copy
built without `VITE_SCORES_URL`, as the Compose files do, doesn't offer it.

**Too much traffic:** the limits keep a nonstop flood to roughly $25 a month (an
estimate), and the budget alert would email you. To shut the intake at once:

```sh
aws lambda put-function-concurrency --region us-east-2 --function-name poker-crash-score-intake --reserved-concurrent-executions 0
```

`aws lambda delete-function-concurrency` with the same region and name opens it again.

## Day to day

**Changing the infrastructure:** edit `terraform/aws`, run `npm run build:intake`
in the repository's main folder, then `terraform plan` and `terraform apply`. If `user_data.sh.tftpl` changed, this replaces the server, and
the new one deploys the live release by itself.

**Shell on the server** (no SSH, no port 22), from `terraform/aws`:

```sh
aws ssm start-session --region us-east-2 --target "$(terraform output -raw instance_id)"
```

Then, on the server:

```sh
sudo -i
kubectl -n poker-crash get pods
kubectl -n poker-crash logs deployment/web
```

**Tearing it down:**

```sh
terraform destroy
```

This removes everything in `terraform/aws`, including the images and releases.
Check in the EC2 console that the Spot request is gone too, as an open one can
start a new server. The state bucket and budget stay. To remove everything, close
the AWS account.

## If something goes wrong

**"Assuming role with OIDC" keeps retrying.** The subject prefix is missing or
wrong. See [step 5](#5-github).

**Terraform says "AWS account ID not allowed".** Your terminal is signed in to
another account. Run `export AWS_PROFILE=poker-crash`.

**Terraform says "MaxSpotInstanceCountExceeded" or "VcpuLimitExceeded".** New
accounts can have low limits. Ask for at least 2 vCPUs under **Service Quotas →
Amazon EC2**, for "All Standard Spot Instance Requests", or set `spot = false`.

**Cloudflare shows error 521 or 522.** The server is not answering. It may be
starting, or a Spot server may be stopped. Check its state in the EC2 console.

**Cloudflare shows error 526.** The server is up but has no valid certificate,
which is normal before the first deploy. Afterwards, run
`poker-crash-deploy secrets` on the server as root.

**Scores don't reach Discord.** If the game says "Posted" but nothing appears, the
webhook is probably missing or wrong. Read the log, then store the URL again as in
[step 6](#6-discord-webhook). A new URL can take a while to be noticed, as the Lambda
remembers the old one until it restarts.

```sh
aws logs tail /aws/lambda/poker-crash-daily-scores --region us-east-2 --since 1h
```

If the game says the score couldn't be checked, the intake is older or newer than
the game. Build and apply it again.

**The site shows 404 or 503.** Nothing is deployed, or the pods are not ready.
Look at the pods as shown above. If k3s itself is missing, read
`/var/log/poker-crash-bootstrap.log`.
