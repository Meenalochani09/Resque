# ResQLink — full-stack prototype

This project keeps the original HTML/CSS/JavaScript dashboard and adds a Node.js + Express API backed by Supabase PostgreSQL.

## Project structure

```text
resqlink/
├── index.html
├── config.js             # Frontend API URL (update after Render deployment)
├── vercel.json           # Vercel static-site configuration
├── README.md
└── backend/
    ├── server.js
    ├── package.json
    ├── .env.example
    └── supabase/
        └── schema.sql
```

## 1. Create the Supabase database

1. Sign in at https://supabase.com and create a project.
2. Open **SQL Editor** in the Supabase dashboard.
3. Choose **New query**.
4. Open `backend/supabase/schema.sql`, copy all its contents, paste into the SQL Editor, and click **Run**.
5. Open **Project Settings → API**. Copy the Project URL and the `service_role` secret key. The service-role key is private and must only be used by the backend.

The SQL creates `cases`, `messages`, `responders`, `dispatches`, and `audit_logs`, and inserts the six original demo cases.

## 2. Configure and run the backend locally

1. Install Node.js LTS from https://nodejs.org if it is not installed.
2. Open the `resqlink` folder in VS Code.
3. Open a terminal and run:

```bash
cd backend
npm install
```

4. Copy `.env.example` to a new file named `.env` inside `backend`.
5. Fill in the real values:

```env
SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
SUPABASE_SECRET_KEY=YOUR_SUPABASE_SECRET_KEY
PORT=3000
ALLOWED_ORIGINS=*
```

6. Start the API:

```bash
npm start
```

7. Open http://localhost:3000/api/health. You should see `ok: true` and `database: connected`.
8. Open `index.html` in your browser. For local testing, keep the API URL in the first lines of its script set to `http://localhost:3000`.

## 3. Test the backend

- Open http://localhost:3000/api/cases — the six seeded cases should appear as JSON.
- In the dashboard, use the Message Simulator and inject a message. It should create a new case in Supabase.
- Change a case status using an approval/resolve action. The `cases` table should update and an entry should appear in `audit_logs`.
- Refresh the page. The case should still be present because it is loaded from Supabase.

## 4. Deploy the backend on Render

1. Push the entire `resqlink` folder to a GitHub repository.
2. In Render, choose **New → Web Service** and connect the repository.
3. Set **Root Directory** to `backend`.
4. Set **Build Command** to `npm install`.
5. Set **Start Command** to `npm start`.
6. Add environment variables in Render:
   - `SUPABASE_URL` = your Supabase Project URL
   - `SUPABASE_SECRET_KEY` = your Supabase Secret key
   - `ALLOWED_ORIGINS` = `*` for the first test; after Vercel deployment, replace it with your Vercel site URL
7. Deploy. Copy the Render service URL, e.g. `https://your-resqlink-api.onrender.com`.
8. Test `https://your-resqlink-api.onrender.com/api/health`.

## 5. Connect and deploy the frontend on Vercel

1. In `index.html`, find the line near the top of the script:

```js
const API=window.RESQLINK_API_URL||'http://localhost:3000';
```

2. Replace `http://localhost:3000` with your actual Render URL, for example:

```js
const API=window.RESQLINK_API_URL||'https://your-resqlink-api.onrender.com';
```

Do not include `/api` at the end of the base URL.
3. Commit and push the change to GitHub.
4. In Vercel, choose **Add New → Project**, import the repository, and set the Root Directory to the folder containing `index.html` (usually the repository root if you uploaded the `resqlink` contents directly).
5. Framework Preset: **Other**. Build Command: leave blank. Output Directory: `.`. Deploy.
6. Copy the Vercel site URL. Go back to Render and set `ALLOWED_ORIGINS` to that exact URL, then redeploy/restart the Render service.

## API routes included

- `GET /api/health`
- `GET /api/cases`
- `GET /api/cases/:id`
- `POST /api/messages`
- `PATCH /api/cases/:id`
- `GET /api/responders`
- `POST /api/dispatches`
- `GET /api/dashboard`

## Important security and prototype notes

- Never put `SUPABASE_SERVICE_ROLE_KEY` in `index.html`, GitHub, or Vercel frontend code. Keep it only in backend environment variables.
- `.env` is intentionally not included in this ZIP. Do not upload your real `.env` file to GitHub.
- This version persists case records, inbound demo messages, case status changes, dispatch records, and audit entries. The current AI classification, SMS/WhatsApp delivery, GPS, responder movement, and emergency notifications remain simulated unless real services and verified operational integrations are added.
- This is a hackathon/demo backend, not a certified emergency-response service. Do not use it for real emergency dispatch.
