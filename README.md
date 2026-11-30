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

## Run it locally (new stack: Cloudflare Durable Objects)

```bash
npm install
npm run dev          # builds the TV + phone apps, then wrangler dev on http://localhost:8787
```

- **TV / laptop:** `http://localhost:8787/host`. **Phones (same Wi-Fi):** `http://<computer-ip>:8787/play` (wrangler prints the IP).
- `npm run dev` serves the unreviewed sample content (`CONTENT_DRAFTS=1`). A deployed worker serves owner-approved content only.
- Tests: `npm run test:all` (typecheck, engine unit tests, build, then bots/edge/sleep tests against wrangler dev).
- Browser test against the new stack: start `npm run dev`, then `npm run test:browser:do`.

Layout: `packages/engine` (pure game engines), `packages/content` (content + review status), `packages/ui` (shared client code, network layer), `apps/host` + `apps/controller` (Vite apps), `workers/party` (Durable Object room server). See HANDOFF.md section 2.

## Run the old prototype (Express + Socket.io, kept until the port is signed off)

```bash
npm install
npm start            # http://localhost:3000
```

- **TV / laptop:** open `http://localhost:3000/host`. Press ⛶ for full screen, or AirPlay/cast the tab to your TV.
- **Phones:** they must reach the same server. On home Wi-Fi, use your computer's local IP (e.g. `http://192.168.1.20:3000/play`). Once deployed, the QR code on the TV just works.

**Who controls the game:** the host screen does (click a game card; Skip / End game in the footer). The first player to join is the **party leader 👑** and can also pick games, skip and end from their phone. That's handy when the TV is just a mirrored screen.

**Demo mode for filming:** open `/host?autopilot=1`. Karts with nobody pressing gas will drive themselves, which is great for marketing clips.

## Deploy (WebSockets required)

Any Node host that supports WebSockets works. One instance is enough; rooms live in memory.

- **Render:** push to GitHub, then New → Blueprint (uses `render.yaml`). The free tier sleeps when idle, so use Starter for real parties.
- **Railway / Fly.io / any VPS:** `docker build -t famjam . && docker run -p 3000:3000 famjam`

Don't deploy to Vercel/Netlify serverless functions; they don't hold WebSocket connections.

## How it's built

```
server/
  index.js            Express + Socket.io: rooms, joining/rejoining, the shared game engine
  games/registry.js   The game list. Each game = an engine + a content pack
  games/quiz.js       Multiple choice (tiered by age or shared)   → 4 games
  games/bluff.js      Write a fake / vote for the truth            → 2 games
  games/sketch.js     Live draw & guess                            → 2 games
  games/doodle.js, timeline.js, mostlikely.js, guesstimate.js
  games/kart.js       Relays gamepad input to the TV and scores the finish
  content/family.js   All family questions, prompts, words
  content/bible.js    All Bible content (KJV)
public/
  host.html + js/host.js   TV screen
  play.html + js/play.js   Phone/iPad controller (incl. multi-touch gamepad)
  js/kart.js               PartyKart physics + rendering (runs on the TV)
  js/common.js             Timers, drawing pad, sound effects
```

- The server is the referee for every game except the kart race, whose physics run on the TV for smoothness. The server just forwards each phone's buttons.
- **Adding content** is just editing `content/*.js`. **Adding a game** that reuses an engine is one line in `registry.js`, e.g. a "Christmas Trivia" pack using `makeQuiz`.
- Players who refresh or lock their phone rejoin automatically with the same score.

## Tests

```bash
npm test                 # bots play all 13 games against the server (fast timers)
npm run test:browser     # Playwright: TV + 3 phones play through the real UI, screenshots in test/shots
```

## Next steps to sell it

1. **Payments:** gate `host:create` behind a purchase code (Stripe Payment Links → webhook issues a code → the host enters it once; store it in localStorage).
2. **Custom domain** (e.g. `famjam.games`), so the TV shows a short join URL.
3. **More packs:** Christmas, Easter, Movies, '90s. Content only, no code changes.
4. **Your Unity PartyKart:** expose a WebGL build at `/kart3d` and reuse the same `kartIn` input relay.
