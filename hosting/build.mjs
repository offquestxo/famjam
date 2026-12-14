// Test site build step (branch test-site only). Run after `npm run build`.
// Bundles the room server exactly as `wrangler deploy` would, and saves the Miniflare options that
// wrangler derives from workers/party/wrangler.jsonc (static assets, routing, the Room Durable Object,
// vars). hosting/server.mjs then runs that bundle in Miniflare/workerd, the same runtime `wrangler dev`
// uses, without wrangler's dev tooling (file watcher, bundler, data explorer), which don't fit in
// Render's free 512 MB.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unstable_getMiniflareWorkerOptions } from 'wrangler';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const party = join(root, 'workers', 'party');
const out = join(root, 'hosting', 'dist');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

execFileSync(join(root, 'node_modules', '.bin', 'wrangler'), ['deploy', '--dry-run', '--outdir', out], {
  cwd: party, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
});
const bundle = readdirSync(out).find(f => /\.m?js$/.test(f));
if (!bundle) throw new Error('No worker bundle in hosting/dist');

const { workerOptions: w } = unstable_getMiniflareWorkerOptions(join(party, 'wrangler.jsonc'));
const keep = {
  compatibilityDate: w.compatibilityDate,
  compatibilityFlags: w.compatibilityFlags,
  bindings: w.bindings,
  durableObjects: w.durableObjects,
  assets: { ...w.assets, directory: relative(root, w.assets.directory) },
};
writeFileSync(join(out, 'options.json'), JSON.stringify({ bundle, worker: keep }, null, 2));
console.log(`Test site build: hosting/dist/${bundle} and hosting/dist/options.json`);
