'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRoom } from './RoomProvider';
import Dish from './Dish';
import { ago, ask, whoAmI } from '@/lib/channels';

const KIND = { deal: 'Offer', menu: 'New dish', news: 'News' };
const join = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

/** Restaurant news in the right sidebar. Posts that suit someone here come first. */
export default function News({ onDone }) {
  const { S, send } = useRoom(), mine = S.news.filter((n) => n.for.length), rest = S.news.filter((n) => !n.for.length);
  const row = (n) => (
    <li key={n.channel} className={'post' + (n.for.length ? ' hit' : '')}>
      <Link href={`/channels/${n.channel}`} target="_blank" className="from"><Dish kind={n.art} tilt /><b>{n.name}</b><small suppressHydrationWarning>{ago(n.at)}</small></Link>
      <p className="what"><em>{KIND[n.kind]}</em>{n.title}</p>{n.text && <p className="hint">{n.text}</p>}
      {n.for.length > 0 && <p className="suits">Suits {join(n.for)}</p>}
      {!S.plan && <button className="btn quiet" onClick={() => { send({ type: 'try', id: n.channel }); onDone(); }}>Check it for our group</button>}
    </li>
  );
  return <div className="news">
    {mine.length > 0 && <><h2>Picked for your group</h2><ul>{mine.map(row)}</ul></>}
    <h2>{mine.length ? 'More from restaurants' : 'Restaurant news'}</h2>
    {!mine.length && <p className="hint">Tell the chat what you’re craving, and matching offers move to the top.</p>}
    <ul>{rest.map(row)}</ul>
    <Link className="btn quiet full" href="/channels" target="_blank">See all channels</Link>
  </div>;
}

export function DealCard({ deal }) {
  const { S, send } = useRoom();
  return <div className="deal"><Dish kind={deal.art} tilt /><div><b>{deal.title}</b><p className="hint">{deal.text}</p>
    <div className="acts">{!S.plan && <button className="btn" onClick={() => send({ type: 'try', id: deal.channel })}>Check it for our group</button>}<Link className="link" href={`/channels/${deal.channel}`} target="_blank">See channel</Link></div></div></div>;
}

export function Follow({ id, channel, onChange }) {
  const [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { onChange(await ask(`/api/channels/${id}`, { follow: !channel.following, who: whoAmI() })); } catch { /* try again */ } setBusy(false); };
  return <button className={'btn' + (channel.following ? ' quiet' : '')} aria-pressed={channel.following} disabled={busy} onClick={go}>{channel.following ? 'Following' : 'Follow'}</button>;
}
