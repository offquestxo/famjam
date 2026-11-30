// npm run test:party — runs the bot, edge and sleep suites against `wrangler dev`.
// Build the apps first (npm run build) so wrangler has static assets to serve.
import { startServer, cleanup } from './harness.ts';
import { botsSuite } from './bots.ts';
import { edgeSuite } from './edge.ts';
import { sleepSuite } from './sleep.ts';

const only = process.argv[2];
let failed = 0;

if (!only || only === 'bots' || only === 'edge') {
  const s = await startServer({ port: 8799, speed: 0.03 });
  try {
    if (!only || only === 'bots') {
      console.log('— bots: all 13 games');
      const report = await botsSuite(s);
      console.log(report.join('\n'));
      failed += report.filter(l => l.startsWith('FAIL')).length;
      if (report.filter(l => l.startsWith('OK')).length !== 13) failed++;
    }
    if (!only || only === 'edge') {
      console.log('— edge cases');
      for (const [name, ok] of await edgeSuite(s)) { console.log(ok ? 'OK  ' : 'FAIL', name); if (!ok) failed++; }
    }
  } finally { await s.stop(); cleanup(s.persist); }
}

if (!only || only === 'sleep') {
  console.log('— sleep: room survives losing all memory mid-round');
  for (const [name, ok] of await sleepSuite(8798)) { console.log(ok ? 'OK  ' : 'FAIL', name); if (!ok) failed++; }
}

console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
