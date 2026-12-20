'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Site from './Site';
import Dish from './Dish';
import { Follow } from './News';
import { CRAVINGS } from '@/lib/constants';
import { ago, ask, keepKey, keyFor, whoAmI } from '@/lib/channels';

export default function ChannelList() {
  const [list, setList] = useState(null), [making, setMaking] = useState(false), [tab, setTab] = useState('all');
  useEffect(() => { const load = () => ask(`/api/channels?who=${whoAmI()}`).then(setList).catch(() => {}); load(); const t = setInterval(load, 8000); return () => clearInterval(t); }, []);
  const shown = list?.filter((c) => tab === 'all' || (tab === 'following' ? c.following : keyFor(c.id)));
  return (
    <Site><div className="intro"><div><h1>Restaurant channels</h1><p>Restaurants post offers and new dishes here. The bot brings a post into your group chat when it suits someone’s taste.</p></div>
      <button className="btn" onClick={() => setMaking(!making)}>{making ? 'Cancel' : 'Create a channel'}</button></div>
      {making && <Create />}
      <div className="tabs" role="group" aria-label="Show">{[['all', 'All'], ['following', 'Following'], ['mine', 'My channels']].map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>
      {shown?.length === 0 && <p className="empty">{tab === 'mine' ? 'You haven’t created a channel yet.' : 'Follow a channel to see it here.'}</p>}
      <ul className="channels">{shown?.map((c) => (
        <li key={c.id}><Dish kind={c.art} tilt /><div><h3><Link href={`/channels/${c.id}`}>{c.name}</Link></h3><p className="hint">{c.cuisines.join(', ')}. {c.followers} follower{c.followers === 1 ? '' : 's'}{c.sample ? '. Sample' : '. Not verified'}</p>
          {c.posts[0] && <p className="what">{c.posts[0].title} <small>{ago(c.posts[0].at)}</small></p>}</div>
          <Follow id={c.id} channel={c} onChange={(n) => setList((l) => l.map((x) => (x.id === n.id ? n : x)))} /></li>
      ))}</ul></Site>
  );
}

function Create() {
  const router = useRouter(), [f, setF] = useState({ name: '', about: '', cuisine: 'rolls' }), [menu, setMenu] = useState([{ name: '', price: '', type: 'veg' }, { name: '', price: '', type: 'nonveg' }]), [error, setError] = useState('');
  const dish = (i, p) => setMenu(menu.map((d, k) => (k === i ? { ...d, ...p } : d)));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try { const { id, key } = await ask('/api/channels', { ...f, menu: menu.filter((d) => d.name.trim()) }); keepKey(id, key); router.push(`/channels/${id}`); } catch (x) { setError(x.message); }
  };
  return (
    <form className="panel" onSubmit={submit}><h2>Create a channel</h2><p className="hint">Use this for your own restaurant, or a made-up one for a demo. Its dishes join the menu search, so the agents can suggest and order them.</p>
      <div className="two"><label>Restaurant name<input value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label>Known for<select value={f.cuisine} onChange={(e) => setF({ ...f, cuisine: e.target.value })}>{Object.entries(CRAVINGS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label></div>
      <label>One line about it<input value={f.about} maxLength={90} onChange={(e) => setF({ ...f, about: e.target.value })} /></label>
      <fieldset><legend>Menu</legend>{menu.map((d, i) => <div className="dishrow" key={i}><input aria-label={`Dish ${i + 1} name`} placeholder="Dish" maxLength={50} value={d.name} onChange={(e) => dish(i, { name: e.target.value })} /><input aria-label={`Dish ${i + 1} price`} placeholder="₹ price" inputMode="numeric" value={d.price} onChange={(e) => dish(i, { price: e.target.value.replace(/\D/g, '') })} />
        <select aria-label={`Dish ${i + 1} type`} value={d.type} onChange={(e) => dish(i, { type: e.target.value })}><option value="veg">Veg</option><option value="nonveg">Non-veg</option><option value="jain">Jain</option></select></div>)}
        {menu.length < 30 && <button type="button" className="link" onClick={() => setMenu([...menu, { name: '', price: '', type: 'veg' }])}>Add another dish</button>}</fieldset>
      <p className="err" role="alert">{error}</p><button className="btn">Create channel</button></form>
  );
}
