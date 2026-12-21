'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AppLinks } from './Squad';
import { SavedGroups } from './Saved';
import { ago, ask } from '@/lib/channels';
import { useRoom } from './RoomProvider';
import { Arrow, Brand, Crowd, Offer, QR, Rating } from './Bits';
import Dish from './Dish';
import { CRAVINGS, CRAVING_ART, rs } from '@/lib/constants';
import { store } from '@/lib/store';

const STARTS = [
  { mode: 'order', title: 'Order in', sub: 'One cart for everyone', deal: 'Best coupon applied', art: 'biryani' },
  { mode: 'out', title: 'Go out', sub: 'A table you can all afford', deal: 'Up to 40% off', art: 'pizza' },
  { mode: 'either', title: 'Can’t decide', sub: 'Let the group vote', deal: 'Compare both', art: 'burger' },
];

export default function Home({ invited = '' }) {
  const { create, join, error, fail } = useRoom();
  const [name, setName] = useState(''), [code, setCode] = useState(invited);
  const nameRef = useRef(null), codeRef = useRef(null);
  const [outlets, setOutlets] = useState(null), [tab, setTab] = useState('order'), [posts, setPosts] = useState([]);

  useEffect(() => { setName(store.get('name') ?? ''); }, []);
  useEffect(() => {
    let on = true;
    const load = () => fetch('/api/outlets').then((r) => r.json()).then((d) => on && setOutlets(d)).catch(() => {}).then(() => ask('/api/channels')).then((l) => on && setPosts(l.filter((c) => c.posts.length))).catch(() => {});
    load(); const t = setInterval(load, 30000);
    return () => { on = false; clearInterval(t); };
  }, []);

  const named = () => {
    if (name.trim()) return true;
    fail('Enter your name first, so friends know it’s you.'); nameRef.current.focus(); window.scrollTo({ top: 0 }); return false;
  };
  const start = (preset) => { if (named()) create(name.trim(), preset); };
  const onJoin = () => {
    if (!named()) return;
    if (!code.trim()) { fail('Enter the room code your friend shared.'); codeRef.current.focus(); return; }
    join(name.trim(), code);
  };

  return (
    <div className="home">
      <div className="hero">
        <Dish kind="thali" className="side left" /><Dish kind="pizza" className="side right" />
        <header className="bar">
          <Brand />
          <nav><Link className="plain" href="/channels">Channels</Link><Link className="plain" href="/try">WhatsApp and Telegram</Link><button className="ghost" onClick={() => codeRef.current.focus()}>Join a room</button><button className="black" onClick={() => start(null)}>Create a room</button></nav>
        </header>
        <main>
          <h1>{invited ? 'Your friends are picking food. Jump in!' : 'Order in or go out. Decide dinner together!'}</h1>
          <form className="search" onSubmit={(e) => { e.preventDefault(); if (invited) onJoin(); else start(null); }} noValidate>
            <label className="box"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.500" fill="#ff5200" /><path d="M3.500 21c.6-5 4-7.500 8.500-7.500s7.900 2.500 8.500 7.500z" fill="#ff5200" /></svg>
              <span className="hide">Your name</span><input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={24} autoComplete="given-name" placeholder="Enter your name" name="name" /></label>
            {!invited && <><button className="black create">Create a room</button><span className="or">or</span></>}
            <div className="box"><label className="hide" htmlFor="code">Room code</label>
              <input id="code" ref={codeRef} className={code ? 'code-in' : ''} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Enter room code" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onJoin(); } }} />
              <button type={invited ? 'submit' : 'button'} className="btn" onClick={invited ? undefined : onJoin}>Join</button></div>
          </form>
          <p className="problem" role="alert">{error}</p>
          {invited && <SavedGroups code={invited} />}
          <ul className="starts">
            {STARTS.map((s) => (
              <li key={s.mode}><button onClick={() => start(s.mode === 'either' ? null : { mode: s.mode })} aria-label={`${s.title}: start a room`}>
                <b>{s.title}</b><span>{s.sub}</span><em>{s.deal}</em><i className="go"><Arrow /></i><Dish kind={s.art} />
              </button></li>
            ))}
          </ul>
        </main>
      </div>

      {!invited && <SavedGroups />}

      <Shelf title="Start with a craving" className="cravings">
        {Object.entries(CRAVINGS).map(([id, label]) => (
          <li key={id}><button onClick={() => start({ cravings: [id] })} aria-label={`Start a room craving ${label}`}><Dish kind={CRAVING_ART[id]} tilt /><span>{label}</span></button></li>
        ))}
      </Shelf>

      <Shelf id="outlets" title="Who’s busy right now" className="outlets" resetOn={tab}
        tools={<div className="tabs" role="group" aria-label="Type">{[['order', 'Delivery'], ['dineout', 'Dineout']].map(([k, t]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{t}</button>)}</div>}>
        {outlets ? outlets[tab].map((o) => <li key={o.id}><OutletCard o={o} /></li>) : [0, 1, 2].map((i) => <li key={i}><div className="place blank" /></li>)}
      </Shelf>

      {posts.length > 0 && <Shelf title="Fresh from restaurants" className="outlets fresh" tools={<Link className="link" href="/channels">All channels</Link>}>
        {posts.map((c) => <li key={c.id}><Link className="place note-card" href={`/channels/${c.id}`}><span className="from"><Dish kind={c.art} tilt /><b>{c.name}</b><small>{ago(c.posts[0].at)}</small></span><strong>{c.posts[0].title}</strong><p className="hint">{c.posts[0].text}</p></Link></li>)}
      </Shelf>}

      <section className="apps-band"><div><h2>Already have a group chat? Use it there.</h2><p>The same agent works inside WhatsApp and Telegram. It reads the chat, takes votes by number and splits the bill, with no new app to open.</p></div><AppLinks /></section>

      {outlets?.phoneUrl && (
        <section className="phone"><div>
          <Brand /><h2>Bring the whole group</h2><p>On the same Wi-Fi? Scan this to open SplitCheck on a phone. No app, no login.</p>
        </div><div className="handset"><QR text={outlets.phoneUrl} /></div></section>
      )}
      <DemoVideo />
      <Survey />
      <footer>Concept prototype for a case competition, using sample restaurants and simulated crowds. Not an official Swiggy product.</footer>
    </div>
  );
}

/** The demo video. Laptops get the wide cut, phones the 4:5 cut; each loads only when played. */
function DemoVideo() {
  return (
    <section className="demo" aria-labelledby="demo-title">
      <div className="head"><h2 id="demo-title">See SplitCheck in action</h2><p className="hint">A group plans two meals: Hinglish chat, crowd-aware picks, a shared table and a fair UPI split. 1 min 43 s.</p></div>
      <video className="wide" controls playsInline preload="none" poster="/video/splitcheck-demo-laptop.jpg" width="1600" height="900">
        <source src="/video/splitcheck-demo-laptop.mp4" type="video/mp4" />
      </video>
      <video className="tall" controls playsInline preload="none" poster="/video/splitcheck-demo-phone.jpg" width="720" height="900">
        <source src="/video/splitcheck-demo-phone.mp4" type="video/mp4" />
      </video>
    </section>
  );
}

function Shelf({ title, children, className, tools, id, resetOn }) {
  const ref = useRef(null), [edge, setEdge] = useState([true, false]);
  const look = () => { const l = ref.current; if (l) setEdge([l.scrollLeft < 8, l.scrollLeft + l.clientWidth > l.scrollWidth - 8]); };
  useEffect(() => { ref.current.scrollLeft = 0; look(); addEventListener('resize', look); return () => removeEventListener('resize', look); }, [resetOn, children?.length]);
  const move = (d) => ref.current.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return (
    <section className={'shelf ' + className} id={id}>
      <div className="head"><h2>{title}</h2>{tools}<div className="arrows">
        <button onClick={() => move(-1)} disabled={edge[0]} aria-label="Scroll back"><Arrow back /></button><button onClick={() => move(1)} disabled={edge[1]} aria-label="Scroll on"><Arrow /></button></div></div>
      <ul ref={ref} onScroll={look}>{children}</ul>
    </section>
  );
}

function OutletCard({ o }) {
  const r = o.restaurant, order = o.kind === 'order';
  return (
    <article className="place">
      <Photo o={o} />
      <div className="body">
        <div className="pair"><span>{r.cuisines.join(' • ')}</span><span>{order ? `From ${rs(o.from)}` : `${rs(r.costForTwo)} for two`}</span></div>
        <div className="pair"><span>{order ? 'Delivery' : 'Table booking'}</span><span>{order ? `${r.eta} mins` : `${r.km.toFixed(1)} km`}</span></div>
        <Offer>{order ? `${o.deal.pct}% off up to ${rs(o.deal.cap)}` : `Flat ${r.offPct}% off the bill`}</Offer>
        <Crowd option={o} />
      </div>
    </article>
  );
}

export function Photo({ o, badge }) {
  const r = o.restaurant;
  return (
    <div className={'photo ' + (o.kind === 'dineout' ? 'out' : 'in')}>
      <Dish kind={r.art} />{badge && <span className="badge">{badge}</span>}
      <div className="name"><h3>{r.name}</h3><Rating value={r.rating} /></div>
    </div>
  );
}

const SHEET = 'https://docs.google.com/spreadsheets/d/1O_cDb23SGofcqY16fz4uSyl0fDB0sFVOBE_ORdGXcEI/edit?gid=2062136086#gid=2062136086';
const FORM = 'https://docs.google.com/forms/d/e/1FAIpQLScgWB4ahrysjck1_FsHAs4pfIjHnZdabJbjIfWkTGMonIY4_Q/viewform';

/** Our campus survey: headline results and links to the form and the raw responses. */
function Survey() {
  const students = [
    ['67%', 'dropped a group food plan in the last two weeks and ate alone, went to the mess or skipped the meal'],
    ['53%', 'spend 15 minutes or more in the group chat just agreeing where to eat'],
    ['67%', 'won\u2019t install a new app for it unless a friend sends a link, or would rather stay on WhatsApp or Telegram'],
    ['51%', 'would switch to a faster outlet or a Dineout slot if they knew a kitchen was overloaded'],
  ];
  const outlets = [
    ['71%', 'reject, delay or miss orders at least a few times a week during peak hours'],
    ['43%', 'say their rush comes in sudden spikes, around college events or a bad mess menu'],
  ];
  const list = (rows) => (
    <ul>{rows.map(([n, t]) => <li key={t}><b>{n}</b><span>{t}</span></li>)}</ul>
  );
  return (
    <section className="survey" aria-labelledby="survey-title">
      <div className="head">
        <h2 id="survey-title">We asked 172 people on campus first</h2>
        <p className="hint">135 students and hostelers and 37 outlet owners around MUJ answered our 90-second survey before we built SplitCheck.</p>
      </div>
      <div className="cols">
        <div><h3>Students</h3>{list(students)}</div>
        <div><h3>Outlet owners</h3>{list(outlets)}</div>
      </div>
      <p className="survey-note">Percentages are of the people who answered each question.</p>
      <div className="links">
        <a className="btn" href={SHEET} target="_blank" rel="noopener noreferrer">See all responses</a>
        <a className="btn quiet" href={FORM} target="_blank" rel="noopener noreferrer">Open the survey</a>
      </div>
    </section>
  );
}
