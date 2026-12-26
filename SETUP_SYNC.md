# Cloud Sync & Phone PWA Setup Guide

This planner is **offline-first**: it always saves immediately to `localStorage`, and only loads Supabase when configured. Follow these 5 short steps to sync securely between your PC and phone.

---

## 1. Create a Free Supabase Project & Table
1. Create a project at [supabase.com](https://supabase.com) (Sydney `ap-southeast-2` region is fastest in Australia).
2. In your Supabase dashboard, open **SQL Editor → New query**.
3. Copy and paste the entire contents of `supabase-schema.sql` and click **Run**.
   - This creates the `planner_state` table and enables strict **Row-Level Security (RLS)** so only your signed-in account (`auth.uid() = user_id`) can read or write your planner data.

## 2. Copy Your Project URL & Anon Key
1. Go to **Project Settings → API** (or **Data API / API Keys**).
2. Copy:
   - **Project URL** (e.g. `https://abcdefghijkl.supabase.co`)
   - **`anon` / `public` key** (safe in browser apps **only** because RLS is enabled above).
   - **Never** use your `service_role` secret key in the frontend.

## 3. Configure Auth & Redirect URLs
1. In Supabase, go to **Authentication → URL Configuration**:
   - **Site URL**: `https://<your-github-username>.github.io/Personal-Planner-2027/`
   - **Redirect URLs** (add all URLs you open the planner from):
     - `https://<your-github-username>.github.io/Personal-Planner-2027/`
     - `http://localhost:8000/`
     - `http://127.0.0.1:8000/`
2. Choose your sign-in method under **Authentication → Providers**:
   - **Email (Magic Link)**: enabled by default — works out of the box with zero extra setup.
   - **Google Sign-In** (optional): enable **Google** in Supabase Providers and paste your Google Cloud OAuth Client ID & Secret (using the Supabase callback URL shown on that screen).

## 4. Connect Your App (PC & Phone)
Choose whichever fits how you open the planner:

- **Option A — In-App Setup (Best for GitHub Pages + Phone)**:
  1. Open your GitHub Pages URL on PC (and phone).
  2. Go to **Me → Cloud Sync → Configure Supabase**.
  3. Paste your **Project URL** and **`anon` public key**, click **Save Connection**, then sign in with **Google** or **Email Magic Link**.
  - These connection details stay in `localStorage` on each device — nothing sensitive is committed to GitHub.
- **Option B — Local `src/config.js` (Optional for Localhost)**:
  1. Copy `src/config.example.js` to `src/config.js` (`src/config.js` is already in `.gitignore`).
  2. Paste your `SUPABASE_URL` and `SUPABASE_ANON_KEY`.

## 5. Install on Your Phone (Full-Screen PWA)
- **iPhone (Safari)**: Open your GitHub Pages URL → tap the **Share** button → **Add to Home Screen** → **Add**.
- **Android (Chrome)**: Open your GitHub Pages URL → tap the **⋮ menu** → **Add to Home screen / Install app**.

---

## How Sync & Conflict Safety Work
- Every edit saves instantly to `localStorage`, then pushes to Supabase after a **~2 second debounce**.
- Opening the app or returning to the tab automatically pulls the latest cloud snapshot.
- If the cloud version is newer by **>2 seconds**, the app automatically saves a local safety backup before updating — you can revert anytime via **Restore previous local backup** in **Me → Cloud Sync**. If you also have unsynced offline edits on this device, it prompts you to pick **Use Cloud** or **Keep This Device**.
