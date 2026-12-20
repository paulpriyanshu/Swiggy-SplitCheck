'use client';
import { useCallback, useEffect, useState } from 'react';
import Site from './Site';
import Dish from './Dish';
import { VegMark } from './Bits';
import { Follow } from './News';
import { ago, ask, keyFor, whoAmI } from '@/lib/channels';
import { rs } from '@/lib/constants';

const KIND = { deal: 'Offer', menu: 'New dish', news: 'News' };
export default function Channel({ id }) {
  const [c, setC] = useState(null), [error, setError] = useState(''), [key, setKey] = useState(null);
  const load = useCallback(() => ask(`/api/channels/${id}?who=${whoAmI()}`).then(setC).catch((e) => setError(e.message)), [id]);
  useEffect(() => { setKey(keyFor(id)); load(); const t = setInterval(load, 6000); return () => clearInterval(t); }, [id, load]);
  if (!c) return <Site><p className="empty">{error || 'Opening the channel…'}</p></Site>;
  return (
    <Site><div className="cover"><Dish kind={c.art} /><div><h1>{c.name}</h1><p>{c.about}</p><p className="hint">{c.cuisines.join(', ')}. {c.followers} follower{c.followers === 1 ? '' : 's'}{c.sample ? '. Sample restaurant' : '. Not verified'}</p></div><Follow id={id} channel={c} onChange={setC} /></div>
      {key && <Compose id={id} ownerKey={key} onPosted={load} />}
      <div className="cols"><section><h2>Posts</h2>{!c.posts.length && <p className="empty">No posts yet.</p>}
        <ul className="feed">{c.posts.map((p) => <li key={p.id} className={p.kind}><p className="what"><em>{KIND[p.kind]}</em>{p.title}</p>{p.text && <p>{p.text}</p>}<p className="hint">{ago(p.at)}{p.code && <>. Code <b>{p.code}</b></>}</p></li>)}</ul></section>
        {c.menu && <section><h2>Menu</h2><ul className="menu">{c.menu.map((d) => <li key={d.id}><VegMark veg={d.veg} /><span>{d.name}</span><b>{rs(d.price)}</b></li>)}</ul></section>}</div></Site>
  );
}

function Compose({ id, ownerKey, onPosted }) {
  const blank = { title: '', text: '', pct: '30', cap: '100', min: '199', name: '', price: '', type: 'veg' };
  const [kind, setKind] = useState('deal'), [f, setF] = useState(blank), [note, setNote] = useState({});
  const on = (k) => ({ value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  const submit = async (e) => {
    e.preventDefault(); setNote({});
    try { const { reached } = await ask(`/api/channels/${id}`, { key: ownerKey, kind, ...f, dish: { name: f.name, price: f.price, type: f.type } }); setF(blank); setNote({ ok: `Broadcast to ${reached} open group${reached === 1 ? '' : 's'}.` }); onPosted(); } catch (x) { setNote({ bad: x.message }); }
  };
  return (
    <form className="panel" onSubmit={submit}><div className="row"><h2>Broadcast</h2><div className="tabs" role="group" aria-label="Post type">{Object.entries(KIND).map(([k, t]) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{t}</button>)}</div></div>
      {kind === 'deal' && <div className="three"><label>Discount %<input inputMode="numeric" {...on('pct')} /></label><label>Up to ₹<input inputMode="numeric" {...on('cap')} /></label><label>On orders above ₹<input inputMode="numeric" {...on('min')} /></label></div>}
      {kind === 'menu' && <div className="three"><label>Dish name<input maxLength={50} {...on('name')} /></label><label>Price ₹<input inputMode="numeric" {...on('price')} /></label><label>Type<select {...on('type')}><option value="veg">Veg</option><option value="nonveg">Non-veg</option><option value="jain">Jain</option></select></label></div>}
      {kind !== 'menu' && <label>Headline{kind === 'deal' && ' (optional)'}<input maxLength={70} {...on('title')} /></label>}
      <label>Details (optional)<input maxLength={160} {...on('text')} /></label>
      {kind === 'deal' && <p className="hint">This replaces your current offer. The agents use it right away when they work out a bill.</p>}
      <p className={note.ok ? 'good' : 'err'} role="status">{note.ok ?? note.bad}</p><button className="btn">Broadcast now</button></form>
  );
}
