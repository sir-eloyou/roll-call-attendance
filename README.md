# 📋 Roll Call

**A simple attendance book for LDS wards, classes, and quorums.** Create a class or quorum, add members, mark attendance, share member access codes, and use a static QR ID card for teacher scan.

[![Live site](https://img.shields.io/badge/Live%20site-myrollcall.vercel.app-263b6b?style=for-the-badge&logo=vercel&logoColor=white)](https://myrollcall.vercel.app/)

[![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)](https://vite.dev/)
[![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=0b1f33)](https://react.dev/)
[![Supabase](https://img.shields.io/badge/Supabase-Auth%20%26%20Database-3FCF8E?style=flat-square&logo=supabase&logoColor=white)](https://supabase.com/)
[![Vercel](https://img.shields.io/badge/Vercel-Deployed-000000?style=flat-square&logo=vercel&logoColor=white)](https://vercel.com/)

---

## ✨ Features

| | Feature |
| --- | --- |
| 🔐 | Teacher or leader sign in with email and password, or with Google. |
| 🔁 | Forgot password flow with a reset form. |
| 🏫 | Create, rename, and delete classes or quorums. |
| 📋 | Copy members from an existing class or quorum when creating a new one. Attendance starts fresh. |
| 👥 | Add members one by one or in bulk. |
| 🎟️ | Member access codes for each member. Teachers can copy codes one by one or all at once. |
| 🙋 | Member sign in with an access code and a password. The first visit asks them to create the password. |
| 📱 | Member profile with classes or quorums, attendance summary, and attendance history. |
| ✏️ | Members can edit their name, username, address, and upload a photo. |
| 🔑 | Members can change their password from their profile after they sign in. |
| 🖼️ | Teachers see member photos in the roll and can tap a photo or avatar to view member info and a larger photo. |
| 🪪 | Static member QR ID card. Each member has one permanent QR code. |
| ✅ | Member portal shows a confirmation dialog when the teacher scans their QR code. |
| 📷 | Teacher Scan with camera scanner. Checks class membership and duplicate marks. |
| ✅ | Mark **Present**, **Late**, or **Absent** for each meeting. |
| ⚡ | Mark all present, clear a day, or mark selected members at once. |
| 🔎 | Search and sort members, add member notes and day notes, and view per-member history. |
| 📶 | Offline attendance queue that syncs when the connection returns. |
| 💬 | Animated conference quotes on the sign-in screen and in the app. |
| 📄 | PDF reports for all marked days, one day, a date range, or one member with a date range. |
| 👤 | Account email, profile icon, and sign out in the header. |
| 🕊️ | shadcn/ui style design with a neutral palette, clean borders, and simple rounded controls. |
| 🌙 | Light and dark theme toggle in the header, saved on the device. |

---

## 🧰 Stack

- ⚡ **Vite + React** for the site
- 🗄️ **Supabase** for sign-in, members, and attendance data
- 🔳 **qrcode** and **jsQR** for the member ID card and camera scanner
- ☁️ **Vercel** for hosting

---

## 🚀 Run locally

```bash
npm install
npm run dev
```

Open the local URL that Vite shows.

---

## 🔐 Environment

The app uses the public Supabase connection values in `src/main.jsx`. To use other values, copy `.env.example` to `.env.local` and fill in:

```bash
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
```

> ⚠️ Never put a secret or `service_role` key in browser env vars.

---

## 📦 Build

```bash
npm run build
npm run preview
```

The built site is in `dist/`.

---

## 🎟️ Member passes and Teacher Scan

1. Sign in as a teacher or leader.
2. Open **Member codes** to get each member's 8-character access code.
3. The member opens **Sign in with member access code** and enters the code. On the first visit, the app asks them to create a password. If a member forgets it, the teacher opens **Member codes** and uses **Reset password**. The member then creates a new password at sign in.
4. The member sees **My Attendance Pass**, an ID card with one permanent QR code.
5. The teacher opens **Teacher scan**, picks the class or quorum and meeting date, then scans the member's ID card.
6. The app records **Present** or **Late**. It rejects wrong-class and already-marked scans.

**Supabase setup**

- `members` stores member names, access codes, password hashes, username, address, and a small profile photo.
- Members update their own profile with the `member_update_profile` RPC using their member session.
- `member_sessions` stores member portal sessions.
- The member ID is the permanent QR code. Teacher scan reads it and records attendance.
- The member portal checks `member_today_attendance` every 2 seconds and shows a confirmation when a teacher scans the member's QR code, for today or for a past date.
- `students.member_id` links class or quorum roster rows to one member record, so copied members share the same code and QR card.
- Public RPC functions: `member_login`, `member_profile`, `member_today_attendance`, `member_update_profile`, `member_change_password`, `teacher_reset_member_password`, and `claim_attendance_by_qr`.

---

## ☁️ Deploy on Vercel

The live site is deployed at **https://myrollcall.vercel.app/**.

Vercel uses `vercel.json` and runs:

- Build command: `npm run build`
- Output directory: `dist`

For Google sign-in and email links on the Vercel domain, add the site URL and redirect URL in Supabase under **Authentication → URL Configuration**.

---

## 📁 Project files

- 📄 `index.html` — Vite entry page.
- ⚛️ `src/main.jsx` — React entry and public Supabase config.
- 🧩 `src/App.jsx` — React shell that mounts the app markup and starts the app logic.
- 🏗️ `src/legacy/app.html` — App markup, member portal, and dialogs.
- 🧠 `src/legacy/app.js` — App logic, Supabase calls, member portal, QR scanner, offline queue, and PDF builder.
- 🎨 `src/styles.css` — App styles.
- 🧱 `src/shadcn-theme.css` — shadcn/ui theme used across the whole app.
- 🖼️ `public/` — Brand icon and bundled fonts.
- ⚙️ `vercel.json` — Vercel build settings.

---

## 👤 Author

**Angelo Caringal**

- 📧 [angelobcaringal@gmail.com](mailto:angelobcaringal@gmail.com)
- 💻 [github.com/sir-eloyou/roll-call-attendance](https://github.com/sir-eloyou/roll-call-attendance)
