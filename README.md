# 🎬 Tollywood Auction League

**Build Your Dream Tollywood Empire!** A real-time, multiplayer, IPL-style mega auction for Telugu movies. Friends join one room from any phone, tablet or laptop on any network, get equal purses, and bid live for 227 Telugu films. The team with the strongest collection wins.

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router, Framer Motion, Socket.IO client, canvas-confetti
- **Backend:** Node.js, Express, Socket.IO, MongoDB + Mongoose, JWT session tokens, QR codes (`qrcode`)
- **Hosting:** one Vercel project (frontend and backend) with MongoDB Atlas. Also runs on any Node host

---

## Features

| Area | What's included |
|---|---|
| Rooms | Unique 6-digit code, invite URL, QR code, 2–10 teams, host role, online/offline status, remove team (lobby) |
| Joining | By code, invite link or QR scan. Team name, player name, emoji or uploaded logo. "Continue as…" after closing a tab |
| Host setup | Purse, min increment, timer, movie count, random/sequential order, max movies per team, scoring weights, bonuses, editable base prices, pool reshuffle |
| Game modes | All movies · Superstar · Director · Genre · Classic Cinema (before year X) · Surprise Movies (mystery lots) |
| Live auction | Poster, details, base price, highest bid and bidder, server-synced countdown, bidder count, +1/+2/+5/+10 Cr and custom bids, live bid feed, SOLD/UNSOLD animations, synthesized sound effects |
| Rules (server-enforced) | Minimum increment, purse limit, no outbidding yourself, no duplicate ownership, team cap, stale-lot and rapid-duplicate protection, atomic handling of simultaneous bids |
| Host controls | Start, pause, resume, sell now/next, mark unsold, undo last result (refund + re-auction), re-auction selected/all unsold, skip unsold, end auction, activity log |
| Resilience | Host disconnect auto-pauses (5 s grace) and auto-resumes on return; players refresh and reconnect without losing anything; state persisted to MongoDB and shared by all server instances, so a restart or crash loses nothing |
| Dashboards | Per-team purse, spend, movies, avg rating, genre diversity, most expensive, live score; poster gallery sortable by price, year, rating, genre |
| History & stats | Every lot with base/final price, winner, bid count and full bid timeline; spend and bids per team, highest sale, most contested |
| Results | Weighted leaderboard, bonuses, best and most expensive purchase, winner celebration with confetti, CSV/JSON download, print to PDF, public results page, "Previous Auction Results" on the home page |

## Sound and songs

- Effects (bids, countdown, gavel, results) are generated in the browser. 🔊 mutes everything.
- **🎵 Songs** in the auction room plays Telugu hits through YouTube's official embedded player, on that device only. YouTube may show ads.
- Edit the list in `client/src/lib/songs.js`: add the 11-character id from a YouTube link, plus the title and film.

## Scoring

Every factor is normalized to 0–100, then combined with the host's weights (default 40/30/20/10):

- **Popularity:** the team's total popularity ÷ the best team's total
- **Rating:** average movie rating × 10
- **Genre diversity:** unique genres owned ÷ the most any team owns
- **Budget efficiency:** sum of base prices ÷ amount actually paid (capped at 1)
- **Blockbuster Bonus** (optional): +5 for 6 or more genres. **Budget Challenge** (optional): +5 for 3 or more movies while spending ≤70% of the purse.

A team with no movies scores 0. Ties go to the team with more purse left, then more movies.

## Movie database

`server/src/data/movies.js` holds **227 unique Telugu films** from 1953 to 2025: all the titles in the brief plus classics, cult favorites and recent hits. Each has an ID, title, year, lead actors, director, genres, language, rating, popularity, tier and base price. Duplicates are rejected by title and by slug, and the DB has unique indexes.

Base prices come from a value score (70% popularity, 30% rating), mapped onto the tiers: Mega Blockbuster ₹10–15 Cr, Blockbuster ₹7–10, Super Hit ₹5–7, Hit ₹3–5, Average ₹2–3, Underrated/Cult Classic ₹1–2. Low-profile films rated ≥7.8 are cult classics. Hosts can override any price in the lobby.

> Ratings and popularity are editorial approximations for game balance, not official figures.

**Posters:** `npm run posters` (in `server/`) looks up each film's poster on Wikipedia (`upload.wikimedia.org`) and caches the URLs in `server/src/data/posters.json`. Any film without a poster, or whose image fails to load, gets a generated cinematic poster card instead.

---

## Run locally

Prerequisites: **Node 20+** and **MongoDB** (local, or a free MongoDB Atlas cluster).

```bash
npm run install:all
cp server/.env.example server/.env     # edit MONGODB_URI if needed
```

Terminal 1, the API and Socket.IO on :4000 (seeds the movies automatically):

```bash
npm run dev:server
```

Terminal 2, the React app on :5173 (proxies `/api`, including WebSockets, to :4000):

```bash
npm run dev:client
```

Open http://localhost:5173. To play as several teams on one computer, use **separate browser tabs**: each tab keeps its own session. Players on phones on the same Wi-Fi can open `http://<your-laptop-ip>:5173`.

### Tests

With a server running, the end-to-end suite drives **three independent socket clients** through a full auction: create, join by code or link, sync, bid broadcast, insufficient funds, countdown reset, timed sale, purse deduction, reconnect, pause/resume, host disconnect/reconnect, simultaneous bids, undo, re-auction, leaderboard and persistence. It checks 42 assertions.

```bash
SERVER_URL=http://localhost:4000 npm run test:e2e
```

`SERVER_URL` also accepts several comma-separated instances that share one database, which is how Vercel runs the app. `server/src/scripts/stress-test.js` has six teams bidding at once and checks that nothing is sold twice and every purse adds up. Both create rooms in whichever database the server uses, so point test servers at a separate one.

---

## Deploy to Vercel

1. **Atlas:** create a database user limited to `readWrite` on `tollywood_auction`. Under Network Access allow `0.0.0.0/0` (Vercel has no fixed addresses).
2. **GitHub:** push this folder to a repo.
3. **Vercel:** Add New → Project → import the repo. Leave **Root Directory** as the repo root and don't change the build settings; `vercel.json` has them.
4. Add the environment variables `MONGODB_URI` (ending in `/tollywood_auction?...`) and `JWT_SECRET` (a long random string), then deploy.
5. Check `https://<your-app>.vercel.app/api/health`. It should show `"movies":227`.

The function runs in Mumbai (`bom1`), next to the Atlas cluster. If the cluster moves, change `regions` in `vercel.json`.

**Limits to know about:** Vercel cuts connections after 300 s, so the server recycles each one at about 4 minutes, between movies when it can, and players reconnect within a moment. Open connections count towards the plan's function usage, so close the tabs after a game.

### Other hosts
Any host that runs a Node process works too: build with `npm run build`, start with `npm start`, and set the same variables plus `NODE_ENV=production`. `render.yaml` is ready for Render.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `MONGODB_URI` | server | MongoDB connection string |
| `JWT_SECRET` | server | Signs player session tokens (**required in production**) |
| `CLIENT_ORIGINS` | server | Comma-separated allowed frontend origins (split deploys) |
| `CLIENT_URL` | server | Public frontend URL for invite links / QR codes |
| `SOCKET_MAX_AGE_MS` | server | When to recycle connections (230000 on Vercel, otherwise off) |
| `PORT` | server | Defaults to 4000 |
| `INTERMISSION_MS`, `HOST_GRACE_MS` | server | Pause after each lot (4500) / disconnect grace (5000) |
| `VITE_SERVER_URL` | client | Backend URL when the frontend is hosted separately |

---

## Architecture

```
client/  React SPA
  src/pages        Home · CreateAuction · JoinAuction · Room · Results
  src/components   Lobby · Stage (poster, countdown, bid panel, SOLD overlay) · HostControls
                   Panels (teams, bid feed, dashboard, history, unsold, stats, activity) · EndScreen
  src/hooks        useAuction (socket, state, server clock offset)
api/index.mjs  Vercel entry point
server/  Express + Socket.IO
  src/auction/engine.js    auction rules: bids, lots, host actions, what is due and when
  src/auction/store.js     shared room state in MongoDB, timers, presence, instance sync
  src/app.js               Express + Socket.IO server, used by index.js and Vercel
  src/auction/scoring.js   leaderboard + statistics
  src/routes/api.js        REST: rooms, join, session, invite/QR, pool, bids, results, movies
  src/socket.js            authenticated sockets, bid + host action handlers
  src/models               User, Movie, AuctionRoom, Player, Team, Bid, AuctionHistory, AuctionResult
```

**How sync works:** MongoDB holds each room's state and is the only source of truth, because players in one room may be connected to different server instances. A change is validated against a copy of the room and saved only if the room's revision hasn't moved; otherwise it is re-validated against the newer state. That is why two teams can never win the same lot, even when they bid on different instances. Instances follow each other's changes through a MongoDB change stream (with polling as a fallback) and send `auction-state-updated` plus the specific events (`new-bid`, `movie-sold`, …) to their own players.

Countdowns use a saved **deadline timestamp**. Every instance with players in the room arms a timer for it, and the revision check lets exactly one of them close the lot. Clients only display the time, corrected for clock differences.

**Sessions:** creating or joining a room returns a JWT bound to that player and room. It's kept in the tab's `sessionStorage`, so a refresh reconnects as the same team, and in `localStorage` for "Continue as…". Sockets without a valid token for an existing room are refused. Browsers never store auction state.

**Security notes:** host-only actions are checked on the server, inputs are sanitized and length-limited, uploaded logos are size- and type-checked data URLs, and create/join endpoints are rate-limited. Bids are rate-limited per player, and Helmet and CORS are configured.
