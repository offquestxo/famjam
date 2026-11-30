# FamJam: party games for the whole family

The TV (or laptop) shows the game. Everyone plays from their phone or iPad, with nothing to install. Players join with a 4-letter room code or by scanning a QR code, like Kahoot.

## The 13 games

| | Game | How it plays | Players |
|---|---|---|---|
| 🏎️ | **PartyKart** | Top-down racer. Each phone becomes a gamepad (steer, gas, brake, item). 3 tracks, boost pads, item boxes, bananas. | 1–16 |
| 🧠 | **Family Trivia** | Multiple choice with **age-matched questions**: Kids, Teens and Adults each get their own question in the same round. | 1+ |
| 📦 | **Mystery Box** | Weird-but-true facts with a blank. Everyone writes a convincing fake, then votes for the truth. | 2+ |
| 🎨 | **Doodle Duel** | Everyone draws the same silly prompt on their phone, then votes for the best drawing. | 2+ |
| ✏️ | **Sketch & Guess** | One player draws, streamed live to the TV. Everyone else races to type the word. | 2+ |
| 👉 | **Most Likely To** | Vote for the player who fits the prompt. Match the majority to score. | 2+ |
| 🔢 | **Guesstimate** | Guess a number. Closest wins, and an exact guess earns a bonus. | 1+ |
| 📖 | **Bible Trivia** | Age-matched Bible questions (Kids / Teens / Adults). | 1+ |
| 📜 | **Finish the Verse** | Pick the right ending to a KJV verse. | 1+ |
| 🗣️ | **Who Said It?** | Famous Bible quotes: pick the speaker. | 1+ |
| 🐑 | **Bible Bluff** | Real (and odd) Bible details with a blank. Write a fake, find the truth. | 2+ |
| 🕊️ | **Bible Sketch** | Sketch & Guess with Bible words. | 2+ |
| ⏳ | **Bible Timeline** | Tap four Bible events into the order they happened. | 1+ |

Scripture is quoted from the King James Version, which is public domain.

## Run it locally

```bash
npm install
npm run dev          # builds the TV + phone apps, then wrangler dev on port 8787
```

- **TV / laptop:** open `http://<computer-ip>:8787/host` (wrangler prints the IP). Use the IP, not `localhost`: the QR code and join link use the address the TV page was opened with, and phones can't reach `localhost`.
- **Phones (same Wi-Fi):** scan the QR code, or open `http://<computer-ip>:8787/play`.
- **Tilt steering** needs https: `cloudflared tunnel --url http://localhost:8787`.
- `npm run dev` serves the unreviewed sample content (`CONTENT_DRAFTS=1`). A deployed worker serves owner-approved content only.

**Who controls the game:** the TV does (click a game card; Skip / End game in the footer). The first player to join is the **party leader 👑** and can also pick games, skip and end from their phone.

**Demo mode for filming:** open `/host?autopilot=1`. Karts with nobody pressing gas drive themselves.

## Tests

```bash
npm test                 # typecheck, engine unit tests, build, then bots / edge cases / sleep test on wrangler dev
npm run test:browser     # Playwright: TV + 3 phones through the real UI (start npm run dev first); screenshots in test/shots
```

## How it's built

See HANDOFF.md section 2 for the architecture.

```
packages/engine      Pure game engines: reduce(state, event) -> state + effects. No I/O.
packages/content     Content items with review status; only approved items are served in production
packages/ui          Shared client code: network layer (partysocket), styles, drawing pad, sounds
apps/host            TV app (Vite)
apps/controller      Phone app (Vite)
apps/site            Marketing site + admin (Phase 9; empty)
workers/party        Cloudflare Worker + one Durable Object per room code
```

- Every game runs on the room's Durable Object except the kart race, whose physics run on the TV; the room relays each phone's buttons.
- Room state is saved to Durable Object storage on every change and timers are Durable Object alarms, so a room can sleep mid-game and resume.
- Players who refresh or lock their phone rejoin automatically with the same score.
