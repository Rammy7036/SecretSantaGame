# Secret Santa – Spread the Surprise

A modern, mobile-responsive Secret Santa web application built with **React + TypeScript**, **Tailwind CSS**, an **Express** runtime server, **Firebase Authentication (Google Sign-In)**, and a **Google Apps Script + Central Google Spreadsheet** backend (`gas/Code.gs`) designed for **₹0 ongoing cost**.

## Key Features & Integrations

- **Google Sign-In**: Enabled via Firebase Authentication (`firebase-applet-config.json`) with server-side token verification. No separate `VITE_GOOGLE_CLIENT_ID` or paid auth provider required.
- **Email OTP (Free Tier)**: Uses Google Apps Script `MailApp` (~100 free emails/day on personal Gmail) once your Apps Script Web App URL is connected. No SMTP passwords or paid email APIs required.
- **Continue as Guest**: Instant host setup with clear disclosure to retain the private host management link.
- **Name-Only Participant Registration**: Participants join with full name only; trimmed, case-insensitive normalization prevents duplicate entries; minimum 3 participants.
- **Budget Voting & Finalisation**: Accept, Suggest Another, or Skip; non-responses never block host finalisation.
- **Atomic Server-Side Derangement Draw**: Guarantees zero self-assignments and 1-to-1 coverage; locks event atomically after drawing.
- **Festive Reveal & Downloadable Card**: Private wax-seal reveal showing only that participant's assigned recipient, exchange date, and final budget, with PNG card download and "Done" confirmation.
- **Host Dashboard & CSV Report**: Participant list, budget summary, final budget editor, draw trigger, full assignment mapping (host-only), reveal completion status, CSV report download, and delete event.
- **Owner-Only Analytics**: Passphrase-protected aggregate dashboard tracking visitors, unique visitors, events created, participants joined, and daily/monthly activity with zero exposure of private event data.

---

## Local Development & Tests

```bash
npm install
npm run dev
```

Run tests, type-checking, and production build:

```bash
npm test
npm run lint
npm run build
npm start
```

---

## Connect Your Central Google Spreadsheet & MailApp OTP (₹0, No Coding)

1. Open **Analytics** in the app and set an **Owner Passphrase** (minimum 8 characters).
2. Copy your auto-generated **Shared Secret** (`GAS_SHARED_SECRET`) and **Apps Script Code.gs** directly from the **Analytics** page.
3. Open [sheets.new](https://sheets.new) to create **one** central Google Spreadsheet, then open **Extensions → Apps Script**, paste `gas/Code.gs`, and save.
4. In **Project Settings → Script Properties**, add `GAS_SHARED_SECRET` with the copied secret.
5. Click **Deploy → New deployment → Web app** (*Execute as*: **Me**, *Who has access*: **Anyone**), paste the Web App `/exec` URL into your app's **Analytics** page, and click **Verify & Connect**. All 7 tabs (`Games`, `Participants`, `BudgetVotes`, `Assignments`, `ActivityLogs`, `Analytics`, `Configuration`) initialize automatically.

---

## Deployment architecture (Firebase Hosting + Express API)

Firebase Hosting serves the Vite frontend as static files. The Express API in `server.ts` must run separately; Firebase Hosting does **not** execute this Node/Express server. The frontend uses `VITE_API_BASE_URL` to call that API. The API then connects server-to-server to the existing Google Apps Script Web App and Google Sheet.

### 1. Deploy the Express API (free hobby service)

This repository includes `render.yaml` for a Render Free Web Service:

- Build command: `npm install --include=dev && npm run build`
- Start command: `npm start`
- Health check: `/api/health`
- Node: 22 LTS

Create a Render Blueprint from this repository (or create a Web Service using the settings above). The Blueprint installs development dependencies during the build because Vite is needed to produce the static assets. Set these environment variables in the Render service:

- `GOOGLE_APPS_SCRIPT_URL`: the deployed Apps Script Web App URL ending in `/exec`.
- `GAS_SHARED_SECRET`: the same secret stored in the Apps Script project's Script Properties.
- `SESSION_SECRET`: a persistent random secret (the Blueprint generates one).
- `OWNER_ANALYTICS_KEY`: your chosen owner-only analytics passphrase (store it as a Render secret so it survives service restarts).
- `APP_URL`: set to `https://secretsantafun.web.app` (the Blueprint sets this already).

Do not put these secrets in `VITE_*` variables or commit them to GitHub. After deployment, verify the backend health URL: `https://YOUR-RENDER-SERVICE.onrender.com/api/health`. It should return JSON with `ok: true`.

**Free-plan caveat:** Render Free Web Services spin down after 15 minutes without inbound traffic. The first request after an idle period can take around a minute to wake the service. Render describes this tier as suitable for hobby projects/testing, not production. See [Render's free service limits](https://render.com/docs/free).

### 2. Update Firebase's browser configuration if using Google Sign-In

The repository currently contains `firebase-applet-config.json` with the **old AI Studio Firebase project ID**. Guest event creation can work without this configuration, but Google Sign-In on the new Firebase project will not. In the new Firebase project `secretsantafun`, register a Web App, copy its Firebase web configuration, and replace the values in `firebase-applet-config.json`. Enable Google as a sign-in provider in Firebase Authentication and add `secretsantafun.web.app` to the authorized domains. Do not put server-side secrets in this file.

### 3. Build the Firebase frontend with the API URL

After you know the Render service URL, create a local file named `.env.production` in the repository root (it is ignored by Git) containing:

```dotenv
VITE_API_BASE_URL=https://YOUR-RENDER-SERVICE.onrender.com
```

Use the actual Render URL and do not add a trailing slash. Then run:

```bash
npm install
npm run build
firebase use secretsantafun
firebase deploy --only hosting
```

Firebase Hosting serves `dist`; API calls go to the Render Express service, which forwards data operations to Apps Script/Google Sheets. Keep `.env.production` private; the API base URL is public, but do not put any shared secret in it.

### 4. Future updates

Push backend changes to GitHub and let Render auto-deploy if repository auto-deploy is enabled. For frontend changes, rebuild with the same local `.env.production` and run `firebase deploy --only hosting`, or configure a Firebase Hosting GitHub Action with the required Firebase deployment credentials.

`.firebaserc` defaults to the separate Firebase project `secretsantafun`. The Spark plan hosts the static frontend; do not upgrade to Blaze for this architecture.
