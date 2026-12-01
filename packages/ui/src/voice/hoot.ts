// Hoot's voice on the TV. Each line is a file-named slot (lines.ts): when art/voice/<id>.wav (or
// .mp3) exists it plays, otherwise the STAND-IN voice reads the text.
import { artUrl } from '../art/art.ts';
import { lineText, isAnnouncer } from './lines.ts';

// ─── STAND-IN VOICE (text-to-speech) ────────────────────────────────────────────────────────
// Placeholder until the real actor takes are in. It uses the browser's built-in speech voices,
// so no voice is recorded, licensed or shipped. Any line with a real file never reaches this.
// To retire it: set STAND_IN_VOICE to false (lines without a file then stay silent).
export const STAND_IN_VOICE = true;
function standInSpeak(text: string, announcer: boolean, done: () => void) {
  const synth = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
  if (!STAND_IN_VOICE || !synth || !text) return done();
  const u = new SpeechSynthesisUtterance(text);
  if (announcer) { u.pitch = 0.9; u.rate = 1.15; } else { u.pitch = 1.3; u.rate = 1.05; } // owl-ish Hoot, punchier announcer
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

/** The TV's mute button (FJ.muted) silences Hoot too. */
const muted = () => !!(globalThis as any).FJ?.muted;

/** Stop whatever Hoot is saying and drop the queue (new screen, new question). */
export function hootStop() {
  queue = []; busy = false; gen++;
  if (clip) { clip.pause(); clip = null; }
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
}

/** Say a line: its file if one exists, else the stand-in voice reads `text` (or the catalog text). */
export function hoot(id: string, text?: string | null, opts: { interrupt?: boolean } = {}) {
  if (muted()) return;
  if (opts.interrupt) hootStop();
  queue.push({ id, text: text ?? lineText(id) ?? '' });
  if (!busy) next();
}

/** The last lines Hoot started (for tests and debugging): file played or stand-in. */
export const hootLog: { id: string; standIn: boolean }[] = [];

function next() {
  const item = queue.shift();
  if (!item || muted()) { busy = false; return; }
  busy = true;
  hootLog.push({ id: item.id, standIn: !artUrl(item.id) }); if (hootLog.length > 100) hootLog.shift();
  const g = gen, after = () => { if (g === gen) next(); };
  const url = artUrl(item.id);
  if (url) {
    clip = new Audio(url);
    clip.onended = clip.onerror = after;
    clip.play().catch(after);
  } else standInSpeak(item.text, isAnnouncer(item.id), after);
}

/** The race announcer: same queue as Hoot (one voice at a time), cuts in right away. */
export function announce(id: string) { hoot(id, null, { interrupt: true }); }
