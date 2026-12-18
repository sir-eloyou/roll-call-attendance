# Roll Call

A class attendance app. Teachers make a class, add students, mark attendance for each day, and download a formatted PDF report.

Live website: https://roll-call-attendance-6cop2e.freebuff.site/

## Website

The website is in `website/public/`. It uses plain HTML, CSS, and JavaScript, with Supabase for sign-in and data.

- Sign in with email and password, or with Google or GitHub (when enabled in Supabase).
- Create a class and rename it at any time. Students and marks stay the same after a rename.
- Add students one by one or in bulk (up to 200 in one list).
- Select several students with **Select students**. Then mark them all Present, Late, Absent, or Unmark them for the chosen day, or remove them from the class.
- Mark each student as Present, Late, or Absent. Use "Mark all present" for a fast start.
- Download the attendance report as a PDF. Pick one day, a date range, or all marked days. The PDF has a green header, summary cards, one table per day, colored status dots, and page numbers.
- `website/public/config.js` holds the Supabase project URL and the publishable key. Never put a secret or `service_role` key there.

## Android

`android/` holds a WebView wrapper for the website. `android/build.sh` copies `website/public/` into the app and builds `dist/RollCall.apk` without Gradle.

Signing files (`android/keystore.properties`, `android/keystore/`) are not in this repository. Add them locally to sign a release build. The native export path still saves CSV.

## Render

`render.yaml` is a static site config. It publishes `./website/public`.

## Tools

- `node --check website/public/app.js` checks the app script syntax.
