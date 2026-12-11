# FamJam: Claude Code Handoff

FamJam is a browser party game for families: the TV shows the game, every phone or iPad is a controller (join with a 4-letter code or QR), nothing to install. 13 games: 7 family, 6 Bible. This file is the complete brief: product decisions, target architecture, specs for every game, visual direction, content rules and build order. Every decision here was made by the owner; when something is unclear, ask rather than guess.

Reference material in this repo:
- `docs/mockups/partykart-3d.html`: approved PartyKart 3D look (Three.js r128, autopilot karts, camera toggle, themed tracks). Open it in a browser.
- The current prototype (see "Current state").

---

## 1. Current state of this repo

A working prototype, not the product. Keep it runnable while porting.

- `server/index.js`: Express + Socket.io. Rooms, join/rejoin (player id kept in localStorage), party leader (first player can start/skip/end from phone), host token so a refreshed TV reclaims its room, room cleanup.
- `server/games/*.js`: one engine per mechanic: `quiz.js` (tiered or shared multiple choice), `bluff.js`, `doodle.js`, `sketch.js`, `timeline.js`, `mostlikely.js`, `guesstimate.js`, `kart.js` (relay only). `registry.js` maps 13 games onto those engines + content.
- `server/content/family.js`, `bible.js`: sample content (KJV). Sample only; real libraries come from the review pipeline (section 8).
- `public/`: `host.html/js` (TV), `play.html/js` (phone, incl. multi-touch gamepad), `js/kart.js` (2D top-down racer that runs on the TV), `js/common.js` (timers, drawing pad, sfx).
- Protocol: server pushes a personalized `view` to the host and to each player after every change (`view.type` + `phase` drive rendering). Player sends `act` (game actions), `fast` (high-frequency: kart input, sketch strokes, no broadcast), host sends `hostact` (kart results). `control` = start/next/end/lobby/kick.
- Tests: `npm test` (bots play all 13 games, fast timers via `SPEED=0.03`), `npm run test:browser` (Playwright: TV + 3 phones through the real UI; screenshots in `test/shots`), `test/edge.js` (rejoin, duplicate names, truth rejection).

### Free testing right now
- Same Wi-Fi: `npm start`, TV opens `http://<computer-ip>:3000/host`, phones `/play`.
- Anywhere: `cloudflared tunnel --url http://localhost:3000` gives a temporary https URL (needed for tilt steering: motion sensors require https).
- After the port: Cloudflare Workers Free plan (Durable Objects included with daily limits) for testing; Workers Paid before launch.

---

## 2. Target architecture (approved)

| Layer | Choice |
| --- | --- |
| Rooms / real-time | Cloudflare Workers + Durable Objects, one DO per room code, via `partyserver`; clients use `partysocket` (auto-reconnect, buffering) |
| Apps | TypeScript, Vite. Two front-ends from one codebase: **host** (TV) and **controller** (phone). React for UI. Three.js for PartyKart and 3D flourishes |
| Website | Astro static site on Cloudflare: landing, trailers, game list, pricing, parent/church FAQ, blog. Short join domain shown on TV (e.g. `xxx.tv/ABCD`) |
| Data | D1: host accounts, purchases, content packs + review status, family custom content, device "seen" lists (or keep seen lists client-side). R2: art, audio, voice-over files |
| Host voice | Pre-recorded voice-over files in R2. Until real takes exist: stand-in text-to-speech for Ette's slots (see Host voice below) |
| Payments | Stripe Checkout → host pass entitlement on the host account. Players never pay or sign in |
| TV delivery | Laptop/HDMI and smart-TV browser now; phone screen mirroring; later a Google Cast custom web receiver (true phone-first) and an Apple TV wrapper |

Suggested monorepo:
```
apps/host        TV app
apps/controller  phone app
apps/site        Astro marketing site + host account area + Bible admin
workers/party    Durable Object room server (partyserver)
packages/engine  game engines (pure TS, no I/O), shared by worker and tests
packages/content content schemas + loaders
packages/ui      shared components, theme tokens (family + bible themes)
```

### Porting notes (important)
- Game engines must be **pure and serializable**: state in, action in, state + effects out. The DO owns I/O. This keeps them testable with the existing bot approach.
- **Hibernation resets in-memory state.** Persist room state to DO storage on each change (or per-connection data via `serializeAttachment`), and use **DO alarms** instead of `setTimeout` for phase timers. Never assume memory survives an idle room.
- Keep the `view` model: server computes `hostView()` and `playerView(id)`; clients are dumb renderers. Private info (held kart item, sketch word, your hints) only ever goes in that player's view.
- High-frequency channels (kart input, sketch strokes) bypass full view broadcasts, as today.
- PartyKart physics run on the TV (host-authoritative); the DO relays inputs. Later optimization: WebRTC data channel phone→TV on the same Wi-Fi, DO as signaling + fallback.
- Room limits: 16 players per room (8 per kart race). Church mode (50) is a later phase.

### Privacy constraints (COPPA-safe by design)
- No player accounts. First name + avatar only, deleted when the room closes.
- No third-party tracking or ad SDKs on controller screens.
- Camera/mic features (later) process on the device; nothing stored or uploaded.
- AI-generated content (later) is filtered before display and never used for Bible facts.
- Owner will get legal review before paid accounts launch.

---

## 3. Shared systems (build these first)

| System | Spec |
| --- | --- |
| Age groups | Player picks Kid / Teen / Adult at join. Drives matched questions, words, slider ranges, picture answers, event counts |
| Host character | **Ette** (renamed from Hoot in Phase 6b; owner provides art + animation). Reads prompts aloud (voice files). Bible games: same Ette in a Bible-themed outfit. Character voices for human Bible speakers only; narrator voice for God and Jesus. Host voice is off in Most Likely To |
| Avatars | Custom illustrated characters (owner provides), not emoji. Same characters double as PartyKart drivers |
| Lobby questions | Players answer secret prompts while waiting ("Your worst food?"). Feeds Mystery Box / Spot the Real One family rounds, Most Likely To "Who wrote this?", Trivia "Know Your Family" |
| Custom content | Host/players add family facts, inside jokes, word lists, prompts |
| Categories & packs | Players vote category each round (quiz games). Host picks packs, incl. book-by-book Bible packs |
| Power-ups | 50/50, Double points, Swap (Trivia, Bible Trivia, Who Said It?) |
| Confidence Round | Final question: choose how many points to put on it (Trivia, Bible Trivia, Finish the Verse, Who Said It?, Guesstimate). No betting language anywhere ("bet", "wager", "gamble": the wording test enforces it) |
| Teams | Optional, host toggle (e.g. Kids vs Adults) |
| Awards | End-of-game funny titles computed from tracked stats (per game, listed below) |
| Reactions | Likes (bonus points) + floating emojis on TV |
| Drawing kit | Undo, eraser, full color picker, shapes, kid stickers (Bible sticker set in Bible games), live stroke streaming, time-lapse replay, vote-to-flag + host instant hide |
| No-repeat memory | Remember seen items per device until a pack is exhausted |
| Host settings | Rounds/timers where adjustable, Bible version (Family Edition, ASV, WEB or KJV; default Family Edition), divine name (Jehovah or Yahweh; default Jehovah), units, packs, teams |

---

### Host voice (owner decision, Phase 5; renamed Hoot → Ette in Phase 6b)
- The host is **Ette** (was Hoot). Until real actor takes exist, a stand-in text-to-speech voice reads Ette's lines (the browser's built-in voices; nothing recorded, licensed or shipped).
- Every line has an ID: ETTE-### (lobby and family games) and ETTEB-### (Bible games, Bible-outfit Ette). Files are `ette_001.wav` for ETTE-001 and `ette_b001.wav` for ETTEB-001; questions are `ette_q_<content id with / as _>.wav`. A real take drops in by matching file name in `art/voice/`, with no code change. `art/VOICE_LINES.csv` is the script, with the old `owl_*` file each line replaces. IDs are never renumbered or reused.
- Stand-in audio is marked `STAND-IN VOICE` in `packages/ui/src/voice/ette.ts` so it's easy to find and replace.
- Don't record or license any real voice.
- One actor will voice both Ette and the announcer. Announcer lines are separate files, `announcer_kart_001.wav` etc.
- Question read-aloud happens only when at least one Kids player is in the room: Ette reads the **Kids** question in the actor's voice (`ette_q_*` slots exist for Kids-tier questions only). Teens/Adults questions stay on screen only, with no text-to-speech, and are not in the actor's script.

### Wording and content rules (owner decision, after Phase 5)
- **No lying language anywhere.** Made-up answers are **decoys**. "Lie", "bluff", "fool/fooled" never appear in UI, voice lines, awards or any text players see.
- **Never show "JW"** anywhere in the product.
- **Divine name**: host toggle Jehovah or Yahweh (default Jehovah); "GOD" is removed as an option. The toggle fills marked placeholders only in our own content and our edited default Bible text. ASV, KJV and WEB verse text stays exactly as published.
- **Content-filter pass** over all sample content (word lists, prompts, facts, voice lines): a report lists every flagged item with a suggested rewrite. Flag only, delete nothing; the owner approves each fix.
- **Drawing content (owner, Phase 6):** stickers, word lists, Doodle prompts and twists have no magic, spirits, monsters, horror, violence, birthdays, holidays or celebrations. No halos, crosses, stained glass or harp/cherub angels in any sticker or frame. God, Jehovah, Yahweh or any divine name is never a drawing word (a content test enforces it); Jesus is allowed. The content-filter report covers all of these.

---

## 4. Visual direction (approved)

The owner creates all final art and animation. Build with **named placeholder slots** and an **asset manifest** (key, size, format, where used) so art drops in without code changes. Two themes in `packages/ui`.

**Family side: Stylized 3D + Mix**
- Characters, mascot and hero objects: stylized 3D (soft studio light, rounded toy-like shapes, glossy clay/plastic, rich color; premium, not childish).
- UI: two layouts approved: (A) deep purple/blue backdrop with glossy 3D-feel cards and chunky shadowed answer buttons; (C) clean light UI (white cards, soft lavender ground) with 3D characters on it. Use C for menus/lobby/phones and A for in-game TV moments, or expose both as themes.
- Answer colors: red ▲, blue ◆, yellow ●, teal ■. Font: Fredoka (or similar rounded sans).
- PartyKart: Three.js, look as in `docs/mockups/partykart-3d.html`.

**Bible side: Painterly storybook + stylized 3D blend**
- Warm parchment and gold palette; hand-painted storybook warmth (gouache/watercolor textures, golden light) combined with soft clay-3D forms.
- Serif for scripture (Lora italic for quotes), rounded sans for UI.
- Portrait cards for speakers; God and Jesus shown symbolically (light, crown, lamb), never as a face in Who Said It? portraits.
- Scroll unroll for verses; parchment canvas in Bible Sketch.
- Style is one main art set; room/game themes may vary frame, parchment, color and type only (keeps art volume manageable).

Rejected: bold flat 2D (family), classical oil and stained glass (Bible).

---

### Brand update (owner, after Phase 6; built as Phase 6b)

Built in Phase 6b from the decisions below. The owner's full BRAND UPDATE block never arrived (the message had a placeholder); anything in it still to do lands when it does.

- **Art style:** everything moves to flat cartoon with a thick black outline (#111111), to match Ette. This covers UI art, avatars, stickers, frames and the lobby, and replaces the "stylized 3D / glossy" notes above and in the art manifest briefs. PartyKart's in-game 3D scenes stay 3D for now; the owner decides their look later.
- **Bow tie:** Ette's home color is coral-red #F4533F (replaces the lobby gold). In a game, the per-game color applies: Trivia blue, Mystery Box purple, Doodle pink, Sketch teal, Most Likely orange, Guesstimate green, PartyKart red. Games not on that list take the color of the family game with the same mechanic (Bible Trivia, Finish the Verse and Who Said It? are Trivia blue, Bible Sketch is Sketch teal, Spot the Real One is Mystery Box purple); Bible Timeline is spark yellow #F5BF12 (owner, Phase 7e); Swap (the power-up) is magenta #D63A8C (owner, after Phase 7). Art is drawn with a coral tie and the code recolors it per game.
- **Rename Hoot → Ette everywhere:** code, copy, voice line IDs and audio slots. Line IDs are ETTE-### (family games and lobby) and ETTEB-### (Bible games, Bible-outfit Ette); audio files are ette_*.wav. Today's stand-in lines are renumbered, with an old-to-new table in the voice script. Announcer files are announcer_kart_###.wav.
- **Ette is male (he/him)** (owner, Phase 7b): in comments, copy, art briefs and line notes. The stand-in voice prefers a male system voice.
- **Second host:** leave a clean hook for a second host and voice pack (Etty). Build nothing for her yet.
- **Avatars (done in Phase 6 prep):** 16 animal friends, flat cartoon, one signature color each; files art/avatars/avatar.01.png to avatar.16.png. In order: Bramble 🐻 #E5484D, Pip 🐧 #2563EB, Maple 🦊 #FF8A3D, Clover 🐰 #2FA84F, Biscuit 🐶 #FFC53D, Juno 🦒 #14B8A6, Hazel 🐨 #9B5DE5, Rivet 🦝 #64748B, Sunny 🦁 #9BD93F, Poppy 🐘 #FFB38A, Wally 🐢 #4F46E5, Tempo 🐱 #C2255C, Bao 🐼 #6EE7B7, Marina 🦦 #38BDF8, Hazelnut 🦔 #8B5E3C, Flora 🦩 #F06EAA (packages/engine/src/constants.ts). The avatar's color is the player's color everywhere (picker ring, TV lobby, leaderboards, kart body and name tag). The picker shows each avatar's name as a label; players still type their own first name. Avatars aren't one per player: two players can pick the same animal and share its color (owner, Phase 6). Profiles are in the owner's FamJam Avatars doc.
- **Landing page:** no tracking pixels and no analytics that track people.

- **Phase 9 decisions (owner): V1 polish, built so far.**
  - **Name:** the app is **Good Company & Ette** in everything players see (was FamJam, the working name); the short form **Good Company** only where space is tight (the in-game footer). Code and package names stay famjam. Brand notes: docs/GCE brand-guide.md. Logo: `assets/logo_badge.png` in a pill at the lobby's top left; the horizontal lockup `assets/logo_lockup_h.png` (still to come) goes on the landing page and phone join screen.
  - **Game tiles:** the owner's tile_<game>.png files live in `assets/tiles/` under their own names (slot mapping in SLOT_FILES, packages/ui/src/art/manifest.ts); untouched originals in `assets/_originals/`. `npm run art:strip-checker` removes a baked-in checkerboard (edge flood fill, outline as the wall) and snaps near-solid/near-clear alpha; it lists possible checkerboard pockets inside an outline to check by eye and never removes them. `npm run test:art` (part of `npm test`) fails if a tile's corners aren't transparent. Bible Trivia uses tile_whowrote.png, which is still the old Who Said It? picture.
  - **Sunny Studio lobby:** Family and Bible modes from `<body data-mode>` (the tabs set it); tokens in packages/ui/src/theme.css for the phone to reuse later. Flat cartoon: 3px #111111 outlines, 18-22 px radius, 6px 6px 0 #111111 shadows, no gradients on cards; tile art on a solid picture well. Family: cream page with three flat corner circles, white cards, coral accent. Bible: parchment with two-tone sunrise rays and two olive hills (light only: no figures, crosses, halos, stained glass or symbols), #FFF8E6 cards, gold accent #9A6A12 (owner: darkened from #C98A1E for contrast; white on it is 4.73:1). Background fades over 400 ms (off under reduced motion).
  - **Awards:** PartyKart's Sharpshooter is now Precision Expert. Family Trivia keeps Comeback Kid.

## 5. PartyKart

| Area | Spec |
| --- | --- |
| Engine | Three.js stylized 3D, physics on TV |
| Race | 3 laps (~90 s), up to 8 racers; CPU racers fill to 4 when few players; late joiners spectate then join next race |
| Camera | Split cam (owner, Phase 8a, replaces Follow pack / Whole track): a low chase camera per group of karts; when a kart falls 60 m behind the group ahead the TV splits side by side (leaders left, up to 3 views), groups under 40 m slide back together, so last place is always on screen. Host toggle to Overview: a straight-down map that always fits the whole track. Every phone shows a mini-map |
| Controller | Landscape: steer left, gas + brake right, item slot center (shows held item icon). Buttons + optional tilt steering (https). Multi-touch, slide between buttons |
| Items | Boost, banana, homing bonk (a silly bonk, never a weapon), shield, oil/ink (ink briefly blurs targets' phone). Phase 8a adds Honk, Bubble, Bumper, Spring, Triple boost and Rocket ride (see Phase 8a decisions below). Reskinned per map (snowball, coconut, etc.; Meadow "acorn bonk", Beach "crab pinch"). Held item visible only on owner's phone. Better items for players at the back |
| Tracks | 6 themed tracks (e.g. Meadow, Beach, Snow, Candy, Desert, Space) with jumps/ramps, moving obstacles, shortcuts, ice/mud patches |
| Modes | Race, Balloon Pop arena (pop balloons, last kart standing), Coin rush (most coins in 2 min) |
| Customize | Kart body, driver character, color, stats (speed / handling / acceleration) |
| Audio | Music per track, engine + item effects, announcer ("Final lap!"), sounds on phones |
| Phone feedback | Vibrate on hits/items, position + lap, red flash when hit, "incoming" warning |
| Scoring | Placement points + awards for top performers (most hits, most balloons popped, most coins) |
| Finish | Instant slow-mo replay of the finish, then podium with confetti |
| Replay | Unlockable karts/characters (per device), track records, end-of-party awards |
| Demo | `?autopilot=1` makes idle karts drive themselves (for filming) |

- **Phase 8a decisions (owner approved, built): kart feel.**
  - **Rails:** visible rails about 1 m past the curb (was an invisible wall 3 m past it). Karts slide along them keeping 90% of their speed, nose turned back to the road. Holding gas but under 3 m/s for 1.5 s gives a gentle push back onto the road.
  - **Bumping:** karts bounce off each other with a thud, a small screen shake on big hits and a phone buzz. The heavier kart wins (boosting, shoving, Rocket ride, shield, a little for speed). A plain bump never spins you out. Side-shove: a quick double tap on LEFT or RIGHT (within 280 ms) dashes sideways and hits harder; 2 s cooldown.
  - **Drift:** hold BRAKE while steering at speed. It keeps your speed and turns tighter; sparks go blue after 0.8 s and orange after 1.6 s; letting go gives a 0.5 s or 0.9 s mini-boost.
  - **Items:** Honk (shockwave: shoves karts within 10 m aside and clears traps), Bubble (floats on the road ahead; a kart that hits it floats for 1 s, no crash), Bumper (a pinball bumper on the road for 20 s that knocks karts aside), Spring (a big hop over traps and karts), Triple boost (three boosts), Rocket ride (3 s driving itself at 1.6× top speed, nothing stops it; only the back third of the field gets it). Bonks get a wobble and a boing. Shields pop traps you drive into and stay up; a bonk still uses them. Odds: leaders mostly get bananas, shields, Honk, Bubble and Bumper; the back gets Triple boost, bonks, ink, Spring and the Rocket ride.
  - **Phone:** item roulette spins through the track's items before landing; Triple boost shows ×3; the brake glows with drift sparks; a hint at the countdown explains shove and drift.
  - DRAFT for the owner: the item names per track (Meadow: Goose honk, Dandelion puff, Mushroom bumper; Beach: Conch honk, Sea bubble, Beach ball bumper; Spring, Triple boost / Triple wave, Rocket ride) and the tuning numbers above.

- **Phase 8b decisions (owner approved, built): tracks, modes, customization.**
  - **Tracks (6):** Meadow Loop (new shortcut), Coconut Cove (a crab walks across the road), Frosty Peaks (ice patches: half grip), Candy Lane (rolling gumdrops), Dusty Dunes (sand patches: slower), Star Loop (low gravity, two ramps and a shortcut with a ramp). Track names are DRAFT. CPUs take shortcuts and steer round patches and movers. The host picks the track in Settings, or **Random** (the default).
  - **Modes** are a host setting on the single PartyKart tile: **Race** (3 laps), **Balloon Pop** (renamed from Battle by the owner: no fighting words; round arena per theme with pillars and item boxes; 3 balloons each, an item hit pops one, out at 0; last kart standing wins, otherwise most balloons at 3 minutes) and **Coin rush** (2 minutes on the track; coins respawn; a hit drops 3; most coins wins). Every mode scores by final place with the Race place table (1000, 800, 650 ...). Announcer: announcer_kart_005 "Two balloons left!", 006 "Last kart standing!", 007 "Thirty seconds of coins left!".
  - **Garage:** before the start each phone picks a kart body (20 s, or until everyone is ready). 4 bodies with equal stat totals (speed / handling / acceleration): Buggy 3/3/3 and Zippy 2/3/4 open; Drifter 3/4/2 opens after 3 finished races; Rocket 4/2/3 after 1 win. Unlocks live on the phone (localStorage), no accounts. The avatar is the driver; the kart keeps the avatar colour. Art slots `kart.body.<name>` and `kart.body.<n>.card`, `kart.arena.<theme>`, `kart.item.<track>.<item>`.
  - **Records:** the TV keeps the best lap per track (laps 2+, on that TV) and shows a new record on the podium.
  - **Awards:** top performers only: Precision Expert (most hits; renamed from Sharpshooter by the owner), Balloon Buster (most pops), Coin Collector (most coins). Comeback Kart was dropped (owner, Phase 8 review).
  - **Item names:** trap, bonk and ink names for the new tracks are approved (Snow: Ice slick, Snowball bonk, Frost; Candy: Gum blob, Gumdrop bonk, Chocolate splat; Desert: Tumbleweed, Cactus bonk, Sand cloud; Space: Space goo, Meteor bonk, Nebula). DRAFT for the owner: the other item names per track (packages/kart/src/items.ts) and the tuning numbers (ice grip 0.5, sand 0.72, low gravity 1.7×).
  - **Not in Phase 8:** music per track, slow-motion replay, WebRTC.

## 6. Family games

### Family Trivia
- 10 questions, 30 s, question on TV **and** phones. Separate question per age group, equal points.
- Types: multiple choice, true/false, picture, sound (replay button on phone and TV).
- Categories voted each round from: Animals/Nature/Science, Movies/TV/Music, Geography/History, Food/Sports/Holidays; plus a Know Your Family round from host-entered facts.
- Scoring: correct + speed + streak bonus. Small wrong-answer penalty in the final round only. Power-ups; optional teams; Confidence Round finale.
- Presentation: Ette reads aloud; drumroll reveal with avatars jumping onto their pick; leaderboard beside every reveal; game-show music, countdown tension, crowd cheers, correct/wrong stings on phones.
- Content: 500+ per age group; no repeats per device.
- Awards: Fastest Fingers, Streak Master, Category Champ, Comeback Kid.
- Rules decided by the owner (Phase 4, also Bible Trivia):
  - Shape: 3 rounds of 3 questions, category vote before Q1, Q4 and Q7; Q10 is the Confidence Round.
  - Streak bonus: +100 for 2 in a row, +200 for 3, +300 for 4 or more (on top of up to 1000 for correct + speed).
  - Final-round penalty: -100 for a wrong answer in round 3 (Q7-9). No answer is not penalised.
  - Power-ups: every player gets 50/50, Double points and Swap, one use each, at most one per question. Swap (replaces Steal, owner's new rule): used before answering; your score on that question and the current leader's score on that question trade places. No points are taken.
  - Confidence Round (was Wager; same math, new words): put any amount up to your whole score on the final question; anyone under 500 can still put 500. Right: + that amount. Wrong: - that amount.
  - Know Your Family (Family Trivia): "Who said this?" questions from the lobby answers, with player names as options; whoever wrote it sits that one out. Offered as a 5th category when there are enough answers.
  - Host voice: superseded by the owner's voice decision below (stand-in text-to-speech).

### Mystery Box (decoys)
- 6 rounds; writing ends when all submit. Weird-but-true kid-safe facts + family rounds from lobby questions.
- "Decoy for me" button suggests a believable decoy.
- Typing the truth: player sits out the vote. Duplicate decoys merge, shared credit. Anonymous until reveal.
- Likes (bonus points) + floating emojis.
- Scoring: find the real answer 1000, 500 for each player who picks your decoy; final round ×3; no cost for picking a decoy. Reveal wording: "2 picked your decoy".
- Reveal one by one, truth last; Ette reads the prompt and every answer in a dramatic voice (always "answers", never "lies"); animated box shakes while writing, bursts open at the truth; one-line explanation. Phones: big tappable answer cards with heart.
- 300 facts. Awards: Best Decoy, Truth Detector, Crowd Favorite.
- Rules decided by the owner (Phase 5, also Spot the Real One):
  - Decoy for me: suggests one of the owner-written decoys stored on each prompt. Until a prompt has them, it borrows a real answer from another prompt of the same game.
  - Likes: each phone can heart one answer per round (not its own); +100 to its author per like. Crowd Favorite = most likes (both games).
  - Family rounds: rounds 3 and 6 are built from lobby answers ("Ben's worst food is ___") when there are enough; the author sits that round out. Otherwise a normal prompt.
  - Typing the truth (both games): +500, then write a decoy, skip the vote.
  - Host can hide a decoy before voting in both games (kid-safety guard).
  - Ette reads the prompt (voice slot). Players' decoys can't have a file-named slot (how they're read aloud is an open question in the Phase 5b plan).

### Doodle Duel
- Same prompt for all, 3 rounds. Draw time host setting: 60 s, 80 s, or until all submit.
- Drawing kit (undo, eraser, full colors, kid stickers); optional caption; drawings hidden until vote.
- Vote separately for Funniest, Best Art, Most Creative. 500 per vote + round-winner bonus; +100 for voting with the winner.
- Art-museum gold frames; fast time-lapse replay of each drawing; Ette reads captions; winner spotlight + confetti. Drawings are not saved.
- 200 built-in prompts + one player-written round. Twist rounds: opposite hand, finish the doodle (shared starting squiggle), draw a player.
- Awards: Picasso, Mad Genius, Speed Sketcher.
- **Phase 6 decisions (owner):** round-winner bonus +250 for the most total votes across the three categories. Rounds: 1 normal, 2 a random twist, 3 a player-written prompt. Picasso = most Best Art votes, Mad Genius = most Most Creative votes, Speed Sketcher = fastest submits. A majority flag or a host hide means no points for that drawing.

### Sketch & Guess
- Each player draws once (max 8), 80 s. Drawer picks 1 of 3 words (easy/medium/hard; harder pays more), matched to drawer's age; one free skip in first 10 s.
- Guessing: small typos accepted (edit distance), private "So close!" nudge; letter hints at 1/2 and 3/4 time; drawing live on phones too; all guesses on TV.
- Scoring: speed + first-guess bonus; drawer earns per correct guesser weighted by difficulty. Optional Team mode.
- Drawing kit + shapes + kid stickers; "No letters!" reminder; guessers vote to flag (majority voids drawer points).
- Emoji reactions; round ends with word + time-lapse.
- 600 words (200/200/200), family word list, packs: Animals, Movies & characters (generic, non-trademarked), Food.
- Awards: Mind Reader, Master Artist, Lightning.
- **Phase 6 decisions (owner):** difficulty pay easy ×1, medium ×1.5, hard ×2, for guesser and drawer. First-guess bonus +100. Typos: none for words up to 3 letters, 1 for 4-7, 2 for 8+; "So close!" at one more. **Team mode** (never called "Pictionary"): teams take turns drawing, and only the drawer's team guesses. A majority flag or a host hide means no points for that drawing. Awards: Mind Reader (most correct guesses), Master Artist (most-guessed drawings), Lightning (fastest guesses).

### Most Likely To
- Mixed styles ("Most likely to…", "Who would…", "Best at…"), 10 rounds, 15 s votes, self-votes allowed. Show counts only, never who voted.
- Packs: **Classic** and **Friends** (the Spicy pack is removed). Host picks pack before start. Player-written prompts from lobby. 250 built in.
- Scoring: match the majority + bonus for predicting how many votes you'll get; small points for being picked; ties → 10 s runoff vote.
- Picked player gets a 20-second "defend yourself" countdown on TV.
- Bars race up, spotlight, themed accessory on winner's avatar (chef hat for "worst pie maker"). No host voice. Phone: big avatar grid.
- Bonus "Who wrote this?" round. End screen: yearbook page with every title each player earned.
- **Phase 7a decisions (owner, built):** majority match 500; predicting your own votes exactly +300, off by one +100; 50 per vote received. Everyone predicts after voting. After a runoff, matching means picking the runoff winner; being-picked points use the first vote. Player-written prompts are the family's own prompts (Add family content → Prompt); one written by a player in the room is held back for the bonus round, and who wrote it stays in the room (never in the TV's saved memory). Guessing who wrote it +300 (owner approved). Accessories (owner approved): chef hat, nightcap, shades, map, crown as the fallback, picked by prompt keywords (packages/ui/src/art/manifest.ts); emoji stand in until the owner's art arrives. The owner supplies the Classic and Friends prompts; no prompts are added in code.

### Guesstimate
- 8 rounds, 25 s; slider + keypad. Types: how many/how big, years, percentages, room questions (from lobby info, e.g. combined ages).
- Same question; kids get a scaled slider. Range hint at halfway. Units: host setting.
- Percent-off scoring for everyone; one range round (narrower correct range scores more); one "don't go over" round; exact = +500 + celebration; final Confidence Round.
- Avatars drop onto a number line, answer flag lands; one-line fun fact; Ette reads and reacts to wild guesses; ticking tension music.
- 300 questions: World & science, Food & everyday, Bible numbers, Sports & records.
- Awards: Human Calculator, Bullseye, Moonshot.
- **Phase 7b decisions (owner, built):** each guess scores 1000 × (1 − percent off), never below 0; exact +500 with a celebration. Rounds: 1–3 normal, 4 range round, 5–6 normal, 7 don't go over, 8 Confidence Round. Range round: a range that holds the answer scores 1000 × answer ÷ (answer + range width), at least 100; outside scores 0. Don't go over: over scores 0, the closest guess not over 1000, other guesses under score percent off as usual. Confidence Round: stake up to your score (at least 500), set before the question; within 10% of the answer wins the stake, further off loses it, on top of the guess's points. Kids' slider runs from 0 to a random top of 1.5× to 3× the answer each round (owner fix, so its middle never gives the answer away), starts at 0 and must be moved before submitting (no keypad); Teens and Adults get 0 to 10× plus the keypad. The halfway hint is a round-number range from half to double the answer; for year questions (`year: true` in the content) it is a 100-year window (±50 years) starting on a decade, placed at random so the answer is not always in the middle. Confidence Round maximum: your current score, or 500 if your score is lower. Approved in Phase 7b: the room question rule (2+ players and half the room). Still DRAFT: ETTE-018 to ETTE-023 wording and the six lobby number questions. Fun facts: the owner fills them in later. Ette reads every question and reacts to an exact answer or a wild guess (over 5× or under a fifth of the answer): lines ETTE-018 to ETTE-023 (DRAFT wording). Units: metric converts our own questions in feet, miles, inches, pounds and °F. Room question: the lobby asks each player one number question first (DRAFT prompts in packages/content/src/sample/lobby.ts); when at least 2 players and at least half the room answered the same one, round 5 asks the room to guess the total (or the highest), and only that number is ever shown. Ticking tension: sound slot snd.guesstimate.tension, a soft synth tick until it exists.

## 7. Bible games

All: joyful and respectful tone, parchment/gold theme, 66-book canon (Genesis to Revelation), **only owner-approved content ships**. Use modern wording for words that read as curses today ("donkey", not "ass"). References on reveals. Soft background music for now (audio themes come later).

### Bible Trivia
- Same engine and rules as Family Trivia (10 Qs, 30 s, age groups, power-ups, Confidence Round, Ette).
- Host picks the Bible version: Family Edition (default), ASV, WEB or KJV. No NWT text. Even OT/NT mix.
- Types: multiple choice, true/false, "which book is this in?", read-aloud audio. Kids: picture answers.
- Categories: People & Places, Miracles & Parables, Books of the Bible, Numbers & Details.
- Reveal: reference + short verse quote. Memory verse of the game shown at start, bonus question at end.
- 300 per age group; book-by-book packs; no holiday packs; church mode later.
- Awards: Solomon's Wisdom, Swift as an Eagle, Faithful Servant.

### Finish the Verse
- 10 verses; mix of multiple choice and word tiles (tap scrambled words in order). 30 s (45 s tiles). Famous verses for kids, deeper for adults.
- Kids: one missing word with picture options.
- Hint: reference appears at halfway. Tiles: all or nothing. Bonus +250 for naming the book, only if answered before the hint. Speed scoring.
- Occasional "start the verse" (given ending, pick beginning); 5-verse speed round (10 s each); review round of the most-missed verses; Confidence Round finale.
- Scroll unrolls; Ette reads the verse start; reveal shows full verse, reference, who got it.
- 200 verses: Psalms & Proverbs, Words of Jesus, Prophecies, Bible Characters, Events. Wrong options are real phrases from other verses.
- Awards: Hidden in My Heart, Chapter & Verse, Quick Draw Scribe.
- **Phase 7c decisions (owner, built):** Bible text: the default is **Family Edition**, the owner's edited text: WEB word for word with `{DIVINE_NAME}` only where WEB prints "Yahweh", shown with its own label and never called "WEB". ASV, WEB and KJV are options with text exactly as published; no NWT text. The divine-name toggle fills placeholders only, so only Family Edition text changes. Content that lacks the chosen version hides its quote (older Bible content has KJV and WEB only until the owner adds the rest). Rounds: 1 choice, 2 tiles, 3 start the verse, 4 tiles, 5 choice, 6 speed round (5 verses × 10 s), 7 tiles, 8 choice, 9 review of the most-missed verse, 10 Confidence Round. Verses per age group like Trivia (DRAFT samples: 15 per group in packages/content/src/sample/verses.ts, to be checked word for word against the published texts). Kids: one missing word with 4 picture options (art slot `pic.word.<word>`, emoji until drawn). Tiles: at most the last 9 words; longer endings show the rest as part of the prompt. Points: right 500 + up to 500 for speed; tiles all or nothing; book +250, picked from 4, only before the hint, not in the speed round or the finale; speed round 250 + up to 250; review round scores normally; Confidence Round: up to your score (at least 500), right adds it, wrong takes it away. Ette reads the verse aloud only when a Kids player is in the room. Award built: Chapter & Verse (most books named).

### Who Said It?
- 10 quotes, always 4 options, tiered by age. Includes God, Jesus, villains and surprising speakers (Pharaoh, Goliath, Satan, Balaam's donkey).
- Divine name: host setting Jehovah or Yahweh (default Jehovah).
- Variants: said to whom?, odd one out, speaker → quote, true/false. "To whom" bonus pick (+250). Clue round: quotes from one speaker revealed one by one, fewer clues = more points.
- Portrait cards (owner art; God and Jesus symbolic). Character voices for humans, narrator for God and Jesus. Reveal: speaker + context + reference + scene illustration when available.
- Trivia scoring + streaks, power-ups, Confidence Round finale.
- 200 quotes, 60 portraits, one shared art style.
- Awards: Voice Recognizer, Eyewitness, Detective, Swift Witness.
- **Phase 7d decisions (owner approved the plan, built):** 10 quotes, each age group its own quote (like Trivia): 1 who said it, 2 who said it, 3 speaker → quote, 4 who said it, 5 true or false, 6 odd one out (three from one speaker, find the other), 7 said to whom?, 8 clue round, 9 who said it, 10 Confidence Round. 20 s per quote (unchanged). Always 4 options except true or false (2; no 50/50 there). Scoring: right 500 + up to 500 for speed + streak +100 per right answer in a row after the first (max +300); wrong loses nothing; scores never go below 0. "To whom" bonus +250: after a right answer in a who-said-it round, pick the listener from 4, only before halfway, not in the finale. Clue round: up to 4 quotes from one speaker, a new one every 6 s; right on clue 1 = 1000, then 750, 500, 250; no speed or streak bonus; a wrong answer ends your round. Power-ups as in Trivia (50/50, Double, Swap; one each per game). Confidence Round: up to your score (at least 500), right adds it, wrong takes it away. Bible text follows the 7c rules (Family Edition default, ASV, WEB, KJV exactly as published, no NWT). God's speaker card shows the divine-name setting (Jehovah or Yahweh). Kids quotes are read aloud only with a Kids player in the room: character stand-in voice for people, narrator for God and Jesus (VOICE_LINES.csv notes which). Portraits: slot bible.portrait.<speaker id>; until art exists, a symbol for God (✨) and Jesus (🐑), an emoji for the serpent and Balaam's donkey, otherwise the speaker's initial. Awards: Voice Recognizer (most right), Eyewitness (most "to whom" bonuses), Detective (best clue round), Swift Witness (fastest). DRAFT for the owner: 49 sample quotes (packages/content/src/sample/quotes.ts, typed from memory, to be checked word for word), their context lines, and Ette lines ETTEB-015 to ETTEB-020. Choices Claude made where the owner had not answered (owner to confirm): the 20 s timer, true or false with 2 options, God's card showing the divine name, and read-aloud for Kids only.

### Spot the Real One (was Bible Bluff)
- Mystery Box engine and rules: 6 rounds, Decoy for me (Bible-sounding decoys), likes + emojis, find 1000 / 500 per player who picks your decoy, final ×3, one-by-one reveal. Mixed OT/NT.
- Prompt types: odd details, names & places, numbers, what happened next. No disputed details (e.g. number of wise men).
- Typing the truth: +500, then write a decoy, skip the vote. Host can hide a decoy before voting. Same prompts for kids.
- Same mystery box visual; Ette reads the answers in a dramatic voice ("answers", never "lies"). Decoys are clearly labeled as decoys on reveal, and every round ends on the real verse + reference + 2-line recap.
- 150 prompts, book packs, faith-life family round from lobby ("Grandpa's favorite hymn is ___").
- Awards: Discerning Spirit, Scholar, Crowd Favorite.

### Bible Sketch
- Sketch & Guess engine. Words: objects, characters, whole stories, places. Jesus allowed (treated like any word); God is never a drawing word.
- Hints: Bible book at halfway, then letters. Verse on each round reveal.
- Story-chain round: 3 drawers each draw one scene of the same story in order; team score for drawers, speed for guessers.
- Kids pick from 4 options instead of typing. Bible stickers: animals, nature, people shapes, objects.
- Parchment canvas, soft music, host instant-hide for flagged drawings, story wall of all drawings at the end.
- 300 words in 3 tiers, book packs, custom words, optional teams.
- Awards: Bezalel, Prophet, Storyteller, Quick Witness.
- **Phase 6 decisions (owner):** Bezalel = best artist, Prophet = best guesser, Storyteller = story chain, Quick Witness = fastest. Sample words get DRAFT difficulty and Bible book tags (no word text changes), listed in a review report for the owner. 12 family + 12 Bible sticker slots.

### Bible Timeline
- 6 rounds, 45 s. Kids 3 events, Teens 4, Adults 5 (same story set). Drag cards onto a timeline (tap-to-order fallback).
- Order only, no dates. Only clear-cut orders; every set owner-approved. Illustrated cards.
- Round types: within one story, across the whole Bible, one person's life, order of books.
- Scoring: points per correctly ordered neighboring pair; speed bonus only for perfect orders; optional confidence bet on a perfect order, called **Lock it in** (the order submit button is "Submit order"). Finale: Grand Timeline, 8 events, double points.
- Cards fly onto a scroll in true order showing each player's guess; references; Ette narrates; a big-picture timeline grows across rounds.
- 60 sets, team mode, book packs.
- Awards: Chronicler, Bold Believer, Swift Scribe.
- **Phase 7e decisions (owner approved, built):** rounds 1 within one story, 2 one person's life, 3 across the whole Bible, 4 order of books, 5 within one story, 6 Grand Timeline. Everyone orders cards from the same set: Kids 3, Teens 4, Adults 5 (Grand Timeline: Kids 4, Teens 6, Adults 8), spread evenly through the set, always its first and last event; cards never arrive already in order. Scoring: 1000 shared across the neighbouring pairs (a pair scores when its first card really came first), plus up to +500 for speed on a perfect order. Lock it in (button next to "Submit order"): +500 for a perfect order, −500 otherwise, ×2 in the Grand Timeline (so is everything else); a loss never takes a score below 0; no betting words anywhere. Phone: drag cards onto the timeline or tap them in order (tap a placed card to take it back, Clear starts over). TV reveal: the cards fly onto a scroll in the true order with references, each player's order with ✓/✗ between neighbours and their Lock it in result. Ette reads the order on the reveal only when a Kids player is in the room (voice rows `<set id>/order` in VOICE_LINES.csv); otherwise it shows on screen only. The big-picture strip of 8 eras grows with every round's events (order-of-books rounds add nothing). Card art slot bible.timeline.<content-id>.<n> (emoji stand-in until art). Packs: Old Testament, New Testament, Whole Bible. Bow tie: spark yellow #F5BF12. DRAFT for the owner: 26 sample sets (packages/content/src/sample/timeline.ts: their events, order, references and era tags; book order follows the usual 66-book order), and Ette lines ETTEB-021 to ETTEB-025.

---

## 8. Content and review pipeline

Launch libraries (~5,000 items; 1,810 Bible items need full owner review):

| Library | Size | Review |
| --- | --- | --- |
| Family Trivia | 1,500 (500/age) | spot check |
| Sketch & Guess words | 600 | spot check |
| Mystery Box facts | 300 | spot check |
| Guesstimate | 300 | Bible pack: full |
| Most Likely To | 250 | spot check |
| Doodle Duel prompts | 200 | spot check |
| Bible Trivia | 900 (300/age) | full |
| Bible Sketch words | 300 | full |
| Finish the Verse | 200 | full |
| Who Said It? | 200 | full |
| Spot the Real One | 150 | full |
| Bible Timeline | 60 sets | full |

- Every item has: `id, game, pack, ageTier, payload (question/answers/etc.), reference(s), notes, status: draft | approved | fix | cut, reviewedBy, reviewedAt`. **Only `approved` items are ever served.**
- Owner wants all three workflows: (1) CSV/sheet export → owner marks Approved/Fix/Cut → import; (2) an admin page (in `apps/site`, owner login) to browse, edit and approve; (3) owner writes items directly, tooling validates + formats.
- Owner will attach references from multiple Bible versions; in-game text uses Family Edition, ASV, WEB or KJV (all public domain; Family Edition is the owner's edit of WEB).
- Art: owner generates with AI. Provide the asset manifest + per-asset prompt slots (portraits ×60, scene illustrations, kids' picture answers, timeline cards, family picture questions, stickers, Ette poses, avatars, kart bodies, track art).

---

## 9. Build order and acceptance

1. **Monorepo + DO room server + engine port.** Acceptance: existing 13 games run on `workers/party` locally (`wrangler dev`) with phones joining; bot test suite passes against it; room survives hibernation mid-game (persisted state + alarms).
2. **Shared systems** (section 3) + host settings + both themes with placeholder art.
3. **PartyKart 3D**: Race mode, 2 tracks, camera toggle + edge arrows + phone mini-map, items (themed), controller, CPU fill. Acceptance: 8 phones race smoothly on home Wi-Fi.
4. **Family Trivia + Bible Trivia** (one engine): power-ups, Confidence Round, picture/sound questions, host voice slots.
5. **Mystery Box + Spot the Real One** (was Bible Bluff).
5b. **Scope-change pass** (owner, after Phase 5): renames and decoy wording through built code, Swap rule, divine name, Most Likely To packs, kart item names, Kids-only read-aloud + announcer slots, content-filter report.
6. **Drawing kit** → Doodle Duel, Sketch & Guess, Bible Sketch.
6b. **Brand update** (owner, after Phase 6; built): Hoot → Ette rename through code, copy, voice IDs and audio slots; flat outlined art style in briefs and placeholders; coral home color and per-game bow-tie colors (packages/ui/src/brand.ts, DRAFT hexes); Etty hook (VoiceHost in packages/ui/src/voice/lines.ts); avatar stand-in swap; no-tracking test for every page we serve. Still to come: anything else in the full BRAND UPDATE block.
7. **Most Likely To, Guesstimate, Finish the Verse, Who Said It?, Bible Timeline.**
8. **PartyKart expansion**: 8a kart feel (split cam, rails, bumping, drift, new items; built), 8b: 4 more tracks, Balloon Pop arena, Coin rush, kart bodies, unlocks and lap records (built).
9. **V1 polish** (owner, after Phase 8): the owner's art, audio and soundtracks go in; no new features. Started: game tiles, logo badge, Sunny Studio lobby, Good Company & Ette name.
10. **Accounts + Stripe host pass + content admin + Astro site.** Plus Etsy access codes: a code-redeem flow on the host account (no player accounts).
11. **After launch**: auto 9:16 replay clips, AI-personalized prompts (family games only), camera/mic rounds, Spanish, church mode (50 players), Cast receiver.

In parallel: Bible review sheet batches; asset manifest for the owner's art.

Keep tests green at every step: extend the bot test per game; add Playwright multi-device runs for UI.

## 10. Open items (owner to decide later)

- Audio theme per game
- Ette design + voice actor/voice
- Pricing and host-pass details
- First 2 PartyKart tracks
- Final product name and domain (FamJam is the working name)
