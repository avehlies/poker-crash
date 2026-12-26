# Deploying behind Nginx Proxy Manager

This guide puts Poker Crash on the internet at your own domain, from a machine
at home, with [Nginx Proxy Manager](https://nginxproxymanager.com/) (NPM)
handling HTTPS. The field names are from NPM 2.17.1.

```
player ──HTTPS──> router ──80, 443──> NPM ──HTTP, 8080──> poker-crash
```

The game is a static site. It has no database, accounts or secrets, and each
player's scores and settings stay in their own browser.

## Before you start

You need:

- A machine with Git, Docker and Docker Compose 2.24.4 or newer (check with
  `docker compose version`).
- A domain or subdomain, such as `poker.example.com`, with a DNS `A` record
  pointing to your public IP address. If that address changes, use a dynamic
  DNS service.
- Ports 80 and 443 forwarded on your router to the machine that runs NPM.

Don't forward port 81, which is NPM's admin page, or port 8080, which is the
game without HTTPS.

If your provider blocks port 80 or doesn't give you a public address, see
[Certificate request fails](#certificate-request-fails).

## 1. Put NPM on a shared Docker network

On a shared network, NPM reaches the game by its container name, and the game
opens no port on the machine. If NPM isn't in Docker, or runs on another
machine, skip to [NPM on another machine](#npm-on-another-machine).

**If NPM is already running,** find the network it uses:

```sh
docker ps --format '{{.Names}}\t{{.Image}}\t{{.Networks}}'
```

Take the network name from the `nginx-proxy-manager` row, often something like
`npm_default`. If it says `bridge` or `host`, containers can't be reached by
name there, so create a network as below and add it to NPM's compose file.

**If you're setting NPM up now,** create a network:

```sh
docker network create proxy
```

Then, in a folder of its own, save this as `compose.yaml` and run
`docker compose up -d`:

```yaml
services:
  app:
    image: jc21/nginx-proxy-manager:2.17.1
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "81:81"
    volumes:
      - ./data:/data
      - ./letsencrypt:/etc/letsencrypt
    networks:
      - proxy

networks:
  proxy:
    external: true
```

Open `http://<machine's LAN address>:81` and create your admin account straight
away: until you do, anyone who can open that page can create it.

## 2. Start the game

```sh
git clone https://github.com/avehlies/poker-crash.git
cd poker-crash
```

The repository is private, so Git asks you to sign in. GitHub doesn't accept
your password there: use a personal access token, or clone over SSH.

Create a file called `.env` beside `compose.yaml`, with the network name from
step 1:

```sh
NPM_NETWORK=proxy
COMPOSE_FILE=compose.yaml:compose.npm.yaml
```

`COMPOSE_FILE` makes every `docker compose` command in this folder use the NPM
settings too. Git ignores `.env`. Build and start the game:

```sh
docker compose up -d --build
docker compose ps
```

After a few seconds the status should include `(healthy)`. The ports column
shows `8080/tcp` with no address in front, because the port is open only inside
Docker.

## 3. Add the Proxy Host

In NPM, go to **Hosts > Proxy Hosts > Add Proxy Host**. On the **Details** tab:

| Field | Value |
| --- | --- |
| Domain Names | your domain, such as `poker.example.com` (press Enter after typing it) |
| Scheme | `http` |
| Forward Hostname / IP | `poker-crash` |
| Forward Port | `8080` |
| Access List | Publicly Accessible |
| Cache Assets | off, because the game sends its own cache rules |
| Block Common Exploits | on |
| Websockets Support | off, because the game doesn't use them |

On the **SSL** tab:

| Field | Value |
| --- | --- |
| SSL Certificate | Request a new Certificate |
| Force SSL | on |
| HTTP/2 Support | on |
| HSTS Enabled | off until HTTPS has worked for a while, as browsers remember it |

Select **Save**. NPM requests a certificate from Let's Encrypt and renews it
for you.

Keep HTTPS on: browsers allow offline play and installing the game only over
HTTPS, and may hide controllers from pages without it.

## 4. Check that it works

```sh
curl -I http://poker.example.com
curl https://poker.example.com/healthz
```

The first should answer `301` with an `https://` location, and the second
should print `ok`. Then open the site on a phone using mobile data, which
proves that it works from outside your network.

## Updating

```sh
git pull
docker compose up -d --build
```

The Proxy Host doesn't need changing. Players' browsers download the new
version in the background and switch once every tab of the old one is closed.

## Stopping or removing

`docker compose stop` stops the game, and NPM shows a 502 error until you run
`docker compose start`. To remove it, run `docker compose down` and delete the
Proxy Host in NPM.

## NPM on another machine

Use this when NPM is on another machine, or isn't in Docker. The game then
opens a port on your local network.

1. Don't create the `.env` file. If you want a port other than 8080, create it
   with only `POKER_CRASH_PORT=8090` in it.
2. Run `docker compose up -d --build`.
3. In the Proxy Host, set **Forward Hostname / IP** to the LAN address of the
   machine running the game, such as `192.168.1.20`, and **Forward Port** to
   its port. Give that machine a fixed address in your router.

Don't use `localhost` when NPM is in Docker. Inside its container, that means
NPM itself.

## Troubleshooting

### 502 Bad Gateway

NPM can't reach the game. Check that:

- `docker compose ps` shows `poker-crash` as healthy. If not, look at
  `docker compose logs`.
- Both containers are on the same network. This should list both names:

  ```sh
  docker network inspect proxy --format '{{range .Containers}}{{.Name}} {{end}}'
  ```

- The Proxy Host uses scheme `http` and port `8080`. With the shared network,
  the port is always 8080, whatever `POKER_CRASH_PORT` says.

### Compose can't find the network

- `network ... declared as external, but could not be found`: the name in `.env`
  doesn't match any in `docker network ls`.
- `required variable NPM_NETWORK is missing a value`: `.env` is missing that
  line, or you're in another folder.

### Certificate request fails

Let's Encrypt has to reach your domain on port 80. Check that the DNS record
shows your current public address and that port 80 is forwarded to NPM.

If your provider blocks port 80, turn on **Use DNS Challenge** in the SSL tab
and give NPM an API token for your DNS provider. That gets a certificate
without port 80, but players still need to reach port 443.

If your router's WAN address differs from the public address that websites see,
your provider shares one address between customers, and forwarding ports won't
work. Ask for a public address, or use a tunnel service or a cloud server.

### It works on mobile data but not at home

Some routers can't send a request for your own public address back inside. Turn
on "NAT loopback" or "hairpin NAT" in the router, or point the domain at NPM's
LAN address in your home DNS.

### An old version keeps showing

Close every tab of the game, and the installed app if there is one, then open
it again. Also check that **Cache Assets** is off.
