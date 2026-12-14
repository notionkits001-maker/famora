# Famora

**Everyone gets a chance.** The social app where every new creator gets a fair chance to go viral.

This is the first website version (the MVP): a mobile-first web app that works on phones and laptops and can be added to the phone's home screen like an app.

---

## What's included

| Area | Features |
|---|---|
| Accounts | Our own login system (username/email + password), 18+ date-of-birth check, city, sessions that last 30 days |
| Moments | Everything is a **Moment**: a photo or a video (up to 30 seconds) that everyone can see and that **disappears after 24 hours**. Its file is deleted from storage automatically. Up to 10 moments per person per day |
| Phone shrinking | The phone shrinks videos (720p, about 1 Mbps, first 30 seconds: a 30-second moment is about 4 MB) and photos (1080px JPEG) **before** uploading, and makes a tiny preview picture for grids. If a phone can't shrink a video, the original is uploaded and the server cuts it to 30 seconds |
| Feed | Full-screen swipe feed. Every moment is shown to everybody: moments you haven't seen yet come first, newest first. Only the video on screen and the next one are loaded. Each phone keeps a copy of moments it has watched (deleted after ~26 hours), so **rewatching uses no data transfer** |
| Interactions | Like, comment, save, share, follow, report |
| Safety | Claude Haiku (AI) checks every upload and every new profile photo in a few seconds. The AI **never removes anything, gives strikes, or messages users**: anything it flags is hidden and waits in your review queue · 3 reports pause a post · only posts **you** reject count as strikes. Strikes **never ban anyone automatically**; only your Ban button does |
| Pages | Profile (posts, saved, stats), Explore + people search, Notifications, City leaderboard, Edit profile, Community rules |
| Admin | Review queue with Approve / Reject / Ban, quick numbers, and a **free storage meter**. Video uploads pause by themselves at 90% of the free limits and photo uploads at 97%, so the free plan is never exceeded |

---

## 1. Run it on your computer (testing)

You need **Node.js 20 or newer** (download from nodejs.org).

```bash
cd famora
npm install
cp .env.example .env.local     # then open .env.local and put your email in ADMIN_EMAILS
npm run dev
```

Open **http://localhost:3000**, sign up with the email you put in `ADMIN_EMAILS` (that makes you the admin), and sign up a second account in another browser to test the feed.

While testing:
- The database is built in, so there's nothing to install. Data is saved in the `.data` folder.
- Photos and videos are saved in `.data/uploads` (no Vercel Blob or Cloudflare needed).
- The AI check isn't set up (no `ANTHROPIC_API_KEY`), so **every new post and profile photo waits in your Review queue** (shield icon). Approve it and it goes live.

> The built-in database is for testing only. Stop the app with Ctrl+C (don't force-kill it), or recent changes may be lost. Use real PostgreSQL when you go live.

---

## 2. Going live (free testing setup)

| What | Service | Cost |
|---|---|---|
| Website hosting | Vercel **Hobby** | free |
| Database | Neon **Free** (Singapore) | free |
| Photo/video storage | Vercel **Blob** on Hobby (1 GB stored, 10 GB sent per month) | free. On Hobby, Vercel **blocks** uploads when a free limit is hit instead of charging |
| Moderation | Claude Haiku via Anthropic API | about $0.40 per 1,000 video checks (estimate), paid from your Anthropic credit |

Environment settings (see `.env.example`): `DATABASE_URL` (added by Neon), `BLOB_READ_WRITE_TOKEN` (added when you create a Blob store and connect it to the project), `ADMIN_EMAILS`, `ANTHROPIC_API_KEY`, `REVIEW_AI_APPROVALS`.

The database tables are created automatically the first time the app starts.

---

## 3. Storage options

- **Vercel Blob (used now):** in Vercel, open the project → **Storage → Create → Blob**, connect it to the project, then redeploy. Nothing else to set.
- **Cloudflare R2 (later, when Famora grows):** set the `R2_…` values instead of `BLOB_READ_WRITE_TOKEN`. R2 can charge your card once you pass its free tier, so only switch when you are ready to pay. Add a CORS policy on the bucket allowing `PUT, GET, HEAD` with header `Content-Type` from your website address.

---

## 4. Turn on the AI check (Claude Haiku)

How it works: right after every upload and every new profile photo, Famora sends a few frames (and the caption) to Claude Haiku through the Anthropic API. The answer comes back in a few seconds.

1. Go to **platform.claude.com** (Anthropic Console), sign in, and add some credit under **Billing**.
2. Open **API keys → Create key**, name it "Famora", and copy it.
3. In Vercel: **Project → Settings → Environment Variables**, add `ANTHROPIC_API_KEY` with that key, then redeploy.
4. Upload a test photo. It should go live (or land in your Review queue) within a few seconds.

**Cost:** Haiku 5.5 is priced per token. Checking a video (5 small frames + caption) is roughly 3,500 tokens, about **$0.0004 per video, or around $0.40 per 1,000 uploads** (an estimate; photos cost less). Set a monthly spend limit in the Console to stay safe.

**What the AI's answers do (posts and profile photos):** SAFE: it goes live. UNSAFE or UNSURE: nothing happens to the user (no removal, no strike, no message). It stays hidden and waits in your Review queue with the AI's reason, and you decide. Only your Reject counts as a strike, and strikes never ban anyone automatically. Only your Ban button bans.

**Safety nets built in:**
- If the AI isn't set up, fails, or answers with something unexpected, the post or photo goes to **your Review queue**. Nothing unchecked is published for new creators.
- With `REVIEW_AI_APPROVALS=true`, every post the AI approves also appears in your queue so you can double-check during the first weeks.
- To try a different Claude model, set `ANTHROPIC_MODEL` (default `claude-haiku-5-5`).

## 5. Video cutting

Phones shrink and cut videos themselves before uploading. If a phone can't (old browser, or no sound encoder), videos longer than 30 seconds are cut on the server with **ffmpeg**, which comes with the project (the `ffmpeg-static` package), so there's nothing to install. The cut copies the video without re-encoding, so it takes about a second and keeps the quality. If a host ever blocks the bundled ffmpeg, install ffmpeg on the server and set `FFMPEG_PATH`. Even if cutting fails, the player still stops at 30 seconds.

## 6. Changing the rules

All the main numbers are in **`src/lib/config.ts`**: cities, report limits, upload sizes and video length, the minimum age, how long a moment lasts, moments per day, shrinking sizes, the free limits and when uploads pause.

---

## Project map

```
db/schema.sql                 database tables
src/lib/config.ts             all the rules and limits
src/lib/feed.ts               feed, views, likes, comments, reports, leaderboard
src/lib/moderation.ts         AI decisions, review queue, strikes, bans
src/lib/ai-check.ts           Claude Haiku safety check (frames + caption → SAFE / UNSAFE / UNSURE)
src/lib/auth.ts               login system
src/lib/storage.ts            Vercel Blob / Cloudflare R2 / local file storage
src/lib/moments.ts            24-hour moments, file clean-up, daily limit, storage meter
src/lib/shrink.ts             phone-side shrinking of videos and photos, preview pictures
src/lib/media-cache.ts        phone keeps watched moments, so rewatching is free
src/app/(app)/...             logged-in pages (feed, upload, profile, admin…)
src/app/(auth)/...            login, signup, community rules
src/app/api/...               backend endpoints
```

---

## Not built yet (next steps)

- **Password reset by email**: needs an email service (e.g. Resend or Amazon SES)
- **Blocking re-uploads of removed videos** (fingerprinting): needs ffmpeg on the server
- **Part 2 engagement features**: text moments, polls, challenges, streaks, invites
- **Login rate limiting** (stops password guessing): add before a big launch
- **Fair-chance levels** (300 → 3,000 → 30,000 viewers) once there are enough users
- **Push notifications**, Stories, DMs, sounds/music, Android app
- **CSAM hash-matching** (PhotoDNA / Thorn Safer): apply to those programs before scaling
