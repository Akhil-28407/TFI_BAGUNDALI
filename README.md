# 🎬 Tollywood Auction League

**Build Your Dream Tollywood Empire!** A real-time, multiplayer, IPL-style mega auction for Telugu movies. Friends join one room from any phone, tablet or laptop on any network, get equal purses, and bid live for 227 Telugu films. The team with the strongest collection wins.

- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router, Framer Motion, Socket.IO client, canvas-confetti
- **Backend:** Node.js, Express, Socket.IO, MongoDB + Mongoose, JWT session tokens, QR codes (`qrcode`)
- **Hosting:** one Render/Railway web service, or Vercel (frontend) + Render/Railway (backend), with MongoDB Atlas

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
| Resilience | Host disconnect auto-pauses (2.5 s grace) and auto-resumes on return; players refresh and reconnect without losing anything; state persisted to MongoDB and restored after a server restart |
| Dashboards | Per-team purse, spend, movies, avg rating, genre diversity, most expensive, live score; poster gallery sortable by price, year, rating, genre |
| History & stats | Every lot with base/final price, winner, bid count and full bid timeline; spend and bids per team, highest sale, most contested |
| Results | Weighted leaderboard, bonuses, best and most expensive purchase, winner celebration with confetti, CSV/JSON download, print to PDF, public results page, "Previous Auction Results" on the home page |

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

Terminal 2, the React app on :5173 (proxies `/api` and `/socket.io` to :4000):

```bash
npm run dev:client
```

Open http://localhost:5173. To play as several teams on one computer, use **separate browser tabs**: each tab keeps its own session. Players on phones on the same Wi-Fi can open `http://<your-laptop-ip>:5173`.

### Tests

With a server running, the end-to-end suite drives **three independent socket clients** through a full auction: create, join by code or link, sync, bid broadcast, insufficient funds, countdown reset, timed sale, purse deduction, reconnect, pause/resume, host disconnect/reconnect, simultaneous bids, undo, re-auction, leaderboard and persistence. It checks 42 assertions.

```bash
SERVER_URL=http://localhost:4000 npm run test:e2e
```

---

## Deploy publicly (play from anywhere)

### 1. MongoDB Atlas
Create a free cluster, add a database user, allow network access (`0.0.0.0/0` for Render/Railway), and copy the connection string, e.g. `mongodb+srv://user:pass@cluster.mongodb.net/tollywood_auction`.

### 2a. One service on Render (simplest)
The backend serves the built React app, so everything is same-origin with no CORS setup.

1. Push this folder to a GitHub repo.
2. In Render, choose **New → Blueprint** and pick the repo (it reads `render.yaml`). Or create a **Web Service** with:
   - Build command: `npm run build`
   - Start command: `npm start`
   - Health check path: `/api/health`
3. Environment variables: `NODE_ENV=production`, `MONGODB_URI=<atlas uri>`, `JWT_SECRET=<long random string>`.
4. Open `https://<your-service>.onrender.com`. Share the room code, link or QR with friends on any network.

Railway works the same way: same build/start commands and env vars. `RAILWAY_PUBLIC_DOMAIN` is allowed automatically.

### 2b. Vercel frontend + Render/Railway backend
1. Deploy the backend as above. Set `CLIENT_ORIGINS=https://<your-app>.vercel.app` and `CLIENT_URL=https://<your-app>.vercel.app` (CLIENT_URL is used for invite links and QR codes).
2. In Vercel, import the repo with **Root Directory** `client`, framework Vite. Set `VITE_SERVER_URL=https://<your-backend>.onrender.com`. `client/vercel.json` already rewrites routes for the SPA.
3. Redeploy both. Socket.IO connects to the backend over WebSocket (falling back to polling).

> Render's free plan sleeps after inactivity; the first request takes ~30–60 s to wake it. Use a paid instance for game nights.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `MONGODB_URI` | server | MongoDB connection string |
| `JWT_SECRET` | server | Signs player session tokens (**required in production**) |
| `CLIENT_ORIGINS` | server | Comma-separated allowed frontend origins (split deploys) |
| `CLIENT_URL` | server | Public frontend URL for invite links / QR codes |
| `PORT` | server | Defaults to 4000 |
| `INTERMISSION_MS`, `HOST_GRACE_MS` | server | Pause after each lot (4500) / host-disconnect grace (2500) |
| `VITE_SERVER_URL` | client | Backend URL when the frontend is hosted separately |

---

## Architecture

```
client/  React SPA
  src/pages        Home · CreateAuction · JoinAuction · Room · Results
  src/components   Lobby · Stage (poster, countdown, bid panel, SOLD overlay) · HostControls
                   Panels (teams, bid feed, dashboard, history, unsold, stats, activity) · EndScreen
  src/hooks        useAuction (socket, state, server clock offset)
server/  Express + Socket.IO
  src/auction/engine.js    authoritative room state machine, timers, validation, persistence
  src/auction/scoring.js   leaderboard + statistics
  src/routes/api.js        REST: rooms, join, session, invite/QR, pool, bids, results, movies
  src/socket.js            authenticated sockets, bid + host action handlers
  src/models               User, Movie, AuctionRoom, Player, Team, Bid, AuctionHistory, AuctionResult
```

**How sync works:** the server holds one in-memory state object per room and is the only source of truth. Every change is validated there, broadcast as `auction-state-updated` (plus the specific events `room-created`, `player-joined`, `player-left`, `auction-started`, `auction-paused`, `auction-resumed`, `movie-selected`, `new-bid`, `bid-rejected`, `movie-sold`, `movie-unsold`, `next-movie`, `auction-ended`), and written to MongoDB. Countdowns use a **server deadline timestamp**. Clients only display it, correcting for their clock offset with a `time:sync` round-trip. Node handles one event at a time, so two simultaneous bids are applied in order and the second is re-validated against the first; two teams can never win the same lot.

**Sessions:** creating or joining a room returns a JWT bound to that player and room. It's kept in the tab's `sessionStorage`, so a refresh reconnects as the same team, and in `localStorage` for "Continue as…". Sockets without a valid token for an existing room are refused. Browsers never store auction state.

**Security notes:** host-only actions are checked on the server, inputs are sanitized and length-limited, uploaded logos are size- and type-checked data URLs, and create/join endpoints are rate-limited. Bids are rate-limited per player, and Helmet and CORS are configured.
