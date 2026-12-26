# Deploying to Amazon EC2

This guide puts Poker Crash on its own small server in AWS, at your own domain
with HTTPS. The Terraform is in [`deploy/ec2`](../deploy/ec2).

```
your computer ──docker push──> ECR ──docker pull──┐
                                                  v
player ──HTTPS──> fixed address ──> EC2: Caddy ──HTTP──> poker-crash
```

| Part | What it is for |
| --- | --- |
| EC2 instance | Ubuntu 24.04 on a `t4g.micro`, running the game and Caddy in Docker |
| Caddy | Gets and renews the HTTPS certificate, and redirects HTTP to HTTPS |
| Elastic IP | An address that stays the same if the server is replaced |
| ECR repository | Holds the images, so the server needs no access to this repository |
| Session Manager | A shell on the server without SSH, keys or an open port |
| VPC and security group | A separate network, open only on ports 80 and 443 |

HTTPS is not optional: browsers allow offline play and installing only over
HTTPS, and may hide controllers from pages without it. That is why you need a
domain.

## Cost

About **$10.60 a month** in `us-east-1` at on-demand prices, before tax:

| Item | Per month |
| --- | --- |
| `t4g.micro`, $0.0084 an hour | $6.13 |
| Public IPv4 address, $0.005 an hour | $3.65 |
| 10 GB `gp3` disk, $0.08 a GB | $0.80 |

Image storage and traffic are extra, and should be small for a game this size.
Prices were looked up in December 2026 and vary by region, so check the
[AWS calculator](https://calculator.aws/). To stop paying, see
[Removing everything](#removing-everything).

## Before you start

You need:

- An AWS account, and credentials on your computer that may manage EC2, VPC,
  ECR, IAM and Systems Manager (and Route 53, if you use it). Check with
  `aws sts get-caller-identity`.
- [Terraform](https://developer.hashicorp.com/terraform/install) 1.7 or newer.
- The [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html).
- Git, and Docker with Buildx (included in Docker Desktop), running.
- A domain or subdomain, such as `poker.example.com`.

The scripts need Bash. On Windows, use WSL.

## 1. Choose your settings

```sh
cd deploy/ec2
cp terraform.tfvars.example terraform.tfvars
```

Set `domain_name` in `terraform.tfvars`. If the domain is in Route 53, also set
`route53_zone_id`, and Terraform adds the DNS record for you. The other settings
are described in [`variables.tf`](../deploy/ec2/variables.tf).

## 2. Create the server

```sh
terraform init
terraform apply
```

Read the plan, then answer `yes`. From here on AWS charges you.

## 3. Point the domain at it

Skip this if you set `route53_zone_id`. Otherwise add this record where your DNS
is managed:

| Type | Name | Value |
| --- | --- | --- |
| `A` | your domain, such as `poker.example.com` | the `public_ip` that Terraform printed |

There should be no `AAAA` record, as the server has no IPv6 address. With
Cloudflare, set the record to "DNS only".

Check it before you go on. This should print the same address:

```sh
dig +short poker.example.com
```

## 4. Deploy the game

```sh
./deploy.sh
```

It builds the image for the server's Arm processor, pushes it to ECR, and tells
the server to switch to it. The first time, it also waits for the server to
finish installing Docker, which takes a few minutes.

Open `https://` and your domain. The certificate can take a minute.

## Updating

```sh
git pull
deploy/ec2/deploy.sh
```

The site is away for a few seconds while the container is replaced. If the new
one does not become healthy, the server goes back to the one before it.

Each image is tagged with its commit, and the 10 newest are kept. To go back to
an earlier one:

```sh
aws ecr list-images --repository-name poker-crash --query 'imageIds[].imageTag'
deploy/ec2/deploy.sh 0b0965412345
```

Players keep the old version until they have closed every tab of it, as the game
works offline.

## Looking after the server

Ubuntu installs its security updates by itself, and restarts at 09:00 UTC when
one needs it. `deploy.sh` also fetches the newest Caddy 2.

To open a shell, install the
[Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html),
then run this in `deploy/ec2`:

```sh
aws ssm start-session --region "$(terraform output -raw region)" --target "$(terraform output -raw instance_id)"
```

On the server, everything is in `/opt/poker-crash`:

```sh
cd /opt/poker-crash
sudo docker compose ps
sudo docker compose logs --tail 50 caddy
```

**Replacing the server.** Nothing on it needs a backup. To start over on the
newest Ubuntu image, with the same address and the last deployed game:

```sh
terraform apply -replace=aws_instance.web
```

The site is away for a few minutes. Terraform also does this by itself when you
change the domain or a file in `deploy/ec2/files`, and says so in the plan. The
new server asks for a new certificate, and Let's Encrypt gives out only
[five a week](https://letsencrypt.org/docs/rate-limits/) for the same name, so
don't do it over and over.

**Terraform's state** is in `deploy/ec2/terraform.tfstate` on your computer. Git
ignores it, and without it Terraform no longer knows what it made, so back it up
or keep it in S3 with the `backend` block in
[`versions.tf`](../deploy/ec2/versions.tf).

## If something goes wrong

**The browser can't connect, or warns about the certificate.** Check that
`dig +short` gives the server's address, then read Caddy's log as shown above.
Caddy needs DNS to be right before it can get a certificate. It keeps trying,
but waits longer each time, so after fixing DNS run
`sudo docker compose restart caddy`.

**`deploy.sh` says Session Manager cannot reach the server.** It may still be
starting, so try again in a few minutes. If it stays that way, look at the
server's boot log in the EC2 console, under Actions > Monitor and troubleshoot >
Get system log.

**`deploy.sh` fails on the server.** Its output is printed. If Docker is missing,
first boot failed: open a shell and read `/var/log/cloud-init-output.log`.

**The page says 502.** Caddy runs but the game does not. Look at
`sudo docker compose logs poker-crash`, or go back to an earlier image.

## Removing everything

```sh
terraform destroy
```

This deletes the server, its address, the network and all images, and charges
stop. If you added the DNS record yourself, delete it too, because AWS may give
the address to someone else.
