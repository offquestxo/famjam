# FamJam

Read HANDOFF.md first: it is the full product brief, architecture and build order.

- Run (new stack): `npm install && npm run dev` (wrangler dev on :8787; TV: /host, phones: /play)
- Tests (new stack): `npm run test:all` (typecheck, engine unit tests, build, bots/edge/sleep on wrangler dev)
- Old prototype (until removed): `npm start`, `npm test`, `npm run test:browser`
- Engines in packages/engine must stay pure: state + event in, state + effects out; no I/O, no Date.now, no Math.random.
- Every decision in HANDOFF.md was made by the owner. Ask before changing scope.
- Bible content: only owner-approved items ever ship.
