# FamJam: party games for the whole family

The TV (or laptop) shows the game. Everyone plays from their phone or iPad, with nothing to install. Players join with a 4-letter room code or by scanning a QR code, like Kahoot.

## The 13 games

| | Game | How it plays | Players |
|---|---|---|---|
| 🏎️ | **PartyKart** | 3D kart race on the TV; each phone is a landscape gamepad (steer, gas, brake, item). Six themed tracks (Meadow, Beach, Snow, Candy, Desert, Space) with shortcuts, ice and sand patches, gumdrops and ramps; three modes (Race, Balloon Pop, Coin rush); kart bodies picked in a garage on each phone; themed items (the homing item is always a silly bonk); CPU karts fill the grid to 4, and a race announcer. | 1–8 per race |
| 🧠 | **Family Trivia** | Age-matched questions (Kids, Teens and Adults each get their own in the same round). 3 rounds of 3 with a category vote before each, streak bonus, -100 for wrong answers in round 3, one 50/50, Double and Swap each (Swap trades your score on that question with the leader's), a **Confidence Round** on question 10, and **Know Your Family** ("Who said this?" from lobby answers). Picture and sound questions. | 1+ |
| 📦 | **Mystery Box** | Weird-but-true facts with a blank. Everyone writes a believable decoy (or taps **Decoy for me**), then votes for the real answer. 6 rounds, final ×3, likes (+100), family rounds 3 and 6 from lobby answers, one-by-one reveal. | 2+ |
| 🎨 | **Doodle Duel** | Everyone draws the same silly prompt on their phone, adds a caption, then votes Funniest, Best Art and Most Creative. Round 2 has a twist, round 3 a player writes the prompt. | 2+ |
| ✏️ | **Sketch & Guess** | The drawer picks 1 of 3 words (easy, medium, hard pay more) and draws it live on the TV and the guessers' phones. Everyone else races to type it; small typos count. Team mode: only the drawer's team guesses. | 2+ |
| 👉 | **Most Likely To** | Vote for anyone (even yourself) and guess how many votes you'll get. Match the room to score; ties go to a runoff; the picked player defends themselves. Bonus round: who wrote this prompt? Yearbook at the end. | 2+ |
| 🔢 | **Guesstimate** | 8 number guesses on a slider or keypad: the closer, the more points. A range round, a don't-go-over round, a question about the room and a Confidence Round. | 1+ |
| 📖 | **Bible Trivia** | Same rules as Family Trivia, with Bible questions, plus a memory verse bonus when verses are approved. | 1+ |
| 📜 | **Finish the Verse** | Finish famous verses: endings, word tiles, a speed round and a book bonus (Family Edition, ASV, WEB or KJV). | 1+ |
| 🗣️ | **Who Said It?** | Famous Bible quotes: who said it, to whom, the odd one out and a clue round (Family Edition, ASV, WEB or KJV). | 1+ |
| 🔍 | **Spot the Real One** | Real (and odd) Bible details with a blank. Same rules as Mystery Box; decoys are labeled as decoys on reveal, and every round ends on the real verse, its reference and a 2-line recap. | 2+ |
| 🕊️ | **Bible Sketch** | Sketch & Guess with Bible words on parchment: the book is the hint, the verse shows on the reveal, Kids pick from 4 options. | 2+ |
| ⏳ | **Bible Timeline** | Drag Bible events into the order they happened, up to the Grand Timeline. Sure of it? Lock it in! | 1+ |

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

**Settings (⚙️ on the TV lobby):** teams (off, Kids vs Adults, random, players choose), Doodle Duel draw time, units, Bible translation (KJV/WEB), divine name (Jehovah or Yahweh, default Jehovah; published verse text is never changed), content packs per game, and family content (facts, inside jokes, drawing words, prompts). The TV remembers these, and which questions it has already shown, in its browser storage and hands them to each new room.

**In the lobby, phones** answer secret questions (used by later games' family rounds), pick a team when teams are "players choose", add family content, and send emoji reactions that float up on the TV.

**PartyKart:** up to 8 racers; CPU karts fill the grid to 4. Players who join mid-race watch, then race next time. On the TV, **Split cam / Overview** (bottom left, or press **C**) switches the camera; the choice is remembered. In host **Settings**, **PartyKart mode** picks Race, Balloon Pop (3 balloons, last kart standing) or Coin rush (2 minutes), and **PartyKart track** picks a track or Random. Before each race phones pick a kart in the garage (20 s, or when everyone taps Ready); Drifter opens after 3 races and Rocket after a win, kept on that phone. The TV keeps the best lap per track. Phones: hold sideways (with rotation lock on, the pad is drawn sideways for you: turn the phone so its top points left). Left thumb steers (slide between ◀ and ▶), right thumb gas (slide down to brake), tap the middle slot to use your item. **Auto-gas** and **Tilt** (https only) are per phone. If a phone ever ends up zoomed in, it snaps back by itself; if it can't, a **Fix zoom** button appears: tap it, then pinch out.

**Demo mode for filming:** open `/host?autopilot=1`. Karts whose player isn't touching anything drive themselves.

## Tests

```bash
npm test                 # typecheck, engine unit tests, build, then bots / edge cases / sleep test on wrangler dev
npm run test:browser       # Playwright: TV + 3 phones through every game; needs a fast-timer server, see the top of test/browser_test.py; screenshots in test/shots
npm run test:kart-browser  # Playwright: PartyKart with touch phones: two-thumb gamepad, input reaches the TV race (landscape and rotation-locked portrait), pinch/double-tap zoom guard (one phone imitates iOS zoom), Fix zoom, relay, full race
npm run test:kart-modes    # Playwright: every track, Balloon Pop and Coin rush with phones in the garage; screenshots in test/shots
npm run test:draw          # Playwright: drawing kit (undo, eraser, shapes, stickers, color picker); pads start blank in every new game
npm run test:sketch        # Playwright: Sketch & Guess and Bible Sketch (pick a word, live drawing on TV and phones, So close!, typos, TV hide, parchment, Kids options)
npm run test:doodle        # Playwright: a whole Doodle Duel (captions, three-category voting, twist, player-written prompt, flag and TV hide, awards)
npm run test:trivia        # Playwright: TV + 3 phones play a whole Family Trivia game (votes, power-ups, Know Your Family, Confidence Round, Kids-only read-aloud)
npm run test:decoy         # Playwright: TV + 3 phones play a whole Mystery Box game (Decoy for me, typed truth, likes, family round, host hide, reveal, Ette)
npm run content:filter     # writes content/FILTER_REPORT.md: sample content, stickers, frames and Doodle twists flagged for review, with suggested rewrites (changes nothing)
npm run content:tags       # writes content/BIBLE_SKETCH_TAGS.md: the DRAFT difficulty and book tags on Bible Sketch words, for owner review
```

## Art

Every picture in the apps is a named slot. Until its art exists, a slot shows a labelled placeholder with its key and size. To add art, save a file named by its key into `art/` (for example `art/owl/owl.wave.png`) and rebuild; no code changes. Sound works the same way: `snd.question.<id>` for sound questions (content ids with slashes use dots in the key).

**Ette's voice.** Every line Ette says has an ID: ETTE-### in the lobby and family games, ETTEB-### in Bible games (his Bible outfit). Drop the take as `art/voice/ette_001.wav` (ETTE-001) or `art/voice/ette_b001.wav` (ETTEB-001) and rebuild; `art/VOICE_LINES.csv` is the full script with text, plus the old `owl_*` file each line replaces. Questions are `ette_q_<content id with / as _>.wav`: trivia is read aloud only when a Kids player is in the room, and then only the Kids question (Teens and Adults questions stay on screen, and only Kids questions are in the actor's script). The PartyKart announcer (same actor, separate files) is `announcer_kart_001.wav` and up. Until a file exists, a **stand-in** text-to-speech voice (the browser's own voices) reads the line; it's marked `STAND-IN VOICE` in `packages/ui/src/voice/ette.ts`. `npm run art:manifest` writes `art/MANIFEST.csv` (key, size, format, where used, prompt column) and lists which slots are still empty. See `art/README.md`.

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
