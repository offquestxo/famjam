// Art slots: show the owner's file for a key, or a labelled placeholder until it exists.
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { AVATAR_GLYPHS } from '@famjam/engine/constants';
import { artUrl } from '../art/art.ts';
import { MANIFEST, avatarKey, type EttePose } from '../art/manifest.ts';
import { activeHost } from '../voice/lines.ts';
import { tieColor } from '../brand.ts';
import { recoloredUrl } from '../art/recolor.ts';

/** Manifest size for a key (exact key, or the family it belongs to, e.g. avatar.07 → avatar.{01-16}). */
export function slotSize(key: string): string {
  const exact = MANIFEST.find(s => s.key === key);
  if (exact) return exact.size;
  const fam = MANIFEST.find(s => s.key.includes('{') && key.startsWith(s.key.slice(0, s.key.indexOf('{'))));
  return fam ? fam.size : '';
}

export function Art({ k, width, height, glyph, label, className = '', style }: {
  k: string; width?: number | string; height?: number | string; glyph?: ReactNode; label?: string; className?: string; style?: CSSProperties;
}) {
  const url = artUrl(k);
  if (url) return <img className={`fj-art ${className}`} src={url} alt={label || ''} style={{ width, height, ...style }} draggable={false} />;
  return (
    <div className={`fj-ph ${className}`} style={{ width, height, ...style }} title={`Art slot ${k} (${slotSize(k)})`} data-art={k}>
      {glyph != null && <span className="glyph">{glyph}</span>}
      {label && <span>{label}</span>}
      <b>{k}</b><span>{slotSize(k)}</span>
    </div>
  );
}

/** Content ids contain slashes (family-trivia/sample/easy/3); slot keys and file names use dots. */
export const slotKey = (k: string) => k.replace(/\//g, '.');

const escHtml = (t: string) => t.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
/** The same slot as <Art>, as an HTML string, for the legacy game screens. */
export function artHtml(k: string, label = '', cls = ''): string {
  const key = slotKey(k), url = artUrl(key);
  if (url) return `<img class="fj-art ${cls}" src="${escHtml(url)}" alt="${escHtml(label)}" draggable="false">`;
  return `<div class="fj-ph ${cls}" data-art="${escHtml(key)}" title="Art slot ${escHtml(key)}">${label ? `<span>${escHtml(label)}</span>` : ''}<b>${escHtml(key)}</b><span>${escHtml(slotSize(key))}</span></div>`;
}

export interface AvatarLike { avatar?: number; emoji?: string; color?: string; name?: string }

/** A player's avatar: their character art, or the slot's fallback glyph on their colour. */
export function Avatar({ p, size = 44, showSlot = false }: { p: AvatarLike; size?: number; showSlot?: boolean }) {
  const slot = p.avatar ?? Math.max(0, AVATAR_GLYPHS.indexOf(p.emoji || ''));
  const url = artUrl(avatarKey(slot));
  return (
    <span className="fj-avatar" style={{ '--size': size + 'px', background: p.color || '#ccc' } as CSSProperties} title={p.name} data-art={avatarKey(slot)}>
      {url ? <img src={url} alt="" draggable={false} /> : AVATAR_GLYPHS[slot] || p.emoji}
      {showSlot && !url && <span className="slot">{slot + 1}</span>}
    </span>
  );
}

/** A flat bow tie with the brand's black outline (stands in for Ette's art until it exists). */
export function BowTie({ color, size = 48 }: { color: string; size?: number }) {
  return (
    <svg className="fj-bowtie" viewBox="0 0 64 36" width={size} height={size * 36 / 64} aria-hidden="true">
      <path d="M32 18 L7 4 Q2 18 7 32 Z M32 18 L57 4 Q62 18 57 32 Z" fill={color} stroke="#111111" strokeWidth="3" strokeLinejoin="round" />
      <rect x="25" y="11" width="14" height="14" rx="4" fill={color} stroke="#111111" strokeWidth="3" />
    </svg>
  );
}

/**
 * Ette, the host (he/him). Bible games dress him in his Bible outfit. His bow tie is coral at home and takes
 * the game's colour in a game (`game`): the art is drawn with a coral tie and repainted here.
 * Captions show in a speech bubble.
 */
export function Ette({ pose = 'idle', bible = false, game, caption, size = 140 }: { pose?: EttePose; bible?: boolean; game?: string | null; caption?: ReactNode; size?: number }) {
  const a = activeHost().art, k = bible ? `${a}.bible.${pose}` : `${a}.${pose}`;
  const tie = tieColor(game), url = artUrl(k);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { let live = true; setSrc(null); if (url) recoloredUrl(url, tie).then(u => live && setSrc(u)); return () => { live = false; }; }, [url, tie]);
  return (
    <div className="fj-host" style={{ '--host': size + 'px', '--tie': tie } as CSSProperties} data-tie={tie}>
      {url ? (src ? <img className="fj-art" src={src} alt="Ette" draggable={false} /> : <span className="fj-host-wait" />)
        : <Art k={k} glyph={<BowTie color={tie} size={Math.round(size * 0.42)} />} />}
      {caption && <div className="fj-bubble">{caption}</div>}
    </div>
  );
}
