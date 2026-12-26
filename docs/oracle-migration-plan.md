# Oracle Cloud Migration Plan — Ramnagar Eats

## 1. Goal
Move the whole Ramnagar Eats platform (customer web, restaurant web, rider web, backend API, database, file storage) off Vercel + Render onto one Oracle Cloud Compute instance. Everything runs in containers. Remove Mongoose and the MongoDB dependency.

## 2. Target infrastructure
- Provider: Oracle Cloud Free Tier (Always Free) — Ampere A1 (ARM64).
- Region: eu-frankfurt-1 (Frankfurt, Germany).
- Shape: VM.Standard.A1.Flex — 2 OCPUs, 12 GB RAM, 100 GB boot volume.
- OS image: Ubuntu 24.04 LTS (aarch64).
- Networking: one public IPv4, VCN with public subnet, security list opening 22, 80, 443.
- Domain: free DuckDNS subdomain (e.g. `ramnagareats.duckdns.org`) plus an optional `.org` domain later. DuckDNS is used for the free dynamic DNS.

## 3. Latency note (Frankfurt vs current)
- Current: Vercel (global edge) + Render (likely US/EU) + MongoDB Atlas (region depends on plan).
- New: single Frankfurt VM. Users in Jammu, India will see higher round-trip latency (~150–200 ms) than a local/India region. Frankfurt is closer than US, so acceptable. If latency becomes a problem later, move to an India region or add a CDN (Cloudflare) in front.
- Static assets and images should be cached aggressively by nginx + Cloudflare to mask latency.

## 4. Target architecture
```
Internet
  |
  v
[Cloudflare DNS + CDN]  (optional but recommended)
  |
  v
[Oracle VM - Ubuntu 24]
  |
  +-- nginx (reverse proxy, TLS via Let's Encrypt)
  |     |-- customer.ramnagareats.duckdns.org  -> customer-web container (static)
  |     |-- restaurant.ramnagareats.duckdns.org -> restaurant-web container (static)
  |     |-- rider.ramnagareats.duckdns.org     -> rider-web container (static)
  |     |-- api.ramnagareats.duckdns.org       -> backend container
  |
  +-- docker compose
        |-- backend (Node.js/Express, port 5000)
        |-- postgres (PostgreSQL 16, port 5432, volume)
        |-- redis (Redis 7, port 6379, for sessions/queues/cache)  [optional]
        |-- minio (S3-compatible object storage for images)        [optional]
```

All apps are containerized. Data persists in named Docker volumes on the 100 GB disk.

## 5. Database migration (MongoDB + Mongoose -> PostgreSQL)
- Remove `mongoose` and all Mongoose models.
- Adopt PostgreSQL 16 as the primary database.
- Adopt an ORM: Prisma (recommended) or Drizzle. Prisma gives migrations and type safety.
- Rewrite models as Prisma schema:
  - User, Restaurant, MenuItem, Order, OrderItem, Address, Coupon, NotificationBanner, NotificationPushLog, UserNotification, RiderAssignment, etc.
- Convert Mongoose-specific logic:
  - ObjectId -> UUID or serial primary keys.
  - Embedded arrays (order items, status history) -> separate tables with foreign keys, or JSONB columns.
  - Indexes -> Prisma `@@index`.
- Rewrite queries in services/routes to use Prisma client instead of Mongoose.
- Data migration: export from MongoDB (mongodump) -> transform -> import into Postgres (pg_restore / custom script). Since this is a dev/demo platform, a fresh seed may be acceptable. Decide before cutover.

## 6. Backend changes
- `backend/package.json`: remove `mongoose`; add `@prisma/client`, `prisma`; add `pg`.
- `backend/prisma/schema.prisma`: define all models.
- `backend/src/lib/prisma.ts`: Prisma client singleton.
- Replace `mongoose.connect` in `server.ts` with Prisma connection check.
- Socket.IO: keep, but ensure it works behind nginx (websocket upgrade headers).
- Cron jobs (reorder notifications, daily quota reset): keep in-process via `setInterval` or move to a small worker container. For simplicity keep in backend process.
- Push notifications (FCM): unchanged. Keep Firebase service account in env/secrets.
- File uploads: switch from local disk/ImageKit to MinIO (S3-compatible) OR keep local disk mounted as a volume. Recommended: MinIO in compose for portability. Update upload middleware to use S3 SDK pointing at MinIO.
- Health check endpoint: add `GET /health` returning DB status.

## 7. Frontend changes
- Build each app as static files (`npm run build`) and serve via nginx (or a small nginx container).
- Replace Vercel-specific config (`vercel.json`, rootDirectory) with Dockerfiles.
- Add a Dockerfile per app:
  ```
  FROM node:20-alpine AS build
  WORKDIR /app
  COPY package*.json ./
  RUN npm ci
  COPY . .
  RUN npm run build
  FROM nginx:alpine
  COPY --from=build /app/dist /usr/share/nginx/html
  COPY nginx.conf /etc/nginx/conf.d/default.conf
  ```
- Env: API base URL becomes `https://api.ramnagareats.duckdns.org/api/v1`. Set at build time via Vite env.

## 8. Container orchestration
- `docker-compose.yml` at repo root:
  - services: postgres, redis (optional), minio (optional), backend, customer-web, restaurant-web, rider-web, nginx.
  - networks: `appnet`.
  - volumes: `pgdata`, `miniodata`, `uploads`.
- `nginx` config: reverse proxy + gzip + caching + TLS termination.
- Use Docker healthchecks for postgres and backend.

## 9. TLS / domain
- Point DuckDNS subdomains to the VM public IP (DuckDNS update script or cron).
- Use Certbot (Let's Encrypt) with nginx plugin, or Caddy for auto-TLS. Recommended: Caddy as reverse proxy for automatic HTTPS.
- Renewal: automatic via Caddy/certbot.

## 10. CI/CD
- GitHub Actions workflow on push to `main`:
  - Build images, push to a registry (GitHub Container Registry or Oracle OCIR).
  - SSH into VM, pull images, `docker compose up -d`.
- Or simpler: on VM, a cron/git hook runs `git pull && docker compose up -d --build`. Given 2 cores, local builds are fine.

## 11. Backups
- Daily `pg_dump` to a dated file in `/opt/backups`, rotated (keep 14 days).
- Upload backups to Oracle Object Storage or an off-site bucket.
- Volume snapshots via Oracle (if available on free tier).

## 12. Monitoring
- `docker stats`, nginx access logs.
- Optional: Uptime Kuma container for health checks and alerts.
- Log rotation via Docker `json-file` driver with max-size.

## 13. Security
- Disable root SSH, use key-based auth.
- UFW firewall: allow 22, 80, 443.
- Oracle security list: same.
- Secrets in `.env` on VM, not in git. Use `.env.example` in repo.
- Rate limiting in nginx and Express.
- Keep dependencies updated.

## 14. Migration steps (for the agent)
1. Provision Oracle VM (Ubuntu 24, Ampere, Frankfurt). Open ports.
2. Install Docker + Docker Compose + Caddy/Nginx + git.
3. Clone repo onto VM.
4. Set up DuckDNS subdomains pointing to VM IP.
5. Create `.env` with all secrets (JWT_SECRET, MONGODB_URI replaced by DATABASE_URL, Firebase, etc.).
6. Write Prisma schema from Mongoose models; run `prisma migrate dev`.
7. Rewrite backend data access (remove Mongoose, use Prisma). Update services/routes.
8. Update upload storage to MinIO or local volume.
9. Add Dockerfiles for backend + 3 frontends.
10. Add `docker-compose.yml` and reverse proxy config.
11. Build and run locally on VM; smoke test.
12. Migrate data (or seed fresh).
13. Switch DNS; verify HTTPS.
14. Set up GitHub Actions deploy (optional).
15. Set up backups + monitoring.
16. Decommission Vercel + Render.

## 15. Files to create/modify
- `docker-compose.yml` (new)
- `backend/Dockerfile` (new)
- `apps/*/Dockerfile` (new)
- `backend/prisma/schema.prisma` (new)
- `backend/src/lib/prisma.ts` (new)
- `backend/src/models/*.ts` (remove Mongoose models, replace with Prisma types)
- `backend/src/services/*.ts` (replace Mongoose queries with Prisma)
- `backend/package.json` (deps)
- `backend/src/server.ts` (Prisma connect, no mongoose)
- `nginx/Caddyfile` or `nginx/nginx.conf` (new)
- `.env.example` (new/updated)
- `.github/workflows/deploy.yml` (new, optional)

## 16. Risks
- Rewriting all data access from Mongoose to Prisma is the largest effort. Estimate: several days.
- ARM64 compatibility: ensure all npm deps and base images support arm64 (node:alpine and postgres:alpine do).
- Free tier limits: 2 cores / 12 GB shared across all services; should be fine for demo load but monitor.
- Single VM = single point of failure; acceptable for this stage.

## 17. What is NOT changing
- Frontend frameworks (React + Vite).
- Push provider (FCM).
- Auth flow (JWT + OTP).
- Socket.IO real-time.
- Business logic (orders, notifications, reorder job).

---
This plan is for review. No implementation has been done yet.