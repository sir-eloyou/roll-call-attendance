# Roll Call

A class attendance app for churches and classes. Make a class, add members, mark attendance for each day, and download a PDF report.

Live website: https://roll-call-attendance-three.vercel.app/

## Stack

- Vite + React
- Supabase for sign-in and data
- Vercel for hosting

## Run locally

```bash
npm install
npm run dev
```

Open the local URL shown by Vite.

The app uses the public Supabase connection values from `src/main.jsx`. To use other values, copy `.env.example` to `.env.local` and fill in:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

Never put a secret or `service_role` key in the browser env vars.

## Build

```bash
npm run build
npm run preview
```

The built site is in `dist/`.

## Features

- Sign in with email and password, or with Google.
- Forgot password flow.
- Create, rename, and delete classes.
- Add members one by one or in bulk.
- Mark Present, Late, or Absent per day. Mark all present, clear a day, or mark selected members.
- Search, sort, notes, day notes, and per-member history.
- Offline attendance queue that syncs when the connection returns.
- Animated shepherding quotes on the sign-in screen and in the app.
- PDF reports for all marked days, one day, a date range, or one member with a date range.

## Deploy on Vercel

Import this GitHub repo in Vercel. Vercel uses `vercel.json` and runs:

- Build command: `npm run build`
- Output directory: `dist`

For Google sign-in on the Vercel domain, add the Vercel URL and its redirect URL in the Supabase dashboard under Authentication > URL Configuration.

## Project files

- `index.html`: Vite entry page.
- `src/main.jsx`: React entry and public Supabase config.
- `src/App.jsx`: React shell that mounts the app markup and starts the app logic.
- `src/legacy/app.html`: Existing app markup.
- `src/legacy/app.js`: App logic, Supabase calls, offline queue, and PDF builder.
- `src/styles.css`: App styles.
- `public/`: Brand icon and bundled fonts.
