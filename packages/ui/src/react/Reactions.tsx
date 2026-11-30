// Floating emoji reactions on the TV. Each one rises from a random spot and fades.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Avatar, type AvatarLike } from './Art.tsx';

interface Float { id: number; e: string; player: AvatarLike; left: number; drift: number }
interface Source { on(evt: string, fn: (d: any) => void): unknown }

/** Listens once on the room socket for 'reaction' events. */
export function Reactions({ socket }: { socket: Source }) {
  const [items, setItems] = useState<Float[]>([]);
  const n = useRef(0);
  useEffect(() => {
    socket.on('reaction', (d: { e: string; player: AvatarLike }) => {
      const id = ++n.current;
      const f: Float = { id, e: d.e, player: d.player, left: 5 + Math.random() * 90, drift: (Math.random() - .5) * 160 };
      setItems(list => [...list.slice(-40), f]);
      setTimeout(() => setItems(list => list.filter(x => x.id !== id)), 3300);
    });
  }, [socket]);
  return (
    <div className="fj-reactions" aria-hidden>
      {items.map(f => (
        <div key={f.id} className="fj-float" style={{ left: f.left + '%', '--drift': f.drift + 'px' } as CSSProperties}>
          <span className="e">{f.e}</span><Avatar p={f.player} />
        </div>
      ))}
    </div>
  );
}
