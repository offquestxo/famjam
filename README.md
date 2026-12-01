# FamJam: party games for the whole family

The TV (or laptop) shows the game. Everyone plays from their phone or iPad, with nothing to install. Players join with a 4-letter room code or by scanning a QR code, like Kahoot.

## The 13 games

| | Game | How it plays | Players |
|---|---|---|---|
| 🏎️ | **PartyKart** | 3D kart race on the TV; each phone is a landscape gamepad (steer, gas, brake, item). Meadow and Beach tracks, 3 laps, themed items, CPU karts fill the grid to 4. | 1–8 per race |
| 🧠 | **Family Trivia** | Age-matched questions (Kids, Teens and Adults each get their own in the same round). 3 rounds of 3 with a category vote before each, streak bonus, -100 for wrong answers in round 3, one 50/50, Double and Steal each, a wager on question 10, and **Know Your Family** ("Who said this?" from lobby answers). Picture and sound questions. | 1+ |
| 📦 | **Mystery Box** | Weird-but-true facts with a blank. Everyone writes a convincing fake (or taps **Lie for me**), then votes for the truth. 6 rounds, final ×3, likes (+100), family rounds 3 and 6 from lobby answers, one-by-one reveal. | 2+ |
| 🎨 | **Doodle Duel** | Everyone draws the same silly prompt on their phone, then votes for the best drawing. | 2+ |
| ✏️ | **Sketch & Guess** | One player draws, streamed live to the TV. Everyone else races to type the word. | 2+ |
| 👉 | **Most Likely To** | Vote for the player who fits the prompt. Match the majority to score. | 2+ |
| 🔢 | **Guesstimate** | Guess a number. Closest wins, and an exact guess earns a bonus. | 1+ |
| 📖 | **Bible Trivia** | Same rules as Family Trivia, with Bible questions, plus a memory verse bonus when verses are approved. | 1+ |
| 📜 | **Finish the Verse** | Pick the right ending to a KJV verse. | 1+ |
| 🗣️ | **Who Said It?** | Famous Bible quotes: pick the speaker. | 1+ |
| 🐑 | **Bible Bluff** | Real (and odd) Bible details with a blank. Same rules as Mystery Box; the reveal shows the verse, reference and a short recap. | 2+ |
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

**Settings (⚙️ on the TV lobby):** teams (off, Kids vs Adults, random, players choose), Doodle Duel draw time, units, Bible translation (KJV/WEB), divine name, content packs per game, and family content (facts, inside jokes, drawing words, prompts). The TV remembers these, and which questions it has already shown, in its browser storage and hands them to each new room.

**In the lobby, phones** answer secret questions (used by later games' family rounds), pick a team when teams are "players choose", add family content, and send emoji reactions that float up on the TV.

**PartyKart:** up to 8 racers; CPU karts fill the grid to 4. Players who join mid-race watch, then race next time. On the TV, **Follow pack / Whole track** (bottom left, or press **C**) switches the camera; the choice is remembered. Phones: hold sideways (with rotation lock on, the pad is drawn sideways for you: turn the phone so its top points left). Left thumb steers (slide between ◀ and ▶), right thumb gas (slide down to brake), tap the middle slot to use your item. **Auto-gas** and **Tilt** (https only) are per phone. If a phone ever ends up zoomed in, it snaps back by itself; if it can't, a **Fix zoom** button appears: tap it, then pinch out.

**Demo mode for filming:** open `/host?autopilot=1`. Karts whose player isn't touching anything drive themselves.

## Tests

```bash
npm test                 # typecheck, engine unit tests, build, then bots / edge cases / sleep test on wrangler dev
npm run test:browser       # Playwright: TV + 3 phones through every game; needs a fast-timer server, see the top of test/browser_test.py; screenshots in test/shots
npm run test:kart-browser  # Playwright: PartyKart with touch phones: two-thumb gamepad, input reaches the TV race (landscape and rotation-locked portrait), pinch/double-tap zoom guard (one phone imitates iOS zoom), Fix zoom, relay, full race
npm run test:draw          # Playwright: drawing pads start blank in every new game
npm run test:trivia        # Playwright: TV + 3 phones play a whole Family Trivia game (votes, power-ups, Know Your Family, wager)
npm run test:decoy         # Playwright: TV + 3 phones play a whole Mystery Box game (Lie for me, typed truth, likes, family round, host hide, reveal, Hoot)
```

## Art

Every picture in the apps is a named slot. Until its art exists, a slot shows a labelled placeholder with its key and size. To add art, save a file named by its key into `art/` (for example `art/owl/owl.wave.png`) and rebuild; no code changes. Sound works the same way: `snd.question.<id>` for sound questions (content ids with slashes use dots in the key).

**Hoot's voice.** Every line the owl says is a file-named slot: drop `art/voice/owl_lobby_001.wav` (or any name from `art/VOICE_LINES.csv`, the full script with text) and rebuild. Questions are `owl_q_<content id with / as _>.wav`. Until a file exists, a **stand-in** text-to-speech voice (the browser's own voices) reads the line; it's marked `STAND-IN VOICE` in `packages/ui/src/voice/hoot.ts`. `npm run art:manifest` writes `art/MANIFEST.csv` (key, size, format, where used, prompt column) and lists which slots are still empty. See `art/README.md`.

## How it's built

See HANDOFF.md section 2 for the architecture.

```
packages/engine      Pure game engines: reduce(state, event) -> state + effects. No I/O.
packages/kart        PartyKart race: tracks, physics, items, CPU drivers. Pure TS, runs on the TV, tested headless
packages/content     Content items with review status; only approved items are served in production
packages/ui          Shared client code: network layer, themes (family light, family stage, Bible), art slots + manifest, React parts (Art, Avatar, Owl, Reactions), legacy helpers
art/                 Owner's art drop folder (files named by slot key)
apps/host            TV app (Vite + React shell; legacy game screens in host.js until each game's phase)
apps/controller      Phone app (Vite + React shell; legacy game screens in play.js until each game's phase)
apps/site            Marketing site + admin (Phase 9; empty)
workers/party        Cloudflare Worker + one Durable Object per room code
```

- Every game runs on the room's Durable Object except the kart race, whose physics run on the TV (`packages/kart`, drawn with Three.js). The room relays each phone's buttons to the TV, and the TV's per-phone state (place, lap, held item, hits, mini-map) back to each phone about 10 times a second over `hostfast`, which is never saved or broadcast.
- Room state is saved to Durable Object storage on every change and timers are Durable Object alarms, so a room can sleep mid-game and resume.
- Players who refresh or lock their phone rejoin automatically with the same score.
