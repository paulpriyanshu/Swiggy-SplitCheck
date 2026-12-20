'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRoom } from './RoomProvider';
import { VegMark } from './Bits';
import Mascot from './Mascot';
import { MyActivity } from './Saved';
import { CRAVINGS, DIETS, MODES, WISHES, rs } from '@/lib/constants';
import { store } from '@/lib/store';

export const MOOD = { easy: 'Easy to please', tricky: 'Getting tricky', clash: 'Hard to please' };
const BARS = ['#ff5200', '#1ba672', '#6a3fb5', '#1763a6', '#d1337a', '#b98900', '#2f8f9b', '#8a3fa0'];
const join = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

/** Left sidebar: who's here, what each person wants, and how hard that is to fit in one place. */
export default function Squad({ onClose }) {
  const { S, send, leave } = useRoom();
  return <>
    <Groups onClose={onClose} />
    <GroupMeter />
    <section><h2>The squad</h2>
      <ul className="squad">{S.people.map((p) => <Person key={p.id} p={p} me={p.id === S.me.id} onRemove={() => send({ type: 'remove', id: p.id })} />)}</ul>
    </section>
    <MyActivity />
    <section className="apps"><h2>Use it in your chat app</h2><p className="hint">Add the same agent to your own group.</p><AppLinks /></section>
    <button className="link" onClick={() => { if (confirm('Leave this group? Your picks will be removed.')) leave(); }}>Leave group</button>
  </>;
}

function Groups({ onClose }) {
  const { S, code, groups, send, create, openGroup } = useRoom();
  const [edit, setEdit] = useState(null);
  const save = (e) => { e.preventDefault(); if (edit.trim()) send({ type: 'rename', name: edit }); setEdit(null); };
  return (
    <div className="groups">
      <div className="row">{edit === null ? <><h2>{S.name}</h2><button className="link" onClick={() => setEdit(S.name)}>Rename</button></>
        : <form onSubmit={save}><input autoFocus aria-label="Group name" value={edit} maxLength={30} onChange={(e) => setEdit(e.target.value)} /><button className="btn">Save</button></form>}
        <button className="link drawer-only" onClick={onClose}>Close</button></div>
      <div className="chips" role="group" aria-label="Your groups">
        {groups.filter((g) => g.code !== code).map((g) => <button key={g.code} className="chip" onClick={() => openGroup(g.code)}>{g.name}</button>)}
        <button className="chip plus" onClick={() => create(store.get('name') || 'Me')}>New group</button>
      </div>
    </div>
  );
}

export function GroupMeter() {
  const { S } = useRoom(), m = S.mood, paying = S.people.filter((p) => p.needs.budget);
  const level = m?.level ?? 'easy', score = m?.score ?? 0, why = (m?.reasons ?? []).filter((r) => !/places fit everyone|No single place/.test(r)).slice(0, 2);
  return (
    <section className={'mood ' + (m ? level : 'idle')} aria-live="polite">
      <h2 className="hide">Group meter</h2>
      <div className="gauge"><div className="dial"><svg viewBox="0 0 200 112" role="img" aria-label={m ? `${score} out of 100, ${MOOD[level]}` : 'Waiting for picks'}>
        <path d="M18 100A82 82 0 0 1 59 29" stroke="#1ba672" /><path d="M66 25A82 82 0 0 1 134 25" stroke="#f2a51f" /><path d="M141 29A82 82 0 0 1 182 100" stroke="#e0352b" />
        <g className="needle" style={{ transform: `rotate(${-90 + score * 1.8}deg)` }}><path d="M93 100L100 36 107 100Z" /><circle cx="100" cy="100" r="11" /></g></svg></div>
        <div><b className="verdict">{m ? MOOD[level] : 'Group meter'}</b><p>{!m ? 'Say what you want in the chat, and this starts moving.' : m.fits ? `${m.fits} of ${m.total} places fit everyone` : 'No single place fits everyone'}</p></div></div>
      {paying.length > 0 && <div className="pool">
        <div className="row"><span>Budget pool</span><b>{rs(m?.pool ?? paying.reduce((a, p) => a + p.needs.budget, 0))}</b></div>
        <div className="poolbar">{paying.map((p) => <i key={p.id} style={{ flexGrow: p.needs.budget, background: colour(S, p.id) }} title={`${p.name}: ${rs(p.needs.budget)}`} />)}
          {m?.spend && <span className="spend" style={{ left: `${Math.min(100, (m.spend / m.pool) * 100)}%` }} />}</div>
        {m?.spend && <p className="hint">Best match costs about {rs(m.spend)}</p>}
      </div>}
      {m && why.length > 0 && <ul className="why">{why.map((r) => <li key={r}>{r}</li>)}</ul>}
    </section>
  );
}
const colour = (S, id) => BARS[S.people.findIndex((p) => p.id === id) % BARS.length];

function Person({ p, me, onRemove }) {
  const { S } = useRoom(), n = p.needs, key = JSON.stringify([n, p.persona]), first = useRef(true), [fresh, setFresh] = useState(false);
  useEffect(() => { if (first.current) { first.current = false; return; } setFresh(true); const t = setTimeout(() => setFresh(false), 1600); return () => clearTimeout(t); }, [key]);
  const named = new Set(n.foods.map((f) => f.id)), foods = [...n.foods.map((f) => f.word), ...n.cravings.filter((c) => !named.has(c)).map((c) => CRAVINGS[c].toLowerCase())];
  const max = Math.max(...S.people.map((x) => x.needs.budget ?? 0), 1);
  return (
    <li className={(p.online ? '' : 'away ') + (fresh ? 'fresh' : '')}>
      <span className="dp" style={{ borderColor: colour(S, p.id) }}><Mascot persona={p.persona} size={62} /></span>
      <div className="info"><b>{p.name}{me && ' (you)'}</b><span className="alias">{p.persona?.name}</span>
        {n.budget ? <div className="cash"><i style={{ width: `${Math.max(8, (n.budget / max) * 100)}%`, background: colour(S, p.id) }} /><b>{rs(n.budget)}</b></div> : <p className="hint">No budget yet</p>}
        <div className="tags">
          {n.diet ? <span><VegMark veg={n.diet !== 'nonveg'} />{DIETS[n.diet]}</span> : <span className="ask">Diet?</span>}
          {foods.map((f) => <span className="food" key={f}>{f}</span>)}
          {n.protein && <span>high protein</span>}{n.wishes.map((w) => <span key={w}>{WISHES[w].toLowerCase()}</span>)}
          {n.avoid.map((a) => <span className="no" key={a}>no {CRAVINGS[a].toLowerCase()}</span>)}{n.mode !== 'either' && <span>{MODES[n.mode].toLowerCase()}</span>}
        </div>
        {!p.online && <p className="hint">Offline <button className="link" aria-label={`Remove ${p.name}`} onClick={onRemove}>Remove</button></p>}
      </div>
    </li>
  );
}

/** Always-visible summary on small screens, where the sidebar is a drawer. */
export function Pulse({ onOpen }) {
  const { S } = useRoom(), m = S.mood;
  return <button className={'pulse ' + (m?.level ?? 'idle')} onClick={onOpen} aria-label="Open the squad and group meter">
    <span className="faces">{S.people.slice(0, 5).map((p) => <Mascot key={p.id} persona={p.persona} size={34} />)}</span>
    <span className="txt"><b>{m ? MOOD[m.level] : S.name}</b><small>{m?.pool ? `${rs(m.pool)} pooled, ${m.fits} places fit` : 'Tap to see everyone’s picks'}</small></span>
    <span className="mini"><i style={{ width: `${m ? Math.max(6, m.score) : 0}%` }} /></span></button>;
}

export const ChatIcon = ({ app }) => app === 'telegram'
  ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 11.5L21 4l-3 16-6-4.5-3 3v-5l8-7-10 6.500Z" fill="currentColor" /></svg>
  : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.7 13.600L3 21l4.6-1.200A9 9 0 1 0 12 3Z" fill="none" stroke="currentColor" strokeWidth="2.2" /><path d="M8 10.500h8M8 14h5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>;
export function AppLinks() {
  const [telegram, setTelegram] = useState(null);
  useEffect(() => { fetch('/api/links').then((r) => r.json()).then((d) => setTelegram(d.telegram)).catch(() => {}); }, []);
  return <div className="applinks">
    <Link className="app wa" href="/try?app=whatsapp" target="_blank"><ChatIcon app="whatsapp" />Try it on WhatsApp</Link>
    {telegram ? <a className="app tg" href={telegram} target="_blank" rel="noopener noreferrer"><ChatIcon app="telegram" />Add to Telegram</a>
      : <Link className="app tg" href="/try?app=telegram" target="_blank"><ChatIcon app="telegram" />Try it on Telegram</Link>}
  </div>;
}
