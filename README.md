# FortTran — Fortress-Grade Messaging & AI

FortTran is a real-time messaging, HD WebRTC calling, and multimodal AI web application built with React, Vite, Tailwind CSS, Express, and Firebase.

---

## ✨ New in this update

- **Data Saver (Auto / Always on / Off)**: turns on by itself on mobile data, slow networks, or when the phone's data saver is on. Smaller photos, media loads only when tapped, videos don't preload.
- **Free media sharing**: photos, videos (up to 100 MB), audio and documents (up to 10 MB) through Cloudinary's free plan, so Firebase's paid Blaze plan isn't needed.
- **Message requests**: chats from people not in your contacts go to a separate list. No read receipts and no media until you accept, plus one-tap Block or Report.
- **Chat folders**: make your own tabs (Work, Family, Church…) with the folder icon beside the filters.
- **Scheduled messages**: attach menu → *Schedule message*. They send from your device at the chosen time, or as soon as the app is next opened.
- **Remind me**: long-press or open any message's menu → *Remind me*.
- **Fix**: "Sync interrupted" no longer appears on slow connections. Profile setup now waits longer and retries quietly.

## 🆓 Free media setup (Cloudinary)

1. Create a free account at cloudinary.com (no card needed).
2. Go to **Settings → Upload → Upload presets → Add upload preset**, set **Signing mode: Unsigned**, and save. Copy the preset name.
3. Copy your **Cloud name** from the Cloudinary dashboard.
4. Add both as environment variables wherever you run FortTran (Render, Vercel, or AI Studio **Settings → Secrets**):
   - `VITE_CLOUDINARY_CLOUD_NAME`
   - `VITE_CLOUDINARY_UPLOAD_PRESET`
5. Redeploy. Without these, FortTran still works but only small photos and documents (under about 175 KB) can be sent.

## 🚀 Easiest free hosting: Render Blueprint

This repo includes `render.yaml`. On render.com: **New + → Blueprint →** pick this repo, fill in `GEMINI_API_KEY` and the two Cloudinary values, then **Apply**. The free plan sleeps after 15 minutes without visitors, so the first load after that takes about a minute.

## 🚀 Free Hosting Without AI Studio Branding

To host FortTran on your own clean URL (e.g. `forttran.vercel.app`, `forttran.onrender.com`, or your own custom domain like `forttran.com`):

### Option 1: Vercel (Recommended — 100% Free)
1. **Push your code to GitHub**:
   - Create a repository on [GitHub](https://github.com/new).
   - Push your FortTran project to GitHub.
2. **Connect to Vercel**:
   - Go to [Vercel](https://vercel.com) and sign in with GitHub.
   - Click **"Add New..."** → **"Project"** and select your FortTran repository.
   - In **Environment Variables**, add:
     - `GEMINI_API_KEY` (your Google Gemini API key from Google AI Studio)
   - Click **Deploy**.
3. **Add a Free Custom Domain (Optional)**:
   - In your Vercel Project Settings → **Domains**, enter any custom domain you own (e.g., `chat.yourname.com`).
   - SSL certificates and HTTPS are issued automatically for free.

---

### Option 2: Render (Free Web Service)
1. Create an account on [Render](https://render.com).
2. Click **New +** → **Web Service** and connect your GitHub repository.
3. Configure:
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
4. In **Environment Variables**, add `GEMINI_API_KEY`.
5. Your app will be live at `https://your-app.onrender.com`.

---

## 🔐 Firebase Authentication Setup
In your [Firebase Console](https://console.firebase.google.com):
1. Navigate to **Authentication** → **Settings** → **Authorized domains**.
2. Add your new domain (e.g. `your-app.vercel.app` or your custom domain).
3. Under **Sign-in method**, ensure **Google** and **Email/Password** are enabled.
