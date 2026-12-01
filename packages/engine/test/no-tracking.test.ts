/// <reference types="node" />
// No tracking (owner, Phase 6b): the landing page, and every page we serve, has no tracking pixels and
// no analytics that track people. Pages load scripts only from our own origin.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '../../..');
const SCAN = ['apps/host/index.html', 'apps/host/host.html', 'apps/host/src', 'apps/controller/play.html', 'apps/controller/src', 'packages/ui/src', 'workers/party/src',
  'workers/party/public']; // the built site, when it has been built
const TEXT = /\.(ts|tsx|js|mjs|html|css)$/;

/** Analytics, tag managers, ad and session-replay services, tracking pixels. */
export const TRACKERS = /google-analytics|googletagmanager|gtag\(|\bga\(\s*['"]|doubleclick\.net|facebook\.net|\bfbq\(|connect\.facebook|segment\.(com|io)|analytics\.js|mixpanel|amplitude|hotjar|fullstory|logrocket|heap(analytics)?\.|posthog|plausible|matomo|piwik|clarity\.ms|tiktok.*pixel|snap\.licdn|linkedin\.com\/px|bat\.bing|quantserve|scorecardresearch|cloudflareinsights|beacon\.min\.js|navigator\.sendBeacon|facebook\.com\/tr|(width|height)=["']?1["']?\s+(height|width)=["']?1\b/i;

function files(p: string): string[] {
  if (!existsSync(p)) return [];
  if (statSync(p).isFile()) return TEXT.test(p) ? [p] : [];
  return readdirSync(p).filter(n => n !== 'node_modules').flatMap(n => files(join(p, n)));
}

describe('no tracking', () => {
  it('no analytics, tag managers or tracking pixels anywhere we serve', () => {
    const hits: string[] = [];
    for (const f of SCAN.flatMap(s => files(join(ROOT, s)))) {
      const text = readFileSync(f, 'utf8');
      const m = text.match(TRACKERS);
      if (m) hits.push(`${relative(ROOT, f)} "${m[0]}"`);
    }
    expect(hits).toEqual([]);
  });

  it('pages load scripts only from our own site', () => {
    const hits: string[] = [];
    for (const f of SCAN.flatMap(s => files(join(ROOT, s))).filter(f => f.endsWith('.html'))) {
      for (const m of readFileSync(f, 'utf8').matchAll(/<script[^>]*\bsrc=["']?(https?:)?\/\/[^"' >]+/gi)) hits.push(`${relative(ROOT, f)} ${m[0]}`);
      for (const m of readFileSync(f, 'utf8').matchAll(/<img[^>]*\bsrc=["']?(https?:)?\/\/[^"' >]+/gi)) hits.push(`${relative(ROOT, f)} ${m[0]}`);
    }
    expect(hits).toEqual([]);
  });

  it('the guard catches what it should', () => {
    for (const t of ['<script async src="https://www.googletagmanager.com/gtag/js?id=G-1">', "gtag('config', 'G-1')", "fbq('track', 'PageView')",
      '<img height="1" width="1" src="https://www.facebook.com/tr?id=1">', 'https://static.cloudflareinsights.com/beacon.min.js', 'posthog.init(']) expect(TRACKERS.test(t)).toBe(true);
    for (const t of ['FJ.sfx("tick")', 'navigator.vibrate(30)', 'const page = 1', 'gameKey', 'onDoubleClick']) expect(TRACKERS.test(t)).toBe(false);
  });
});
