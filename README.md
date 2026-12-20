# FortTran — Fortress-Grade Messaging & AI

FortTran is a real-time messaging, HD WebRTC calling, and multimodal AI web application built with React, Vite, Tailwind CSS, Express, and Firebase.

---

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
