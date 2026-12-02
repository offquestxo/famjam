/// <reference types="node" />
// Ette (owner, Phase 6b): Hoot is renamed Ette everywhere. Her lines are ETTE-### (family games and
// lobby) and ETTEB-### (Bible games); files are ette_*.wav. The old names must not come back.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ETTE_LINES, ANNOUNCER_LINES, BIBLE_GAMES, HOSTS, activeHost, setHost, lineId, lineFile, questionLine, voiceScriptCsv, type VoiceHost } from '../../ui/src/voice/lines.ts';

const ROOT = join(__dirname, '../../..');

describe('Ette voice lines', () => {
  it('IDs are ETTE-### or ETTEB-###, unique, and files are ette_*.wav', () => {
    const ids = ETTE_LINES.map(l => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^ETTEB?-\d{3}$/);
      expect(lineFile(id)).toMatch(/^ette_b?\d{3}$/);
    }
    for (const l of ANNOUNCER_LINES) expect(l.id).toMatch(/^announcer_kart_\d{3}$/);
  });

  it('each list numbers 001 up with no gaps (IDs never get reused or renumbered)', () => {
    for (const p of ['ETTE', 'ETTEB']) {
      const n = ETTE_LINES.filter(l => l.id.startsWith(p + '-')).map(l => Number(l.id.split('-')[1]));
      expect(n).toEqual(n.map((_, i) => i + 1));
    }
  });

  it('IDs already handed out keep their moment', () => {
    // Freezes the Phase 6b table: an actor take named ette_005.wav must stay the Mystery Box intro.
    const fixed: Record<string, string> = {
      'ETTE-001': 'lobby.empty', 'ETTE-002': 'lobby.joined', 'ETTE-005': 'intro.mystery-box', 'ETTE-009': 'trivia.vote',
      'ETTE-013': 'decoy.vote', 'ETTE-016': 'final.winner', 'ETTE-017': 'final.teams',
      'ETTE-018': 'guess.range', 'ETTE-021': 'guess.exact', 'ETTE-022': 'guess.wild', 'ETTE-023': 'guess.confidence', // Phase 7b
      'ETTEB-001': 'intro.bible-trivia', 'ETTEB-004': 'intro.spot-the-real-one', 'ETTEB-010': 'decoy.vote', 'ETTEB-014': 'final.teams',
    };
    for (const [id, key] of Object.entries(fixed)) expect(ETTE_LINES.find(l => l.id === id)?.key).toBe(key);
  });

  it('Bible games get the ETTEB take; the lobby and family games get ETTE', () => {
    expect(lineId('lobby.empty')).toBe('ETTE-001');
    expect(lineId('decoy.vote', 'mystery-box')).toBe('ETTE-013');
    expect(lineId('decoy.vote', 'spot-the-real-one')).toBe('ETTEB-010');
    expect(lineId('final.winner', 'bible-sketch')).toMatch(/^ETTEB-/);
    for (const g of BIBLE_GAMES) expect(lineId(`intro.${g}`, g)).toMatch(/^ETTEB-/);
    expect(lineFile('ETTEB-010')).toBe('ette_b010');
    expect(questionLine('family-trivia/sample/easy/3')).toBe('ette_q_family-trivia_sample_easy_3');
  });

  it('every intro the TV asks for exists (Most Likely To has no host voice)', () => {
    for (const g of ['party-kart', 'family-trivia', 'mystery-box', 'doodle-duel', 'sketch-guess', 'guesstimate', ...BIBLE_GAMES]) expect(() => lineId(`intro.${g}`, g)).not.toThrow();
    expect(() => lineId('intro.most-likely', 'most-likely')).toThrow();
  });

  it('the voice script has the old-to-new table', () => {
    const csv = voiceScriptCsv([{ id: 'mystery-box/sample/1', text: 'Q', game: 'mystery-box' }]);
    expect(csv.split('\n')[0]).toBe('file,line id,text,when,replaces (before Phase 6b)');
    expect(csv).toContain('ette_005.wav,ETTE-005,Let\'s play Mystery Box!,Mystery Box intro,owl_intro_mystery-box_001.wav');
    expect(csv).toContain('ette_q_mystery-box_sample_1.wav');
  });
});

describe('second host hook (Etty: nothing built yet)', () => {
  it('a host entry with its own IDs, files and art slots plugs in without touching the game screens', () => {
    expect(Object.keys(HOSTS)).toEqual(['ette']);
    expect(activeHost().name).toBe('Ette');
    const etty: VoiceHost = { id: 'test-host', name: 'Test', family: 'TST', bible: 'TSTB', file: 'tst', art: 'tst',
      lines: [{ id: 'TST-001', key: 'lobby.empty', text: 'Hi', when: 'lobby' }, { id: 'TSTB-001', key: 'decoy.vote', text: 'Vote', when: 'vote' }, { id: 'TST-002', key: 'decoy.vote', text: 'Vote', when: 'vote' }] };
    expect(lineId('lobby.empty', null, etty)).toBe('TST-001');
    expect(lineId('decoy.vote', 'spot-the-real-one', etty)).toBe('TSTB-001');
    expect(lineFile('TSTB-001', etty)).toBe('tst_b001');
    expect(questionLine('a/b', etty)).toBe('tst_q_a_b');
    setHost('nobody'); // unknown host falls back to Ette
    expect(activeHost().id).toBe('ette');
  });
});

describe('Hoot is gone', () => {
  // Docs keep the history (HANDOFF.md, README, VOICE_LINES.csv "replaces" column, the voice catalog's
  // `was` field), so they are not scanned.
  const SCAN = ['apps/host/src', 'apps/host/index.html', 'apps/host/host.html', 'apps/controller/src', 'packages/ui/src', 'packages/engine/src', 'workers/party/src', 'test'];
  const TEXT = /\.(ts|tsx|js|html|css|py)$/;
  const files = (p: string): string[] => !existsSync(p) ? [] : statSync(p).isFile() ? (TEXT.test(p) ? [p] : [])
    : readdirSync(p).filter(n => n !== 'node_modules' && n !== 'dist' && n !== 'shots').flatMap(n => files(join(p, n)));

  it('no "Hoot", owl host or owl_ slots in code or tests', () => {
    const hits: string[] = [];
    for (const f of SCAN.flatMap(s => files(join(ROOT, s)))) {
      readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
        if (/voice\/lines\.ts$/.test(f) && /was: '|`owl_q_|owl_\w+_\d{3}'/.test(line)) return; // old-to-new table
        const m = line.match(/\bhoot\w*|\bowl(_|\.|s?\b)|🦉/i);
        if (m) hits.push(`${relative(ROOT, f)}:${i + 1} "${m[0]}"`);
      });
    }
    expect(hits).toEqual([]);
  });
});
