// The TV shell: lobby (join, players, teams, game picker), settings, and the final screen
// with awards. While a game runs, the legacy game screen (host.js) takes the stage.
import { useEffect, useMemo, useState } from 'react';
import { TRANSLATIONS, TRANSLATION_LABEL } from '@famjam/content';
import { Art, Avatar, Ette, Reactions, useToast, ette, lineId } from '@famjam/ui/react';
import { CUSTOM_KINDS } from '@famjam/engine/constants';
import { socket } from './setup.ts';
import { loadMemory, saveMemory } from './memory.ts';

const FJ = (window as any).FJ;
type View = any;
export interface GameInfo { key: string; name: string; emoji: string; category: 'Family' | 'Bible'; minPlayers: number; blurb: string; packs: string[] }

function control(msg: any): Promise<string | null> {
  FJ.unlockAudio?.();
  return new Promise(res => socket.emit('control', msg, (r: any) => res(r?.error || null)));
}

export function App() {
  const [state, setState] = useState<View | null>(null);
  const [games, setGames] = useState<GameInfo[]>([]);
  const [tab, setTab] = useState<'Family' | 'Bible'>(() => (FJ.store.get('tab', 'Family') === 'Bible' ? 'Bible' : 'Family'));
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, showToast] = useToast();

  useEffect(() => {
    fetch('/api/games').then(r => r.json()).then(setGames).catch(() => {});
    let restoredFor = '';
    socket.on('view', (v: View) => {
      FJ.offset = v.serverNow - Date.now();
      setState(v);
      // A room we haven't seen yet: hand it this TV's saved settings, custom content and seen lists.
      if (v.code !== restoredFor) { restoredFor = v.code; socket.emit('control', { t: 'restore', ...loadMemory() }); }
    });
    socket.on('memory', saveMemory);
  }, []);

  const run = async (msg: any) => { const e = await control(msg); if (e) showToast(e); return e; };
  const screen = state?.state === 'game' ? 'game' : 'shell';
  useEffect(() => { document.body.dataset.screen = screen; }, [screen]);
  useEffect(() => { FJ.store.set('tab', tab); }, [tab]);
  // Sunny Studio (owner, Phase 9): the page root carries the mode; the tokens in theme.css follow it.
  useEffect(() => { document.body.dataset.mode = tab === 'Bible' ? 'bible' : 'family'; }, [tab]);

  const theme = state?.state === 'final' ? (state.view.category === 'Bible' ? 'bible' : 'stage') : 'sunny';

  return (
    <>
      {screen === 'shell' && theme === 'sunny' && <div className="ss-bg" aria-hidden="true"><i className="ss-bg-family" /><i className="ss-bg-bible" /></div>}
      {screen === 'shell' && (
        <div className="fj tv" data-theme={theme}>
          {!state ? <div className="tv-loading"><Ette pose="think" caption="Setting up the room…" /></div>
            : state.state === 'final' ? <Final state={state} games={games} run={run} />
            : <Lobby state={state} games={games} tab={tab} setTab={setTab} run={run} openSettings={() => setSettingsOpen(true)} />}
          {settingsOpen && state && <Settings state={state} games={games} run={run} close={() => setSettingsOpen(false)} />}
          {toast}
        </div>
      )}
      <Reactions socket={socket} />
    </>
  );
}

// ---------------- Lobby ----------------
function useQr(url: string) {
  const [src, setSrc] = useState('');
  useEffect(() => { let live = true; FJ.qr(url).then((s: string) => live && setSrc(s)); return () => { live = false; }; }, [url]);
  return src;
}

function Lobby({ state, games, tab, setTab, run, openSettings }: { state: View; games: GameInfo[]; tab: 'Family' | 'Bible'; setTab: (t: 'Family' | 'Bible') => void; run: (m: any) => Promise<string | null>; openSettings: () => void }) {
  const joinUrl = `${location.origin}/play?room=${state.code}`;
  const qr = useQr(joinUrl);
  const players = state.players.filter((p: any) => p.connected);
  const bible = tab === 'Bible';
  const teams: any[] | null = state.teams;
  const answered = state.view.answered || {};
  const caption = players.length ? `${players.length} ${players.length === 1 ? 'player' : 'players'} in! Pick a game.` : 'Scan the code to join!';
  // Ette: welcome while the room is empty, then once when the first player is in (lobby lines are ETTE-###).
  const someone = players.length > 0;
  useEffect(() => { ette(lineId(someone ? 'lobby.joined' : 'lobby.empty'), null, { interrupt: true }); }, [someone]);

  return (
    <div className="tv-lobby">
      <header className="tv-top">
        <div className="tv-brand"><Art k="logo.badge" width={64} height={64} label="Good Company & Ette" /><span>Good Company &amp; Ette</span></div>
        <span className="fj-grow" />
        <button className="fj-btn" id="open-settings" onClick={openSettings}>⚙️ Settings</button>
        <MuteButton />
        <button className="fj-btn" onClick={() => document.documentElement.requestFullscreen?.()} title="Full screen">⛶</button>
      </header>
      <section className="fj-card tv-join">
        <div className="fj-muted">On your phone, go to</div>
        <div className="tv-url">{location.host}/play</div>
        <div className="fj-muted">and enter the code</div>
        <div className="tv-code">{state.code}</div>
        {qr ? <img className="tv-qr" src={qr} alt="QR code to join" /> : <div className="tv-qr" />}
        <Ette pose={players.length ? 'cheer' : 'wave'} bible={bible} caption={caption} size={110} />
      </section>
      <section className="tv-right">
        <div className="fj-card tv-players">
          {teams ? (
            <div className="tv-teams">
              {teams.map(t => (
                <div key={t.id} className="tv-team" style={{ borderColor: t.color }}>
                  <div className="fj-row"><b style={{ color: t.color }}>{t.name}</b><span className="fj-grow" />
                    {state.settings.teams === 'random' && t.id === 0 && <button className="fj-btn small" onClick={() => run({ t: 'shuffleTeams' })}>🔀 Shuffle</button>}</div>
                  <div className="tv-plist">{players.filter((p: any) => p.team === t.id).map((p: any) =>
                    <PlayerChip key={p.id} p={p} state={state} answered={answered[p.id]} run={run} move={() => run({ t: 'setTeam', pid: p.id, team: 1 - t.id })} />)}</div>
                </div>
              ))}
            </div>
          ) : (
            <div className="tv-plist">
              {players.length ? players.map((p: any) => <PlayerChip key={p.id} p={p} state={state} answered={answered[p.id]} run={run} />)
                : <span className="fj-muted">Waiting for players…</span>}
            </div>
          )}
        </div>
        <div className="fj-seg tv-tabs">
          {(['Family', 'Bible'] as const).map(t => <button key={t} className={t === tab ? 'on' : ''} data-tab={t} onClick={() => setTab(t)}>{t === 'Family' ? '🏠 Family games' : '📖 Bible games'}</button>)}
        </div>
        <div className="tv-games">
          {games.filter(g => g.category === tab).map(g => (
            <button key={g.key} className="fj-card tv-game" onClick={() => run({ t: 'start', game: g.key })} data-game={g.key}>
              <Art k={`game.${g.key}`} glyph={g.emoji} className="tv-game-art" />
              <span className="tv-game-name">{g.name}</span>
              <span className="fj-muted tv-game-blurb">{g.blurb}</span>
              {g.key === 'party-kart' && <span className="fj-pill tv-kart-mode" data-kart-mode={state.settings.kartMode}>{KART_MODE_LABEL[state.settings.kartMode] || KART_MODE_LABEL.race} · {KART_TRACK_LABEL[state.settings.kartTrack] || KART_TRACK_LABEL.random}</span>}
              <span className="fj-pill">{g.minPlayers}+ players</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function MuteButton() {
  const [muted, setMuted] = useState(!!FJ.muted);
  return <button className="fj-btn" onClick={() => { FJ.muted = !muted; setMuted(!muted); }} title="Sound">{muted ? '🔇' : '🔊'}</button>;
}

function PlayerChip({ p, state, answered, run, move }: { p: any; state: View; answered?: number; run: (m: any) => Promise<string | null>; move?: () => void }) {
  return (
    <span className="fj-chip tv-chip">
      <Avatar p={p} size={40} />
      <span>{p.name}</span>
      {state.leaderId === p.id && <span title="Party leader">👑</span>}
      {!!answered && <span className="fj-muted" title="Lobby questions answered">✍️{answered}</span>}
      {move && state.settings.teams !== 'age' && <button className="tv-x" title="Switch team" onClick={move}>⇄</button>}
      <button className="tv-x" title="Remove player" onClick={() => run({ t: 'kick', pid: p.id })}>✕</button>
    </span>
  );
}

// ---------------- Final + awards ----------------
function Final({ state, games, run }: { state: View; games: GameInfo[]; run: (m: any) => Promise<string | null> }) {
  const v = state.view;
  const bible = v.category === 'Bible';
  const b: any[] = v.board || [];
  const podium = [b[1], b[0], b[2]];
  const again = games.find(g => g.key === v.key);
  const teams: any[] | null = v.teams;
  const winTeam = teams && teams[0].score !== teams[1].score ? (teams[0].score > teams[1].score ? teams[0] : teams[1]) : null;
  const caption = winTeam ? `${winTeam.name} win!` : b[0] ? `${b[0].name} wins!` : 'Well played!';
  useEffect(() => { ette(lineId(teams ? 'final.teams' : 'final.winner', v.key), null, { interrupt: true }); }, []);
  return (
    <div className="tv-final">
      <header className="tv-top"><span className="tv-final-title">{v.emoji} {v.game} · Final results</span></header>
      <div className="tv-final-body">
        <div className="fj-col tv-final-left">
          <Ette pose="cheer" bible={bible} game={v.key} caption={caption} size={150} />
          <div className="tv-podium">
            {podium.map((p, i) => p ? (
              <div key={p.id} className={`tv-step s${[2, 1, 3][i]}`}>
                <Avatar p={p} size={i === 1 ? 96 : 76} />
                <div className="tv-step-name">{p.name}</div>
                <div className="tv-step-pts">{p.score}</div>
                <div className="tv-step-block">{[2, 1, 3][i]}</div>
              </div>
            ) : <div key={i} />)}
          </div>
          {b.length > 3 && <div className="tv-rest">{b.slice(3).map((p, i) => <span key={p.id} className="fj-chip"><b>{i + 4}.</b><Avatar p={p} size={32} />{p.name} · {p.score}</span>)}</div>}
        </div>
        <div className="fj-col tv-final-right">
          {teams && (
            <div className="fj-card tv-teamscore">
              {teams.map(t => <div key={t.id} className="fj-row"><b style={{ color: t.color }}>{t.name}</b><span className="fj-grow" /><span className="fj-muted">avg per player</span><b>{t.score}</b></div>)}
            </div>
          )}
          {v.yearbook && (
            <>
              <h2>📒 Yearbook</h2>
              <div className="tv-yearbook">
                {v.yearbook.map((y: any) => (
                  <div key={y.player.id} className="fj-card tv-yb" style={{ borderColor: y.player.color }}>
                    <div className="fj-row"><Avatar p={y.player} size={52} /><b className="tv-yb-name">{y.player.name}</b></div>
                    {y.titles.length ? <ul>{y.titles.map((t: string, i: number) => <li key={i}>{t}</li>)}</ul> : <span className="fj-muted">No titles this time</span>}
                  </div>
                ))}
              </div>
            </>
          )}
          {!(v.yearbook && !v.awards.length) && <h2>🏅 Awards</h2>}
          {v.yearbook && !v.awards.length ? null : v.awards.length ? v.awards.map((a: any) => (
            <div key={a.title} className="fj-card tv-award">
              <Art k={bible ? 'award.badge.bible' : 'award.badge'} glyph="🏅" width={72} height={72} />
              <div className="fj-col" style={{ gap: 2 }}><b className="tv-award-title">{a.title}</b><span className="fj-muted">{a.desc}</span></div>
              <span className="fj-grow" />
              <Avatar p={a.player} size={52} /><b>{a.player.name}</b>
            </div>
          )) : <div className="fj-muted">No awards this time.</div>}
          <div className="fj-row" style={{ marginTop: 12 }}>
            {again && <button className="fj-btn primary" onClick={() => run({ t: 'start', game: again.key })}>Play again</button>}
            <button className="fj-btn" id="to-lobby" onClick={() => run({ t: 'lobby' })}>Pick another game</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------- Settings ----------------
const SEG = <T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) => (
  <div className="fj-seg">{options.map(([v, l]) => <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>
);
// PartyKart (owner, Phase 8b): mode and track, Random by default. Track names are DRAFT.
const KART_MODE_LABEL: Record<string, string> = { race: '🏁 Race', balloon: '🎈 Balloon Pop', coins: '🪙 Coin rush' };
const KART_TRACK_LABEL: Record<string, string> = { random: '🎲 Random', meadow: '🌼 Meadow Loop', beach: '🏝️ Coconut Cove', snow: '❄️ Frosty Peaks', candy: '🍭 Candy Lane', desert: '🌵 Dusty Dunes', space: '🪐 Star Loop' };
const KIND_LABEL: Record<string, string> = { fact: '📌 Family fact', joke: '😂 Inside joke', word: '✏️ Drawing word', prompt: '💬 Prompt' };

function Settings({ state, games, run, close }: { state: View; games: GameInfo[]; run: (m: any) => Promise<string | null>; close: () => void }) {
  const [page, setPage] = useState<'general' | 'packs' | 'custom'>('general');
  const s = state.settings;
  const set = (patch: any) => run({ t: 'settings', patch });
  const inGame = state.state === 'game';
  const withPacks = useMemo(() => games.filter(g => g.packs.length), [games]);
  const [kind, setKind] = useState<string>('fact');
  const [text, setText] = useState('');
  const add = async () => { if (!(await run({ t: 'custom', kind, text }))) setText(''); };

  return (
    <div className="fj-modal" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="fj-card tv-settings" role="dialog" aria-label="Settings">
        <div className="fj-row"><h2>⚙️ Settings</h2><span className="fj-grow" />
          <div className="fj-seg">{([['general', 'Game'], ['packs', 'Packs'], ['custom', 'Family content']] as const).map(([k, l]) =>
            <button key={k} className={page === k ? 'on' : ''} onClick={() => setPage(k)}>{l}</button>)}</div>
          <button className="fj-btn" id="close-settings" onClick={close}>Done</button></div>
        {inGame && <div className="fj-pill" style={{ marginTop: 12 }}>Settings can change between games.</div>}

        {page === 'general' && (
          <div className="tv-set-grid">
            <div className="fj-label">Teams</div>
            <SEG value={s.teams} onChange={v => set({ teams: v })} options={[['off', 'Off'], ['age', 'Kids vs Adults'], ['random', 'Random'], ['choose', 'Players choose']]} />
            <div className="fj-label">PartyKart mode</div>
            <SEG value={s.kartMode || 'race'} onChange={v => set({ kartMode: v })} options={Object.entries(KART_MODE_LABEL) as [string, string][]} />
            <div className="fj-label">PartyKart track</div>
            <SEG value={s.kartTrack || 'random'} onChange={v => set({ kartTrack: v })} options={Object.entries(KART_TRACK_LABEL) as [string, string][]} />
            <div className="fj-label">Doodle Duel draw time</div>
            <SEG value={s.doodleTime} onChange={v => set({ doodleTime: v })} options={[[60, '60 s'], [80, '80 s'], [0, 'Until all submit']]} />
            <div className="fj-label">Units</div>
            <SEG value={s.units} onChange={v => set({ units: v })} options={[['imperial', 'Miles, feet, pounds'], ['metric', 'Kilometres, metres, kilos']]} />
            <div className="fj-label">Bible version</div>
            <SEG value={s.translation} onChange={v => set({ translation: v })} options={TRANSLATIONS.map(t => [t, TRANSLATION_LABEL[t]])} />
            <div className="fj-label">Divine name</div>
            <SEG value={s.divineName} onChange={v => set({ divineName: v })} options={[['Jehovah', 'Jehovah'], ['Yahweh', 'Yahweh']]} />
            <p className="fj-muted tv-note">The divine name fills the Family Edition only; ASV, WEB and KJV show exactly as published. A verse without the chosen version shows its reference only.</p>
          </div>
        )}

        {page === 'packs' && (
          <div className="tv-packs">
            {withPacks.map(g => (
              <div key={g.key} className="tv-pack-row">
                <span className="tv-pack-game">{g.emoji} {g.name}</span>
                {g.packs.map(p => {
                  const on = !(s.packsOff[g.key] || []).includes(p);
                  return <button key={p} className={`fj-btn small ${on ? 'primary' : ''}`} onClick={() => run({ t: 'pack', game: g.key, pack: p, on: !on })}>{on ? '✓ ' : ''}{p}</button>;
                })}
              </div>
            ))}
            {!withPacks.length && <p className="fj-muted">No content packs are available on this server yet.</p>}
          </div>
        )}

        {page === 'custom' && (
          <div className="fj-col" style={{ marginTop: 16 }}>
            <p className="fj-muted" style={{ margin: 0 }}>Facts, inside jokes, drawing words and prompts for your family. Saved on this TV. Players can add them from their phones in the lobby too.</p>
            <div className="fj-row">
              <SEG value={kind} onChange={setKind} options={CUSTOM_KINDS.map(k => [k, KIND_LABEL[k]] as [string, string])} />
            </div>
            <div className="fj-row">
              <input className="fj-field" id="custom-text" value={text} maxLength={kind === 'word' ? 30 : 120} placeholder={kind === 'word' ? 'Grandpa\'s tractor' : 'Mom once ate 12 tacos'} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} />
              <button className="fj-btn primary" id="custom-add" onClick={add}>Add</button>
            </div>
            <div className="tv-custom-list">
              {state.custom.map((c: any) => (
                <div key={c.id} className="fj-row tv-custom">
                  <span className="fj-pill">{KIND_LABEL[c.kind]}</span><span className="fj-grow">{c.text}</span>
                  {c.by === 'player' && <span className="fj-muted">from a phone</span>}
                  <button className="fj-btn small" onClick={() => run({ t: 'custom', remove: c.id })} title="Delete">🗑</button>
                </div>
              ))}
              {!state.custom.length && <span className="fj-muted">Nothing added yet.</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
