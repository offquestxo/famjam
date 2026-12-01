# FamJam

Read HANDOFF.md first: it is the full product brief, architecture and build order.

- Run: `npm install && npm run dev` (wrangler dev on :8787; TV: /host, phones: /play; open the TV via the computer's IP so phones can reach the QR link)
- Tests: `npm test` (typecheck, engine + kart unit tests, build, bots/edge/sleep on wrangler dev); `npm run test:browser`, `npm run test:kart-browser`, `npm run test:draw`, `npm run test:trivia` and `npm run test:bluff` against a running dev server
- Engines in packages/engine must stay pure: state + event in, state + effects out; no I/O, no Date.now, no Math.random.
- Every decision in HANDOFF.md was made by the owner. Ask before changing scope.
- Bible content: only owner-approved items ever ship.
- Art: never hard-code image paths. Use a slot key from packages/ui/src/art/manifest.ts (`<Art k=…>`); files go in art/ named by key. Sounds too (`snd.question.*`). In the vanilla screens use `FJ.artHtml` / `FJ.slotUrl`.
- Hoot's voice: every line is a file-named slot (packages/ui/src/voice/lines.ts; `FJ.hoot(id, text)`). Stand-in TTS is marked `STAND-IN VOICE`. Never record or license a real voice.
