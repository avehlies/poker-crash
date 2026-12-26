# Deploying to Amazon EC2

This guide runs Poker Crash on its own EC2 server at pokercrash.com, set up the
same way as [bringo](https://github.com/avehlies/bringo-terraform): one Arm
server running k3s, with Cloudflare in front. Publishing a GitHub release
deploys; merging to `main` doesn't.

```
player ──► Cloudflare (DNS, TLS, proxy; free)
              │  HTTPS, Origin CA certificate; port 443 open to Cloudflare's IP ranges only
              ▼
   EC2 t4g.small, us-east-2 · k3s
   Traefik ingress ──► web ×2 (nginx serving the game)
```

| Path | What |
| --- | --- |
| `terraform/aws/` | EC2 and Elastic IP, security group, IAM (server role, GitHub OIDC deploy role), ECR, the release bucket, the origin certificate, and Cloudflare DNS and TLS |
| `deploy/k3s/base/` | Kubernetes manifests (kustomize) |
| `deploy/k3s/host/poker-crash-deploy.sh` | Runs on the server: syncs the certificate and ECR login, applies a release, waits for the rollout |
| `.github/workflows/deploy.yml` | On a published release: runs CI, builds the arm64 image, pushes it to ECR, deploys through SSM Run Command |

HTTPS matters: browsers allow offline play and installing only over HTTPS, and
may hide controllers from pages without it.

## What differs from bringo

- The Terraform is in this repository, and you apply it yourself. There is no
  workflow that plans or applies it.
- There is no `bootstrap/`. It uses the state bucket, budget alert and GitHub
  OIDC provider that bringo-terraform already made, so it goes in the same AWS
  account. For a different account, see
  [Using another AWS account](#using-another-aws-account).
- There is no Valkey, Grafana, Discord feed or uptime alarm. The game is a static
  site with no secrets of its own.

## Monthly cost (us-east-2)

| Item | Cost |
| --- | --- |
| t4g.small Spot | about $4-5 (on-demand would be $12.26) |
| Elastic IP | $3.65 |
| 12 GB gp3 disk | $0.96 |
| ECR, S3, Parameter Store | a few cents |
| Cloudflare | $0 |
| **Total** | **about $9-10** |

These are the figures from bringo-terraform's README, and come on top of what
bringo costs. **bringo's budget alert covers the whole AWS account,** so raise
`monthly_budget_usd` there or it will go off.

A Spot server stops when AWS needs the capacity and starts again when there is
some. The site is down in between, though players who have opened the game before
can keep playing offline. Set `spot = false` in `terraform.tfvars` to avoid that
for about $8 more. Changing it replaces the server.

## One-time setup

You need Terraform 1.10 or newer, AWS CLI v2 with the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html),
`gh`, and AWS credentials allowed to create IAM, EC2, S3, ECR and SSM resources.

### 1. Move DNS to Cloudflare

pokercrash.com gets its own zone in Cloudflare, separate from bringo.games. The
same Cloudflare account can hold both.

1. In Cloudflare: **Add a domain** → `pokercrash.com` → **Free** plan. It imports
   any existing records and shows two nameservers. Delete imported `A`, `AAAA` or
   `CNAME` records for `pokercrash.com` itself, which are usually the
   registrar's parking page. Terraform adds the right one.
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
   scoped to the `pokercrash.com` zone, with **Zone · DNS · Edit**, **Zone · Zone
   Settings · Edit** and **Zone · SSL and Certificates · Edit**. bringo's token
   won't work here, as it only covers bringo.games.

### 2. Create the server

```sh
cd terraform/aws
cp backend.hcl.example backend.hcl            # bucket = bringo's state bucket
cp terraform.tfvars.example terraform.tfvars  # cloudflare_zone_id = ...
export CLOUDFLARE_API_TOKEN=...
terraform init -backend-config=backend.hcl
terraform plan
terraform apply
```

The state bucket is the `bucket` in bringo-terraform's `aws/backend.hcl`. The
state is saved under its own key, `poker-crash/aws.tfstate`.

Terraform also sets the zone to Full (strict) TLS and Always Use HTTPS. Only
`pokercrash.com` gets a DNS record, not `www.pokercrash.com`.

The server installs k3s on first boot, which takes about 2 minutes. Until the
first deploy, the site shows an error.

### 3. GitHub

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

Optional: for a Pushover message after each deploy, set the same secrets as
bringo:

```sh
gh secret set PUSHOVER_APP_TOKEN --repo avehlies/poker-crash --env production
gh secret set PUSHOVER_USER_KEY --repo avehlies/poker-crash --env production
```

### 4. First deploy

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

## Day to day

**Changing the infrastructure:** edit `terraform/aws`, then `terraform plan` and
`terraform apply`. If `user_data.sh.tftpl` changed, this replaces the server, and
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

This removes everything in `terraform/aws`, including the images and releases,
and leaves bringo alone. Check in the EC2 console that the Spot request is gone
too, as an open one can start a new server.

## If something goes wrong

**"Assuming role with OIDC" keeps retrying.** The subject prefix is missing or
wrong. See [step 3](#3-github).

**Terraform says the OIDC provider was not found.** The account has none. Set
`create_github_oidc_provider = true`.

**Cloudflare shows error 521 or 522.** The server is not answering. It may be
starting, or a Spot server may be stopped. Check its state in the EC2 console.

**Cloudflare shows error 526.** The server is up but has no valid certificate,
which is normal before the first deploy. Afterwards, run
`poker-crash-deploy secrets` on the server as root.

**The site shows 404 or 503.** Nothing is deployed, or the pods are not ready.
Look at the pods as shown above. If k3s itself is missing, read
`/var/log/poker-crash-bootstrap.log`.

## Using another AWS account

In an account without bringo, first apply a copy of bringo-terraform's
`bootstrap/` for a state bucket and a budget alert. Put its `state_bucket` output
in `backend.hcl`, and set `create_github_oidc_provider = true`.
