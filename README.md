# ADHOC × FRONERI — 2026 Ice Cream Live Portal (Neon PostgreSQL + Vercel)

Full-stack, secure **Geo-Marketing & Retail Audit Portal** for **FRONERI Egypt (2026 Ice Cream Portfolio)** powered by **Neon PostgreSQL** and **Vercel Serverless Functions**.

## Architecture
- **Frontend (`public/index.html`)**: Kinetic Left-to-Right Login UI, OpenStreetMap + Analytical Donut-Ring Clustering, Brand-Stacked Chains chart, Bilingual EN/AR RTL, Dark/Light mode, Ask AI, Excel Export, and Admin Daily Excel Import — **zero hardcoded passwords and zero embedded raw data**.
- **Backend API (`api/`)**:
  - `POST /api/login` — Authenticates against `portal_users` in Neon PostgreSQL (`scrypt` salted hashes) and sets an `HttpOnly`, `SameSite=Lax`, HMAC-SHA256 signed session cookie.
  - `POST /api/logout` — Clears session cookie.
  - `GET /api/me` — Validates active session cookie.
  - `GET /api/days` — Authenticated endpoint returning all live daily datasets from Neon `audit_days`.
  - `POST /api/days` — **Admin-only** endpoint to save/update daily uploaded Excel data directly into Neon.
  - `DELETE /api/days?date=YYYY-MM-DD` — **Admin-only** endpoint to delete an uploaded day from Neon.
  - `GET /api/health` — Checks Neon PostgreSQL connectivity and row counts.
- **Database (`db/schema.sql` + `data/seed-base-data.json`)**: Auto-initializes tables, hashed default users, and the baseline FRONERI dataset in Neon on the very first request.

---

## Step-by-Step Deployment Guide (Neon → GitHub → Vercel)

### Step 1: Create Free PostgreSQL Database on Neon
1. Sign in to [console.neon.tech](https://console.neon.tech) and click **New Project**.
2. Name it `adhoc-froneri-2026`, choose the closest region (e.g., Europe / Frankfurt), and click **Create Project**.
3. Copy your **Connection String** (`postgresql://neondb_owner:...@ep-...neon.tech/neondb?sslmode=require`).

### Step 2: Push This Folder to GitHub (Private Repo Recommended!)
1. Create a **Private** repository on GitHub (e.g., `adhoc-froneri-portal`).
2. Upload/push all contents of this folder (`api/`, `data/`, `db/`, `public/`, `package.json`, `vercel.json`, `README.md`, `.gitignore`) directly to the **root** of the repository.

### Step 3: Deploy on Vercel
1. Go to [vercel.com](https://vercel.com) → **Add New… → Project** → Import your GitHub repository.
2. Under **Environment Variables**, add:
   - `DATABASE_URL` = *(paste your Neon Connection String)*
   - `AUTH_SECRET` = *(any random 32+ character string, e.g. `adhoc_froneri_2026_super_secret_key_9981`)*
3. Click **Deploy**!
4. Once deployed, visit `https://<your-app>.vercel.app/api/health` to confirm `{"ok":true,"database":"neon-postgresql","daysCount":1,"usersCount":2}`.
5. Open `https://<your-app>.vercel.app/` and sign in!

## Role-Based Access
- **Client Role**: View & analyze all charts, OpenStreetMap clusters, Ask AI, Excel Export (Daily Data Import tab hidden).
- **Admin Role**: Full access including **Data Import** — uploading a new day's Excel saves directly to **Neon PostgreSQL** and syncs live to all users immediately.
