# Deploying the Intera backend (make the mobile app live)

Goal: put the backend online at a public HTTPS URL, then point the mobile apps
at it. Recommended free path: **MongoDB Atlas** (database) + **Render** (server).
No credit card required.

The code is already production-ready:
- CORS allows the native apps (`capacitor://localhost`, `https://localhost`) and
  your `CLIENT_URL`.
- Auth returns a Bearer token for native clients.
- `render.yaml` blueprint + `backend/.env.example` are in the repo.
- `package.json` pins Node ≥ 20.

---

## Step 1 — Database (MongoDB Atlas, free M0)

1. Create an account at https://www.mongodb.com/cloud/atlas/register
2. Build a **free M0** cluster.
3. **Database Access** → add a user (username + password).
4. **Network Access** → Add IP → **Allow access from anywhere** (`0.0.0.0/0`)
   so Render can connect.
5. **Connect → Drivers** → copy the connection string. It looks like:
   `mongodb+srv://USER:PASS@cluster.xxxxx.mongodb.net/intera?retryWrites=true&w=majority`
   (add `/intera` as the database name before the `?`).

> Already have a cloud MongoDB reachable from the internet? Reuse its URI and
> skip this step.

## Step 2 — Push the backend to GitHub

Render builds from your repo. Commit the deploy-related files and push the
`redesign` branch (Claude can do this for you):

```bash
git add backend/src/app.js backend/src/controllers/authController.js \
        backend/package.json backend/.env.example render.yaml DEPLOY.md
git commit -m "Backend: production CORS + Bearer auth + Render blueprint"
git push origin redesign
```

## Step 3 — Deploy on Render

1. Sign up at https://render.com (log in with GitHub).
2. **New → Blueprint** → pick the `Intera` repo → it reads `render.yaml`.
3. When prompted, fill the env vars:
   | Key | Value |
   |---|---|
   | `MONGODB_URI` | the Atlas string from Step 1 |
   | `JWT_SECRET` | the secret Claude generated (keep private) |
   | `MODEL_URL_SECRET` | the secret Claude generated (keep private) |
   | `PUBLIC_URL` | leave blank for now; set to your Render URL after first deploy |
   | `CLIENT_URL` | your website URL if you host one, else your Render URL |
4. **Apply** → Render builds and deploys. First build ~2–4 min.
5. Copy your service URL, e.g. `https://intera-backend.onrender.com`.
6. Edit the service's env → set `PUBLIC_URL` to that URL → save (redeploys).

Verify: open `https://intera-backend.onrender.com/api/health` → `{"ok":true,...}`.

> Generate secrets yourself if needed:
> `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Step 4 — Seed demo data (optional but recommended)

So the app shows shops/products on first run. From your machine, pointing at
the Atlas DB:

```bash
cd backend
# temporarily put the Atlas URI in backend/.env as MONGODB_URI, then:
npm run seed
```

## Step 5 — Point the apps at the live backend and rebuild

1. In `frontend/.env.production` set:
   `VITE_API_URL=https://intera-backend.onrender.com`
2. Rebuild:
   ```bash
   cd frontend
   npm run build:mobile
   ```
3. **Android:** rebuild the APK (see `frontend/MOBILE.md` §4) and reinstall.
4. **iOS:** run the Codemagic `ios-workflow` (see `frontend/MOBILE.md` §5).

Now login, catalogs, enquiries and billing work against the live backend.

---

### Free-tier caveats
- Render free services **sleep after ~15 min idle**; the first request then
  takes ~30–60 s to wake. Fine for demos.
- The filesystem is **ephemeral** — uploaded product photos/models reset on
  redeploy. Seeded data lives in Atlas and persists. Add a Render paid disk for
  persistent uploads later.
