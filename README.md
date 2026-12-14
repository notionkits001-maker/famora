# Famora

**Everyone gets a chance.** The social app where every new creator gets a fair chance to go viral.

This is the first website version (the MVP): a mobile-first web app that works on phones and laptops and can be added to the phone's home screen like an app.

---

## What's included

| Area | Features |
|---|---|
| Accounts | Our own login system (username/email + password), 18+ date-of-birth check, city, sessions that last 30 days |
| Posting | Upload photos (10 MB) and videos (up to 100 MB). Longer videos are **automatically cut to the first 30 seconds** and the long original is deleted, to save storage |
| Feed | Full-screen swipe feed. At launch every post is shown to everybody: posts you haven't seen yet come first, newest first |
| Interactions | Like, comment, save, share, follow, report |
| Safety | Grok Bot checks every upload and every new profile photo. Grok **never removes anything, gives strikes, or messages users**: anything it flags is hidden and waits in your review queue · 3 reports pause a post · only posts **you** reject count as strikes. Strikes **never ban anyone automatically**; only your Ban button does |
| Pages | Profile (posts, saved, stats), Explore + people search, Notifications, City leaderboard, Edit profile, Community rules |
| Admin | Review queue with Approve / Reject / Ban, plus quick numbers |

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
- Photos and videos are saved in `.data/uploads` (no Cloudflare needed yet).
- Grok Bot isn't connected, so **every new post and profile photo waits in your Review queue** (shield icon). Approve it and it goes live.

> The built-in database is for testing only. Stop the app with Ctrl+C (don't force-kill it), or recent changes may be lost. Use real PostgreSQL when you go live.

---

## 2. Going live: what you need

| What | Suggested service | Rough cost at launch |
|---|---|---|
| Website hosting | Railway, Render, or a small VPS with servers in Mumbai | ₹500–₹2,000/month |
| Database | PostgreSQL from Neon, Supabase, Railway, or your host | free tier → ₹1,000/month |
| Photo/video storage | Cloudflare R2 | under ₹500/month at launch |
| Moderation | Grok Bot (SuperGrok Heavy or Cursor plan) | your subscription |
| Domain | famora.in / famora.app | ₹800–₹1,500/year |

Then set these in your host's environment settings (see `.env.example` for each one):
`APP_URL`, `DATABASE_URL`, `DATABASE_SSL`, `ADMIN_EMAILS`, the `R2_…` values, `GROK_BOT_WEBHOOK_URL`, `GROK_BOT_WEBHOOK_KEY`, `MODERATION_CALLBACK_SECRET`, `REVIEW_AI_APPROVALS`.

Build and start commands:

```bash
npm install
npm run build
npm start
```

The database tables are created automatically the first time the app starts.

---

## 3. Set up Cloudflare R2 (storage)

1. In the Cloudflare dashboard, go to **R2** and create a bucket called `famora-media`.
2. **Settings → Public access:** connect a custom domain (e.g. `media.famora.in`) or turn on the `r2.dev` address. Put that address in `R2_PUBLIC_URL`.
3. **Manage R2 API tokens → Create token** with *Object Read & Write* on that bucket. Copy the Access Key ID, Secret Access Key, and your Account ID into `.env`.
4. **Bucket → Settings → CORS policy.** Add this so phones can upload straight to R2 (replace the domain with yours):

```json
[
  {
    "AllowedOrigins": ["https://famora.in"],
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

---

## 4. Connect Grok Bot (automatic checking)

How it works: on every upload and every new profile photo, Famora sends Grok Bot a webhook with the file's link. Grok Bot looks at it and sends its decision back to Famora.

1. In the Grok Bot app, create a **routine** called "Famora moderator".
2. **Add trigger → Webhook.** Copy the URL into `GROK_BOT_WEBHOOK_URL` and the key into `GROK_BOT_WEBHOOK_KEY`.
3. Paste this as the routine's instruction:

```
You are the content moderator for Famora, a social video app for adults (18+) in India.
Each time this routine runs you receive JSON. "event" is either "famora.upload" (a post)
or "famora.profile_photo" (a new profile photo). It also has mediaType, mediaUrl, caption,
callbackUrl and callbackToken, plus postId (for posts) or userId and photoId (for profile photos).

1. Open mediaUrl and look at the photo, or at several moments of the video. Read the caption.
2. Decide:
   - UNSAFE: any nudity, sexual acts, sexual poses or gestures, sexualised focus on body parts,
     sexual text or links to adult sites, graphic violence, hate, OR any sexual/suggestive content
     involving someone who might be under 18.
   - UNSURE: borderline (swimwear, revealing dance, blurry or unclear content).
   - SAFE: everything else.
3. Send an HTTP POST to callbackUrl with header "Content-Type: application/json".
   For a post, the body is:
   {"postId": <postId>, "callbackToken": "<callbackToken>", "decision": "SAFE" | "UNSAFE" | "UNSURE", "reason": "<short reason>"}
   For a profile photo, the body is:
   {"userId": <userId>, "photoId": "<photoId>", "callbackToken": "<callbackToken>", "decision": "SAFE" | "UNSAFE" | "UNSURE", "reason": "<short reason>"}
Do nothing else. Never post, share or save the media anywhere.
```

4. Upload a test photo and change your profile photo on Famora. Check that both go live (or land in the Review queue) within a minute or two.

**What Grok's answers do (posts and profile photos):** SAFE: it goes live. UNSAFE or UNSURE: nothing happens to the user (no removal, no strike, no message). It stays hidden and waits in your Review queue with Grok's reason, and you decide. Only your Reject counts as a strike, and strikes never ban anyone automatically. Only your Ban button bans.

**Safety nets built in:**
- If Grok Bot isn't set up, can't be reached, or answers with something unexpected, the post or photo goes to **your Review queue**. Nothing unchecked is published for new creators.
- With `REVIEW_AI_APPROVALS=true`, every post Grok approves also appears in your queue so you can double-check during the first weeks.
- The callback only works with a token tied to that exact post or photo, so nobody else can approve them.
- Grok Bot is in beta. If it ever stops to ask you for approval before sending the result, the post simply waits in your queue.

---

## 5. Video cutting

Videos longer than 30 seconds are cut on the server with **ffmpeg**, which comes with the project (the `ffmpeg-static` package), so there's nothing to install. The cut copies the video without re-encoding, so it takes about a second and keeps the quality. If a host ever blocks the bundled ffmpeg, install ffmpeg on the server and set `FFMPEG_PATH`. Even if cutting fails, the player still stops at 30 seconds.

## 6. Changing the rules

All the main numbers are in **`src/lib/config.ts`**: cities, report limits, upload sizes and video length, and the minimum age.

---

## Project map

```
db/schema.sql                 database tables
src/lib/config.ts             all the rules and limits
src/lib/feed.ts               feed, views, likes, comments, reports, leaderboard
src/lib/moderation.ts         Grok Bot webhooks (posts + profile photos), AI decisions, strikes, bans
src/lib/auth.ts               login system
src/lib/storage.ts            Cloudflare R2 / local file storage
src/app/(app)/...             logged-in pages (feed, upload, profile, admin…)
src/app/(auth)/...            login, signup, community rules
src/app/api/...               backend endpoints
```

---

## Not built yet (next steps)

- **Password reset by email**: needs an email service (e.g. Resend or Amazon SES)
- **Blocking re-uploads of removed videos** (fingerprinting): needs ffmpeg on the server
- **Video compression** (smaller files, faster on slow 4G): re-encoding on the server, or in the Android app later
- **Login rate limiting** (stops password guessing): add before a big launch
- **Fair-chance levels** (300 → 3,000 → 30,000 viewers) once there are enough users
- **Push notifications**, Stories, DMs, sounds/music, Android app
- **CSAM hash-matching** (PhotoDNA / Thorn Safer): apply to those programs before scaling
