# FamJam

Read HANDOFF.md first: it is the full product brief, architecture and build order.

- Run: `npm install && npm run dev` (wrangler dev on :8787; TV: /host, phones: /play; open the TV via the computer's IP so phones can reach the QR link)
- Tests: `npm test` (typecheck, engine + kart unit tests, build, bots/edge/sleep on wrangler dev); `npm run test:browser`, `npm run test:kart-browser`, `npm run test:draw`, `npm run test:trivia` and `npm run test:decoy` against a running dev server
- Engines in packages/engine must stay pure: state + event in, state + effects out; no I/O, no Date.now, no Math.random.
- Every decision in HANDOFF.md was made by the owner. Ask before changing scope.
- Bible content: only owner-approved items ever ship.
- Wording: made-up answers are "decoys". Never "lie", "liar", "bluff", "fool" or "JW" in anything players see or hear (a test enforces it). Divine name is a host setting (Jehovah/Yahweh): put `{DIVINE_NAME}` in our own content, never edit published verse text. `npm run content:filter` flags content for the owner; it never changes any.
- Art: never hard-code image paths. Use a slot key from packages/ui/src/art/manifest.ts (`<Art k=…>`); files go in art/ named by key. Sounds too (`snd.question.*`). In the vanilla screens use `FJ.artHtml` / `FJ.slotUrl`.
- Hoot's voice: every line is a file-named slot (packages/ui/src/voice/lines.ts; `FJ.hoot(id, text)`). The race announcer is `announcer_kart_*` (`FJ.announce(id)`). Trivia is read aloud only for Kids questions. Stand-in TTS is marked `STAND-IN VOICE`. Never record or license a real voice.
