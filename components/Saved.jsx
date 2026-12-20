'use client';
import { useEffect, useState } from 'react';
import { useRoom } from './RoomProvider';
import Mascot from './Mascot';
import { ago } from '@/lib/channels';
import { memory } from '@/lib/memory';

/** Home page: groups this browser remembers. On an invite page, only that group. */
export function SavedGroups({ code }) {
  const { continueAs } = useRoom(), [list, setList] = useState([]);
  const load = () => setList(memory.all().filter((e) => !code || e.code === code));
  useEffect(load, [code]);
  if (!list.length) return null;
  return (
    <section className="shelf saved" aria-label="Saved groups"><div className="head"><h2>{code ? 'You’ve been here before' : 'Pick up where you left off'}</h2>
      {!code && <button className="link" onClick={() => { if (confirm('Clear every saved chat and activity from this browser?')) { memory.clear(); load(); } }}>Clear all</button>}</div>
      <ul>{list.map((e) => { const last = [...e.messages].reverse().find((m) => m.kind !== 'note'); return (
        <li key={e.code + e.token}><Mascot persona={e.persona} size={62} /><div><b>{e.group}</b><small>{e.name}, {ago(e.at).toLowerCase()}</small>{last && <p>{last.mine ? 'You: ' : last.name ? `${last.name}: ` : ''}{last.text}</p>}</div>
          <span><button className="btn" onClick={() => continueAs(e)}>Continue as {e.name}</button><button className="link" aria-label={`Delete saved chat for ${e.group}`} onClick={() => { memory.drop(e); load(); }}>Delete</button></span></li>
      ); })}</ul><p className="hint">Every chat is saved, only in this browser, until you delete it or don’t use it for 30 days.</p></section>
  );
}

/** Sidebar: what you did in this group. */
export function MyActivity() {
  const { activity, clearActivity } = useRoom(), [open, setOpen] = useState(false), shown = [...activity].reverse().slice(0, open ? undefined : 5);
  return (
    <section className="activity"><h2>Your activity</h2>
      {shown.length ? <ol>{shown.map((a, i) => <li key={a.at + '-' + i}><span>{a.text}</span><small suppressHydrationWarning>{ago(a.at)}</small></li>)}</ol> : <p className="hint">Your picks, votes and orders show up here.</p>}
      {activity.length > 5 && <button className="link" onClick={() => setOpen(!open)}>{open ? 'Show less' : `Show all ${activity.length}`}</button>}
      {activity.length > 0 && <button className="link" onClick={() => { if (confirm('Clear your activity list for this group?')) clearActivity(); }}>Clear activity</button>}
    </section>
  );
}
