# Free online demo

A ₱0 public demo: MongoDB Atlas (database), Render (API) and Vercel (web app). It is for showing
clients. For real events use a paid server or the local setup (`./start_local.sh`): the free API
sleeps after 15 minutes idle (the first visit then waits 30–60 s), and its disk is wiped on every
restart, so the automatic backups in `BACKUP_DIR` don't survive there.

The demo has its own empty database. Never point it at the real event data in `data/db`.

## 1. Database: MongoDB Atlas

1. Sign up at <https://www.mongodb.com/cloud/atlas> and create a free **M0** cluster.
2. **Database Access**: add a user with a long password.
3. **Network Access**: allow `0.0.0.0/0` (Render's free plan has no fixed address).
4. **Connect → Drivers**: copy the connection string and put the password in it.

## 2. API: Render

1. Push this branch to GitHub.
2. At <https://render.com>: **New → Blueprint**, pick the repository. It reads `render.yaml`.
3. When asked, set `MONGO_URI` to the Atlas string. Leave `ALLOWED_ORIGINS` as `*` for now.
4. After the deploy, open `https://<your-service>.onrender.com/health` and check it answers.
5. Copy the generated `ADMIN_KEY` from **Environment**. It is the admin sign-in key; keep it private.

## 3. Web app: Vercel

1. At <https://vercel.com>: **Add New → Project**, pick the repository.
2. **Root Directory**: `frontend`. The framework is detected as Vite.
3. Environment variable `VITE_API_URL` = `https://<your-service>.onrender.com/api`.
4. Deploy. Your link is `https://<project>.vercel.app`.

## 4. Lock the API to your site

In Render, set `ALLOWED_ORIGINS` to the Vercel address (for example `https://arihu.vercel.app`,
no trailing slash) and save; it redeploys.

## Check it

- `/admin` signs in with the `ADMIN_KEY`; add a contestant, a round and a judge.
- `/judge` on a phone signs in with that judge's key and submits a score.
- The admin's live monitor updates without a refresh (live updates over SSE).
- Before a client demo, open the site a minute early so the API is awake.
