# Focus League

An anonymous focus timer with a daily and weekly leaderboard, built for a student group
that wants consistency and healthy competition without turning it into a social network.

Start the clock only for work that moves your goals: competitive programming, open source
and GSoC, your own AI/ML tracks, speaking practice. Assignments, event planning and busy
work do not count.

## What it does

- **No accounts.** A random device id lives in `localStorage`. Clearing site data gives you
  a fresh identity.
- **Anonymous board.** Everyone shows up as `Anon K7QF`. You see your own row marked, and
  nothing about anyone else.
- **Daily and weekly views.** Day and week boundaries are Asia/Kolkata (Monday week start).
- **Server-timed.** The browser never reports a duration. `POST /api/start` stamps the
  server time, `POST /api/stop` computes the elapsed seconds, so editing the page or the
  clock does nothing.

## Honesty rules

- Sessions under 60 seconds are discarded.
- A single session is capped at 4 hours. A session nobody stops is dropped after 4 hours (counted 0), so an open tab cannot farm hours.
- A device can count at most 12 hours per day and 24 sessions per day.
- New devices per network are capped at 6 per day, so one person cannot flood the board.
- Only `ended` sessions with counted time appear on the board.

## Pages

| Route | Page |
| --- | --- |
| `/` | Timer, today's quick stats and the top of today's board |
| `/leaderboard` | Full board, today or this week (`?period=week`) |
| `/stats` | Your totals, streak, best day, last 7 days, recent sessions |
| `/about` | Why it exists, what counts as focus, how it is built |

Mobile uses a bottom tab bar; wide screens get the top nav. Every page is a real
document (clean URLs on Vercel), so links, back button and refreshes all work.

## Design

Dark surface, one violet accent, and an ember tone reserved for "live" and "you". Inter for
interface text, JetBrains Mono for numbers (tabular figures everywhere so digits never
jitter). The timer page leads with the clock: a huge tabular readout, a minute rail under it,
and a single button that turns ember while a session runs. The board is ranked rows with a
proportional bar and your own row marked; stats has a real seven-day bar chart with a value
axis. Mobile gets a floating three-tab bar, wide screens a segmented pill nav with icons.
Skeleton rows cover the first load, and the toast matches the surfaces.

## Stack

- Static frontend: the four `.html` pages, `styles.css`, and `js/` (no build step, no framework).
- API: Vercel serverless functions in `api/`, Node 20, `pg` against Postgres.
- Database: Supabase Postgres (`db/schema.sql`), direct connection over the pooler.

## Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/start` | Start (or resume) a session for a device and category |
| POST | `/api/stop` | Stop a session, compute counted seconds, return rank |
| GET | `/api/board?period=day\|week&deviceId=` | Leaderboard with your row marked |
| GET | `/api/me?deviceId=` | Your totals, streak, ranks, running session |
| GET | `/api/history?deviceId=` | Last 14 days of daily totals and your 12 recent sessions |
| GET | `/api/health` | Liveness and database check |

## Environment

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Supabase pooler, SSL on) |
| `IP_SALT` | Salt for the hashed IP used by the per-network device cap |
| `DEVICE_CAP_PER_NETWORK_DAY` | Optional. New browser identities allowed per network per day. Default 6. Raise it for a group launch (e.g. 50) and unset it to go back. |

## Local development

```bash
npm install
# create the tables once
psql "$DATABASE_URL" -f db/schema.sql
npx vercel dev
```

## Deploy

```bash
npx vercel --prod
```

Set `DATABASE_URL` and `IP_SALT` in the project environment first.
