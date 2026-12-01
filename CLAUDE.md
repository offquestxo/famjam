# FamJam

Read HANDOFF.md first: it is the full product brief, architecture and build order.

- Run: `npm install && npm run dev` (wrangler dev on :8787; TV: /host, phones: /play; open the TV via the computer's IP so phones can reach the QR link)
- Tests: `npm test` (typecheck, engine + kart unit tests, build, bots/edge/sleep on wrangler dev); `npm run test:browser`, `npm run test:kart-browser`, `npm run test:draw`, `npm run test:sketch`, `npm run test:doodle`, `npm run test:trivia` and `npm run test:decoy` against a running dev server (run `npm run build` first: the dev server doesn't build)
- Engines in packages/engine must stay pure: state + event in, state + effects out; no I/O, no Date.now, no Math.random.
- Every decision in HANDOFF.md was made by the owner. Ask before changing scope.
- Bible content: only owner-approved items ever ship.
- Wording: made-up answers are "decoys". Never "lie", "liar", "bluff", "fool" or "JW" in anything players see or hear (a test enforces it). Divine name is a host setting (Jehovah/Yahweh): put `{DIVINE_NAME}` in our own content, never edit published verse text. `npm run content:filter` flags content for the owner; it never changes any.
- Drawings travel as strokes, never pictures (packages/engine/src/games/draw.ts `cleanDrawing`; drawn by `FJ.drawStroke` / `FJ.createPad` in packages/ui/src/common.js). Drawing content rules are in HANDOFF.md: no divine name as a drawing word (a test enforces it), and the content filter covers stickers, frames and twists. Team mode is never called "Pictionary" (the wording test enforces it).
- Art: never hard-code image paths. Use a slot key from packages/ui/src/art/manifest.ts (`<Art k=…>`); files go in art/ named by key. Sounds too (`snd.question.*`). In the vanilla screens use `FJ.artHtml` / `FJ.slotUrl`.
- Ette (the host, formerly Hoot) speaks numbered lines: ETTE-### for family games and the lobby, ETTEB-### for Bible games (packages/ui/src/voice/lines.ts; ask by moment with `FJ.line(key, gameKey)`, play with `FJ.ette(id, text)`; files are ette_001.wav / ette_b001.wav). Line IDs are never renumbered or reused. Never "Hoot" or an owl host again (a test enforces it). The race announcer is `announcer_kart_*` (`FJ.announce(id)`). Trivia is read aloud only for Kids questions. Stand-in TTS is marked `STAND-IN VOICE`. Never record or license a real voice.
