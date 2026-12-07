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

## Firebase Hosting Spark Deployment (Free Tier)

1. Push the repository to GitHub (`.gitignore` excludes `node_modules/`, `dist/`, `data/`, and `.env*`).
2. Install Firebase CLI (`npm install -g firebase-tools`), sign in (`firebase login`), and build:
   ```bash
   npm run build
   firebase deploy --only hosting
   ```
   `firebase.json` and `.firebaserc` are pre-configured for the Firebase Spark plan (no Blaze billing upgrade required).
