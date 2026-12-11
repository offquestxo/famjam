// The phone shell: join (name, age, avatar), lobby (secret question, team pick, family
// content, leader's game picker), final (place + awards), and reactions. While a game runs,
// the legacy game screen (play.js) takes over, with a small reactions button on top.
import { useEffect, useRef, useState } from 'react';
import { Art, Avatar, Ette, useToast } from '@famjam/ui/react';
import { AVATAR_COLORS, AVATAR_GLYPHS, AVATAR_NAMES, CUSTOM_KINDS, REACTIONS } from '@famjam/engine/constants';
import { socket } from './setup.ts';

const FJ = (window as any).FJ;
type Age = 'kid' | 'teen' | 'adult';
interface Profile { name: string; age: Age; avatar: number }
interface Session { code: string; pid: string | null }
interface GameInfo { key: string; name: string; emoji: string; category: 'Family' | 'Bible' }

function loadProfile(): Profile {
  const p = FJ.store.get('profile', null) as any;
  const fromEmoji = p && AVATAR_GLYPHS.indexOf(p.emoji);
  const avatar = Number.isInteger(p?.avatar) ? p.avatar : fromEmoji >= 0 ? fromEmoji : Math.floor(Math.random() * AVATAR_GLYPHS.length);
  return { name: p?.name || '', age: p?.age === 'kid' || p?.age === 'teen' ? p.age : 'adult', avatar };
}

/** The saved session, unless the link (QR code) names a different room. */
function initialSession(): Session | null {
  const saved = FJ.store.get('session', null) as Session | null;
  const fromUrl = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  return fromUrl && saved?.code !== fromUrl ? { code: fromUrl, pid: null } : saved;
}

export function App() {
  const [profile, setProfile] = useState<Profile>(loadProfile);
  const session = useRef<Session | null>(initialSession());
  const [joined, setJoined] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<any>(null);
  const [toast, showToast] = useToast();
  const profileRef = useRef(profile);
  profileRef.current = profile;

  useEffect(() => {
    const leave = (msg: string) => { session.current = session.current ? { code: session.current.code, pid: null } : null; FJ.store.set('session', null); setJoined(false); setState(null); setJoinError(msg); };
    // Rejoin silently when this phone was already in a room: now, and after every reconnect.
    const rejoin = () => { if (session.current?.pid && profileRef.current.name) join(true); };
    rejoin();
    socket.on('connect', () => { if (FJ.connects > 1) rejoin(); });
    socket.on('roomError', (d: any) => leave(d.error || 'The room has closed.'));
    socket.on('kicked', () => leave('You were removed from the room.'));
    socket.on('view', (v: any) => { FJ.offset = v.serverNow - Date.now(); setState(v); });
  }, []);

  function join(silent: boolean) {
    const p = profileRef.current;
    const s = session.current;
    setBusy(true);
    socket.emit('player:join', { code: s?.code || '', name: p.name, age: p.age, avatar: p.avatar, pid: s?.pid }, (res: any) => {
      setBusy(false);
      if (res.error) { setJoined(false); if (silent && s) s.pid = null; setJoinError(silent ? '' : res.error); return; }
      session.current = { code: res.code, pid: res.pid };
      FJ.store.set('session', session.current);
      setJoinError(''); setJoined(true);
    });
  }

  const screen = !joined || !state ? 'join' : state.state === 'game' ? 'game' : state.state;
  useEffect(() => { document.body.dataset.screen = screen === 'game' ? 'game' : 'shell'; }, [screen]);
  const send = (evt: 'lobby' | 'control', msg: any) => new Promise<boolean>(res => socket.emit(evt, msg, (r: any) => { if (r?.error) showToast(r.error); res(!r?.error); }));

  const theme = state?.state === 'final' && state.view.category === 'Bible' ? 'bible' : 'light';
  return (
    <>
      {screen !== 'game' && (
        <div className="fj ph" data-theme={theme}>
          {screen === 'join' && <Join profile={profile} code={session.current?.code || ''} error={joinError} busy={busy}
            onJoin={(p, code) => {
              setProfile(p); profileRef.current = p; FJ.store.set('profile', p);
              if (!session.current || session.current.code !== code) session.current = { code, pid: null };
              join(false);
            }} />}
          {screen === 'lobby' && <Lobby state={state} send={send} />}
          {screen === 'final' && <Final state={state} />}
          {screen !== 'join' && <ReactBar />}
        </div>
      )}
      {screen === 'game' && state.view.type !== 'kart' && <GameReactions />}
      {toast && <div data-theme="light">{toast}</div>}
    </>
  );
}

// ---------------- Join ----------------
function Join({ profile, code: code0, error, busy, onJoin }: { profile: Profile; code: string; error: string; busy: boolean; onJoin: (p: Profile, code: string) => void }) {
  const [code, setCode] = useState(code0);
  const [name, setName] = useState(profile.name);
  const [age, setAge] = useState<Age>(profile.age);
  const [avatar, setAvatar] = useState(profile.avatar);
  useEffect(() => setCode(code0), [code0]);
  const go = () => onJoin({ name: name.trim(), age, avatar }, code.trim().toUpperCase());
  return (
    <div className="ph-body">
      <div className="ph-hero"><Art k="logo" width={220} height={72} label="Good Company & Ette" /><div className="fj-muted">Join the party on the big screen</div></div>
      <div><div className="fj-label">Room code</div>
        <input className="fj-field ph-code" id="code" maxLength={4} autoComplete="off" autoCapitalize="characters" value={code} placeholder="ABCD" onChange={e => setCode(e.target.value.toUpperCase())} /></div>
      <div><div className="fj-label">Your first name</div>
        <input className="fj-field" id="name" maxLength={14} autoComplete="off" value={name} placeholder="Name" onChange={e => setName(e.target.value)} /></div>
      <div><div className="fj-label">I am a… (for age-matched questions)</div>
        <div className="fj-seg ph-full">{([['kid', '👶 Kid'], ['teen', '🧑 Teen'], ['adult', '🧓 Adult']] as const).map(([k, l]) =>
          <button key={k} className={age === k ? 'on' : ''} data-age={k} onClick={() => setAge(k)}>{l}</button>)}</div></div>
      <div><div className="fj-label">Pick your character</div>
        <div className="ph-avatars">{AVATAR_GLYPHS.map((_, i) =>
          <button key={i} className={avatar === i ? 'on' : ''} data-avatar={i} onClick={() => setAvatar(i)} aria-label={AVATAR_NAMES[i]}
            style={avatar === i ? { borderColor: AVATAR_COLORS[i] } : undefined}><Avatar p={{ avatar: i, color: AVATAR_COLORS[i] }} size={54} /><span className="ph-avname">{AVATAR_NAMES[i]}</span></button>)}</div></div>
      {error && <div className="ph-error" role="alert">{error}</div>}
      <button className="fj-btn primary ph-big" id="go" disabled={busy} onClick={go}>{busy ? 'Joining…' : 'Join game'}</button>
    </div>
  );
}

// ---------------- Lobby ----------------
const KIND_LABEL: Record<string, string> = { fact: '📌 Fact', joke: '😂 Joke', word: '✏️ Word', prompt: '💬 Prompt' };

function Lobby({ state, send }: { state: any; send: (evt: 'lobby' | 'control', msg: any) => Promise<boolean> }) {
  const me = state.me, v = state.view;
  const [answer, setAnswer] = useState('');
  const [games, setGames] = useState<GameInfo[]>([]);
  const [kind, setKind] = useState('fact');
  const [text, setText] = useState('');
  const [added, setAdded] = useState(0);
  useEffect(() => { if (me.isLeader && !games.length) fetch('/api/games').then(r => r.json()).then(setGames).catch(() => {}); }, [me.isLeader]);
  useEffect(() => setAnswer(''), [v.question?.id]);
  const teams: any[] | null = state.teams;
  const myTeam = teams && me.team != null ? teams[me.team] : null;
  const count = state.players.filter((p: any) => p.connected).length;

  return (
    <div className="ph-body">
      <div className="ph-top"><Avatar p={me} size={44} /><b>{me.name}</b>{me.isLeader && <span className="fj-pill">👑 Party leader</span>}
        {myTeam && <span className="fj-pill" style={{ color: myTeam.color }}>{myTeam.name}</span>}</div>
      <div className="fj-muted ph-center">You're in room <b>{state.code}</b> with {count} {count === 1 ? 'player' : 'players'}. Waiting for a game…</div>

      {state.settings.teams === 'choose' && teams && (
        <div className="fj-card"><div className="fj-label">Pick your team</div>
          <div className="ph-teams">{teams.map(t => <button key={t.id} className={`fj-btn ${me.team === t.id ? 'primary' : ''}`} style={{ borderColor: t.color }} onClick={() => send('lobby', { t: 'team', team: t.id })}>{t.name}</button>)}</div></div>
      )}

      <div className="fj-card ph-secret">
        <div className="fj-label">🤫 Secret question</div>
        {v.question ? (
          <>
            <div className="ph-q">{v.question.q}</div>
            <input className="fj-field" id="secret" maxLength={80} value={answer} inputMode={v.question.num ? 'numeric' : undefined}
              placeholder={v.question.num ? 'A number (only the game sees it)' : 'Your answer (only the game sees it)'} onChange={e => setAnswer(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && answer.trim()) send('lobby', { t: 'answer', text: answer }); }} />
            <div className="fj-row"><button className="fj-btn primary fj-grow" id="secret-send" disabled={!answer.trim()} onClick={() => send('lobby', { t: 'answer', text: answer })}>Send</button>
              <button className="fj-btn" onClick={() => send('lobby', { t: 'skipQ' })}>Skip</button></div>
            {v.answered > 0 && <div className="fj-muted">{v.answered} answered. These may pop up in family rounds!</div>}
          </>
        ) : <div className="fj-muted">{v.answered ? `Thanks! You answered ${v.answered}.` : 'No questions right now.'}</div>}
      </div>

      {me.isLeader && games.length > 0 && (
        <div className="fj-card"><div className="fj-label">Pick a game (or let the TV choose)</div>
          {(['Family', 'Bible'] as const).map(c => (
            <div key={c} className="ph-glist"><div className="fj-muted">{c === 'Family' ? '🏠 Family' : '📖 Bible'}</div>
              {games.filter(g => g.category === c).map(g => <button key={g.key} className="fj-btn" data-game={g.key} onClick={() => send('control', { t: 'start', game: g.key })}>{g.emoji} {g.name}</button>)}</div>
          ))}
        </div>
      )}

      <details className="fj-card">
        <summary className="fj-label" style={{ margin: 0 }}>➕ Add family content</summary>
        <div className="fj-col" style={{ marginTop: 10 }}>
          <div className="fj-seg">{CUSTOM_KINDS.map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{KIND_LABEL[k]}</button>)}</div>
          <input className="fj-field" maxLength={kind === 'word' ? 30 : 120} value={text} placeholder={kind === 'word' ? 'A word to draw' : 'Grandpa can whistle with his nose'} onChange={e => setText(e.target.value)} />
          <button className="fj-btn primary" disabled={!text.trim()} onClick={async () => { if (await send('lobby', { t: 'custom', kind, text })) { setText(''); setAdded(n => n + 1); } }}>Add</button>
          {added > 0 && <div className="fj-muted">Added {added}. The TV saves them for next time.</div>}
        </div>
      </details>
    </div>
  );
}

// ---------------- Final ----------------
function Final({ state }: { state: any }) {
  const v = state.view;
  const bible = v.category === 'Bible';
  const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎮';
  return (
    <div className="ph-body ph-center">
      <div className="ph-medal">{medal}</div>
      <h2>You placed #{v.rank} of {v.total}</h2>
      <div className="fj-muted">{v.score} points in {v.game}</div>
      {v.titles && v.titles.length > 0 && (
        <div className="fj-card ph-award" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
          <b>📒 Your yearbook titles</b>
          <ul style={{ margin: '4px 0 0', paddingLeft: 20, textAlign: 'left' }}>{v.titles.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul>
        </div>
      )}
      {v.awards.map((a: any) => (
        <div key={a.title} className="fj-card ph-award">
          <Art k={bible ? 'award.badge.bible' : 'award.badge'} glyph="🏅" width={56} height={56} />
          <div className="fj-col" style={{ gap: 2, textAlign: 'left' }}><b>{a.title}</b><span className="fj-muted">{a.desc}</span></div>
        </div>
      ))}
      <Ette pose="cheer" bible={bible} game={v.key} size={90} caption={v.rank === 1 ? 'Champion!' : 'Great game!'} />
      <div className="fj-muted">Look at the TV for the next game.</div>
    </div>
  );
}

// ---------------- Reactions ----------------
function ReactBar() {
  const [cool, setCool] = useState(false);
  const send = (i: number) => {
    if (cool) return;
    socket.emit('react', { e: i });
    try { navigator.vibrate?.(10); } catch { /* not supported */ }
    setCool(true); setTimeout(() => setCool(false), 650);
  };
  return <div className={`ph-react ${cool ? 'cool' : ''}`}>{REACTIONS.map((e, i) => <button key={e} onClick={() => send(i)} aria-label={`React ${e}`}>{e}</button>)}</div>;
}

function GameReactions() {
  const [open, setOpen] = useState(false);
  return (
    <div className="fj ph-game-react" data-theme="light">
      {open && <ReactBar />}
      <button className="ph-react-toggle" onClick={() => setOpen(o => !o)} aria-label="Reactions">{open ? '✕' : '😊'}</button>
    </div>
  );
}
