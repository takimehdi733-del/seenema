# Seenema — Docker + Cloudflare Tunnel Setup

This guide runs the existing **Seenema** project (static frontend: HTML/CSS/JS + React via CDN) on a Linux Mint laptop using Docker, and optionally publishes it securely over HTTPS with Cloudflare Tunnel.

> Important: your laptop acts as the server. Seenema will only be reachable while the laptop is on, Docker is running, the internet works, and (for remote access) the Cloudflare Tunnel is connected. This is **not** the same as a managed VPS.

---

## 1) Architecture discovered (current project)

**What the project is (no rebuild, no tech replacement):**
- **Frontend only** (static site): `index.html` / `PROJET.HTML`, `style.css`, `PROJET.JS`, `logo.png`.
- **UI framework/runtime:** React 18 loaded from CDN + Babel standalone (JSX compiled in browser). No Node build, no backend.
- **Data source (movie metadata):** Browser calls RapidAPI IMDb endpoint `https://imdb236.p.rapidapi.com/api/imdb/*` directly (most-popular, top-250, search). This requires a RapidAPI key.
- **Video playback:** `Play` opens a BingeAPI embed (`https://bingeapi.st/embed/movie/{imdbId}?...`) inside an iframe. No local video hosting.
- **Database:** none.
- **Uploads:** none.
- **Backend:** none (no API server in this repo).
- **Current start method:** open the HTML file in a browser, or serve the folder with a simple static server.

**What Docker does for this project:**
- Runs the static site in an `nginx` container (production-style static serving).
- Injects runtime config (`config.js`) from environment variables at container startup (so the API key is not hardcoded in source).
- Optionally runs `cloudflared` to expose the local nginx service via a secure Cloudflare Tunnel (HTTPS) without opening router ports.

Because there is no backend/database in the existing project, no MySQL/PHP/Node backend container is added (adding one would be a rebuild/change of architecture). The compose file is structured so a backend/db can be added later if the project evolves.

---

## 2) Files added for Docker

- `Dockerfile` — nginx image serving Seenema
- `docker-compose.yml` — main app stack (`web`)
- `docker-compose.cloudflare.yml` — optional `cloudflared` service (token mode)
- `docker/nginx/default.conf` — nginx config
- `docker/nginx/docker-entrypoint.d/10-generate-config.sh` — generates `config.js` from `.env`
- `.env.example` — environment variable template
- `.dockerignore` / `.gitignore`
- `config.js` — local (non-Docker) runtime config; Docker overwrites it in the container at startup
- `index.html` — clean entrypoint (keeps `PROJET.HTML` for compatibility)
- `docker/cloudflared/config.example.yml` — example named-tunnel config

---

## 3) Prerequisites

- Linux Mint laptop (tested target)
- Docker Engine + Docker Compose plugin
- Internet connection
- A RapidAPI key for `imdb236` (the site loads movie data from it)
- For remote access: a Cloudflare account and (recommended) a domain you own in Cloudflare

---

## 4) Install Docker & Docker Compose on Linux Mint

Linux Mint is Ubuntu-based. The recommended way is Docker's official apt repository.

### 4.1 Remove conflicting unofficial packages (if any)
```bash
sudo apt-get remove -y docker.io docker-doc docker-compose docker-compose-v2 podman-docker containerd runc || true
```

### 4.2 Install prerequisites
```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl gnupg
```

### 4.3 Add Docker’s official GPG key and repository (Ubuntu/Noble base for Mint 22.x)
```bash
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

echo \
  "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu \
  $(. /etc/os-release && echo "$UBUNTU_CODENAME") stable" | \
  sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

sudo apt-get update
```

### 4.4 Install Docker Engine + Compose plugin
```bash
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
```

### 4.5 Allow your user to run docker (log out/in after)
```bash
sudo usermod -aG docker $USER
newgrp docker
```

### 4.6 Verify
```bash
docker --version
docker compose version
docker run --rm hello-world
```

---

## 5) Configure environment variables

From the project folder (`/home/m/PROJET`):

```bash
cd /home/m/PROJET
cp .env.example .env
```

Edit `.env`:
```bash
nano .env
```

Minimum required value:
- `RAPIDAPI_IMDB_KEY=` your RapidAPI key for imdb236

Useful values:
- `SEENEMA_HTTP_PORT=8080` (local port on the laptop)
- `APP_PUBLIC_URL=https://seenema.yourdomain.com` (your final public URL, for reference)

**Security notes:**
- Never commit `.env`.
- The IMDb key is used by browser-side JavaScript, so it is visible in browser devtools/network to anyone who uses the site. Use a restricted/rotatable key and accept this limitation, or add a backend proxy later (architecture change).
- Do not put Cloudflare credentials/tokens in source files.

---

## 6) Build and start Seenema (Docker)

```bash
cd /home/m/PROJET
docker compose up -d --build
```

Check status:
```bash
docker compose ps
```

Open locally on the laptop:
- http://localhost:8080

View generated runtime config inside container (sanity check):
```bash
docker compose exec web cat /usr/share/nginx/html/config.js
```

Stop:
```bash
docker compose down
```

Restart:
```bash
docker compose up -d
```

Rebuild after code changes:
```bash
docker compose up -d --build
```

---

## 7) Make it accessible from phone / anywhere (Cloudflare Tunnel, HTTPS)

This keeps the app private on your laptop (bound to `127.0.0.1`) and lets Cloudflare Tunnel connect outbound to Cloudflare. No router port forwarding needed.

### Option A (recommended): Named tunnel with your own domain

#### A1. Install `cloudflared` on Linux Mint
```bash
sudo mkdir -p /usr/share/keyrings
curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
echo "deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared $(. /etc/os-release && echo "$UBUNTU_CODENAME") main" | sudo tee /etc/apt/sources.list.d/cloudflared.list
sudo apt-get update
sudo apt-get install -y cloudflared
cloudflared --version
```

#### A2. Authenticate cloudflared (opens browser)
```bash
cloudflared tunnel login
```
This creates a cert file (usually `~/.cloudflared/cert.pem`).

#### A3. Create a named tunnel
```bash
cloudflared tunnel create seenema
```
Note the **Tunnel ID** and credentials JSON path printed by the command.

#### A4. Route DNS (your domain must be on Cloudflare)
```bash
cloudflared tunnel route dns seenema seenema.yourdomain.com
```

#### A5. Create local tunnel config files (DO NOT COMMIT credentials)
```bash
cd /home/m/PROJET
mkdir -p docker/cloudflared/credentials
cp docker/cloudflared/config.example.yml docker/cloudflared/config.yml
```

Copy the tunnel credentials JSON into the project (keep it private):
```bash
cp ~/.cloudflared/<TUNNEL_ID>.json docker/cloudflared/credentials/<TUNNEL_ID>.json
chmod 600 docker/cloudflared/credentials/<TUNNEL_ID>.json
```

Edit `docker/cloudflared/config.yml` and set:
- `tunnel: <TUNNEL_ID>`
- `credentials-file: /etc/cloudflared/credentials/<TUNNEL_ID>.json`
- `hostname: seenema.yourdomain.com`
- `service: http://web:80` (important: use Docker service name `web`, not localhost)

#### A6. Run the tunnel as a Docker container (same Docker network)
```bash
cd /home/m/PROJET
docker run -d --name seenema-cloudflared --restart unless-stopped \
  --network seenema-net \
  -v "$(pwd)/docker/cloudflared/config.yml:/etc/cloudflared/config.yml:ro" \
  -v "$(pwd)/docker/cloudflared/credentials:/etc/cloudflared/credentials:ro" \
  cloudflare/cloudflared:latest tunnel --config /etc/cloudflared/config.yml run
```

Check tunnel logs:
```bash
docker logs -f seenema-cloudflared
```

Now open from your phone (mobile data is fine):
- `https://seenema.yourdomain.com`

### Option B: Token-mode tunnel (from Cloudflare Zero Trust dashboard)

1. In Cloudflare Zero Trust dashboard, create a tunnel and choose **Docker** connector.
2. Copy the tunnel token (keep it secret).
3. Put it in `.env`:
   ```env
   CLOUDFLARE_TUNNEL_TOKEN=...your token...
   ```
4. Start with the Cloudflare overlay:
   ```bash
   cd /home/m/PROJET
   docker compose -f docker-compose.yml -f docker-compose.cloudflare.yml up -d --build
   ```
5. In the tunnel’s Public Hostname config (dashboard), point to:
   - Service type: `HTTP`
   - URL: `web:80`

This also serves over HTTPS via Cloudflare.

### Option C: Quick temporary test (no domain, not stable)
For a quick test only (URL changes, not for permanent use):
```bash
cloudflared tunnel --url http://localhost:8080
```
Then open the printed `https://*.trycloudflare.com` URL on your phone.

---

## 8) Access from your phone

- Same Wi-Fi (local): `http://<laptop-lan-ip>:8080` (only if you change the port binding to `0.0.0.0`; default is localhost-only for safety)
- Anywhere (recommended): your Cloudflare Tunnel HTTPS URL, e.g. `https://seenema.yourdomain.com`

Find your laptop LAN IP:
```bash
hostname -I
```

---

## 9) Networking / configuration notes (important)

- **Frontend -> IMDb API:** direct browser calls to RapidAPI over HTTPS. CORS is handled by the API provider; no local backend proxy exists in this project.
- **Frontend -> video player:** BingeAPI iframe embed over HTTPS.
- **No localhost backend URLs** are used by the app (there is no backend). The app is static and works behind Cloudflare Tunnel.
- **Cloudflare Tunnel -> app:** tunnel connects to `http://web:80` on the Docker network (or `http://localhost:8080` for the quick CLI test).
- **CORS:** not required for local same-origin static assets. External APIs/embeds are third-party.

If you later add a real backend, use same-origin paths like `/api/...` behind nginx (or a relative base URL) so the site works on localhost and the public Cloudflare domain without code changes.

---

## 10) Security checklist (applied / recommended)

Applied in this setup:
- App bound to `127.0.0.1` by default (not publicly exposed)
- MySQL not used/exposed (no DB in this project)
- Only port 80 inside container; no extra services
- `.env` and tunnel credentials ignored by git/docker context
- No hardcoded Cloudflare token in source (use `.env` or local config file)
- Nginx `client_max_body_size` set (reasonable limit)
- Healthcheck enabled

You must still do:
- Keep your RapidAPI key private/rotated (browser-exposed by design of this static app)
- Keep Cloudflare tunnel token/credentials private
- Use Cloudflare Access policies if you want to restrict who can open the site

---

## 11) Logs & troubleshooting

### Container logs
```bash
cd /home/m/PROJET
docker compose logs -f
docker compose logs -f web
# token mode only:
docker compose logs -f cloudflared
# named tunnel container (Option A6):
docker logs -f seenema-cloudflared
```

### Common problems

**1) `docker compose up` says permission denied**
- Run `sudo usermod -aG docker $USER`, then log out/in (or `newgrp docker`).

**2) Port 8080 already in use**
- Change `SEENEMA_HTTP_PORT` in `.env` (e.g. `8081`), then `docker compose up -d --build`.

**3) Site loads but movies don’t load**
- Check `RAPIDAPI_IMDB_KEY` in `.env`.
- Confirm container got config:
  ```bash
  docker compose exec web cat /usr/share/nginx/html/config.js
  ```
- Check browser console/network for 401/403/429 from RapidAPI.

**4) Player opens but video doesn’t play**
- BingeAPI is a third-party embed; some titles may be unavailable or slow on first resolve.
- Test the embed URL directly in a browser.

**5) Cloudflare Tunnel not reachable**
- Ensure `web` is healthy: `docker compose ps`
- Ensure tunnel is connected: `docker logs -f seenema-cloudflared` (or compose cloudflared logs)
- For named tunnel config, `service` must be `http://web:80` (Docker service name), not `localhost`.
- Confirm DNS route exists: `cloudflared tunnel route dns seenema seenema.yourdomain.com`

**6) Works on laptop but not on phone**
- Local mode: use laptop LAN IP and make sure port binding allows LAN access.
- Remote mode: use the HTTPS Cloudflare URL; confirm tunnel is running and laptop is awake/online.

**7) Container unhealthy**
```bash
docker compose ps
docker compose exec web wget -q -O - http://127.0.0.1/ | head
docker compose logs --tail=100 web
```

---

## 12) Useful commands (quick reference)

```bash
# start
cd /home/m/PROJET && docker compose up -d --build

# status
docker compose ps

# logs
docker compose logs -f web

# stop
docker compose down

# restart
docker compose restart web

# rebuild after edits
docker compose up -d --build

# full cleanup (containers/network; no named volumes used here)
docker compose down --remove-orphans
```

---

## 13) If the project later grows (backend/MySQL/uploads)

This repo currently has no backend/DB/uploads. If you add them later, extend `docker-compose.yml` with:
- `api` service (backend)
- `db` service (`mysql:8`), **no public ports**
- named volumes: `mysql_data`, `uploads_data`
- nginx reverse proxy `/api` -> `api:PORT`
- backend env vars for DB connection (`DB_HOST=db`, etc.)

Keep secrets in `.env` and do not expose MySQL to the internet.
