// Ette's voice on the TV. Each line is a numbered slot (lines.ts): when its file (art/voice/ette_001.wav,
// or .mp3) exists it plays, otherwise the STAND-IN voice reads the text.
import { artUrl } from '../art/art.ts';
import { lineText, lineFile, isAnnouncer } from './lines.ts';

// ─── STAND-IN VOICE (text-to-speech) ────────────────────────────────────────────────────────
// Placeholder until the real actor takes are in. It uses the browser's built-in speech voices,
// so no voice is recorded, licensed or shipped. Any line with a real file never reaches this.
// To retire it: set STAND_IN_VOICE to false (lines without a file then stay silent).
// Muted for the Dec 13 house-party test (owner: stand-in voice sounds bad). Set back to true to turn it on.
export const STAND_IN_VOICE = false;
/** Devices don't label a voice's gender: pick a known male English voice by name, if there is one. */
const MALE_VOICES = /\b(daniel|alex|fred|tom|aaron|arthur|david|mark|guy|george|james|ryan|male)\b/i;
function maleVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  const vs = synth.getVoices().filter(v => /^en/i.test(v.lang));
  return vs.find(v => MALE_VOICES.test(v.name)) || null;
}
function standInSpeak(text: string, announcer: boolean, done: () => void) {
  const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  if (!STAND_IN_VOICE || !synth || !text) return done();
  const u = new SpeechSynthesisUtterance(text);
  // Ette is male (owner, Phase 7b): a male system voice when the device names one, a bright but not
  // high pitch; the announcer is punchier.
  const male = maleVoice(synth);
  if (male) u.voice = male;
  if (announcer) { u.pitch = 0.9; u.rate = 1.15; } else { u.pitch = 1.05; u.rate = 1.05; }
  // Some devices have no voices and never fire onend: don't let that stall the queue.
  let finished = false; const end = () => { if (!finished) { finished = true; done(); } };
  u.onend = end; u.onerror = end;
  setTimeout(end, 2500 + text.length * 90);
  synth.speak(u);
}
// ─── end STAND-IN VOICE ─────────────────────────────────────────────────────────────────────

let clip: HTMLAudioElement | null = null;
let queue: { id: string; text: string }[] = [];
let busy = false;
/** Bumped on every stop, so a cut-off line's end callback can't advance the new queue. */
let gen = 0;

/** The TV's mute button (FJ.muted) silences Ette too. */
const muted = () => !!(globalThis as any).FJ?.muted;

/** Stop whatever Ette is saying and drop the queue (new screen, new question). */
export function etteStop() {
  queue = []; busy = false; gen++;
  if (clip) { clip.pause(); clip = null; }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

/** Say a line: its file if one exists, else the stand-in voice reads `text` (or the catalog text). */
export function ette(id: string, text?: string | null, opts: { interrupt?: boolean } = {}) {
  if (muted()) return;
  if (opts.interrupt) etteStop();
  queue.push({ id, text: text ?? lineText(id) ?? '' });
  if (!busy) next();
}

/** The last lines Ette started (for tests and debugging): file played or stand-in. */
export const etteLog: { id: string; standIn: boolean }[] = [];

function next() {
  const item = queue.shift();
  if (!item || muted()) { busy = false; return; }
  busy = true;
  const url = artUrl(lineFile(item.id));
  etteLog.push({ id: item.id, standIn: !url }); if (etteLog.length > 100) etteLog.shift();
  const g = gen, after = () => { if (g === gen) next(); };
  if (url) {
    clip = new Audio(url);
    clip.onended = clip.onerror = after;
    clip.play().catch(after);
  } else standInSpeak(item.text, isAnnouncer(item.id), after);
}

/** The race announcer: same queue as Ette (one voice at a time), cuts in right away. */
export function announce(id: string) { ette(id, null, { interrupt: true }); }
