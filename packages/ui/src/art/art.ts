// Art lookup: files in the repo's art/ folder, found at build time by name.
// art/ette/ette.wave.png → key 'ette.wave'; art/kart/kart.body.default.glb → 'kart.body.default'. Subfolders are only for tidiness.
// Sound slots work the same way: art/voice/ette_001.wav → 'ette_001' (Ette's line ETTE-001, see src/voice).
const files = import.meta.glob('../../../../art/**/*.{png,webp,jpg,jpeg,svg,gif,glb,mp3,m4a,ogg,wav}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const byKey: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) {
  const name = path.split('/').pop()!;
  byKey[name.slice(0, name.lastIndexOf('.'))] = url;
}

/** URL of the art for a slot, or null when it has not been made yet. */
export function artUrl(key: string): string | null { return byKey[key] ?? null; }
export const artKeys = () => Object.keys(byKey);
