'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRoom } from './RoomProvider';
import { Avatar, Brand, QR, VegMark } from './Bits';
import Dish from './Dish';
import Link from 'next/link';
import Picks from './Picks';
import Mascot from './Mascot';
import News, { DealCard } from './News';
import Squad, { AppLinks, Pulse } from './Squad';
import { PlanCard, ProposalCards } from './Cards';
import { AGENTS, rs } from '@/lib/constants';

export default function Room() {
  const { S, code, created, messages, send, offline } = useRoom();
  const [sheet, setSheet] = useState(null), [tab, setTab] = useState('picks'), hits = S.news.filter((n) => n.for.length).length, [inviting, setInviting] = useState(created && !messages.some((m) => m.kind === 'chat')), [text, setText] = useState('');
  const submit = (e) => { e.preventDefault(); const t = text.trim(); if (t && send({ type: 'chat', text: t })) setText(''); };
  const done = S.people.filter((p) => p.ready).length;

  return (
    <div className="room">
      <header className="top"><Link href="/" className="home-link"><Brand /></Link><nav className="quick"><Link href="/channels" target="_blank">Channels</Link><Link href="/try" target="_blank">WhatsApp and Telegram</Link></nav><p className="code">Room <b>{code}</b></p><button className="black" onClick={() => setInviting(true)}>Invite</button></header>
      {offline && <p className="offline" role="status">Connection lost. Reconnecting…</p>}
      <aside className={'side left' + (sheet === 'squad' ? ' open' : '')} aria-label="The squad and group meter" onKeyDown={(e) => { if (e.key === 'Escape') setSheet(null); }}><Squad onClose={() => setSheet(null)} /></aside>
      <section className="chat">
        <Pulse onOpen={() => setSheet('squad')} />
        <ChatBar />
        <Log />
        <NextMeal />
        <form className="composer" onSubmit={submit}>
          <button type="button" className="btn quiet only-small" onClick={() => { setTab('picks'); setSheet('picks'); }}>My picks</button>
          <MentionInput value={text} onChange={setText} />
          <button className="btn">Send</button>
        </form>
      </section>
      {sheet && <div className="shade" onClick={() => setSheet(null)} />}
      <aside className={'side right' + (sheet === 'picks' ? ' open' : '')} aria-label="Your picks and restaurant news" onKeyDown={(e) => { if (e.key === 'Escape') setSheet(null); }}>
        <div className="tabs" role="group" aria-label="Show"><button aria-pressed={tab === 'picks'} onClick={() => setTab('picks')}>My picks</button><button aria-pressed={tab === 'news'} onClick={() => setTab('news')}>Restaurant news{hits > 0 && <b className="count" aria-label={`${hits} for your group`}>{hits}</b>}</button></div>
        {tab === 'news' ? <News onDone={() => setSheet(null)} /> : <><Picks onDone={() => setSheet(null)} />
        <section>
          <h2>{done} of {S.people.length} ready</h2>
          {!S.plan && done > 0 && <button className="btn quiet full" onClick={() => { send({ type: 'find' }); setSheet(null); }}>{S.proposal ? 'Search again' : done < S.people.length ? 'Find food without waiting' : 'Find food'}</button>}
        </section>
        <section>
          <h2>Agents</h2>
          <p className="hint">{S.model ? (S.cloud ? `Running on ${S.model}. Some messages and picks are sent to Google.` : `Running on ${S.model}, on the host’s computer`) : S.cloud ? 'Basic mode for now. Everything still works.' : 'Basic mode. Start Ollama on the host’s computer for Gemma.'}</p>
          <ul className="agents">{S.crew.map((c) => <li key={c.id} className={c.busy ? 'busy' : ''}><div><b>{c.name}</b><small>{c.does}</small></div><span>{c.busy ? 'Working' : c.ms != null ? `${(c.ms / 1000).toFixed(1)}s` : ''}</span></li>)}</ul>
        </section></>}
      </aside>
      {inviting && <Invite onClose={() => setInviting(false)} />}
    </div>
  );
}

// ---------- @ mentions ----------
/** "@" opens a short list: names for the bot, and friends. Any other @name works for the bot too. */
function MentionInput({ value, onChange }) {
  const { S } = useRoom(), ref = useRef(null), [spot, setAt] = useState(null), [pick, setPick] = useState(0), caret = useRef(null);
  const at = spot && value.startsWith('@' + spot.q, spot.from) ? spot : null; // gone once the message is sent
  useLayoutEffect(() => { if (caret.current === null) return; ref.current.focus(); ref.current.setSelectionRange(caret.current, caret.current); caret.current = null; }, [value]);
  const look = (el) => { const m = el.value.slice(0, el.selectionStart).match(/(?:^|\s)@([\p{L}\p{M}\p{N}_]*)$/u); setAt(m ? { from: el.selectionStart - m[1].length - 1, q: m[1] } : null); setPick(0); };
  const q = at?.q.toLowerCase() ?? '', friends = S.people.filter((p) => p.id !== S.me.id);
  const bots = [S.nick, 'Chotu', 'BhukkadBaba', 'RajuChef'].filter((n, i, all) => n && all.findIndex((x) => x?.toLowerCase() === n.toLowerCase()) === i).filter((n) => n.toLowerCase().startsWith(q)).slice(0, 3);
  if (q && !bots.length && !friends.some((p) => p.name.toLowerCase().startsWith(q))) bots.push(at.q);
  const items = at ? [...bots.map((n) => ({ id: 'b' + n, name: n, note: 'Ask the bot' })), ...friends.filter((p) => p.name.toLowerCase().startsWith(q) || p.persona.name.toLowerCase().startsWith(q)).slice(0, 4).map((p) => ({ id: p.id, name: p.name, note: p.persona.name, persona: p.persona }))] : [];
  const put = (it) => {
    const end = at.from + 1 + at.q.length, head = `${value.slice(0, at.from)}@${it.name} `; caret.current = head.length; onChange(head + value.slice(end).trimStart()); setAt(null);
  };
  const onKey = (e) => {
    if (!items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setPick((pick + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length); }
    else if (e.key === 'Tab' || (e.key === 'Enter' && at.q !== items[pick].name)) { e.preventDefault(); put(items[pick]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setAt(null); }
  };
  return (
    <div className="mention-box">
      {items.length > 0 && <ul role="listbox" id="mention-list" aria-label="Mention">{items.map((it, i) => <li key={it.id} id={'mention-' + i} role="option" aria-selected={i === pick} onMouseDown={(e) => { e.preventDefault(); put(it); }}>{it.persona ? <Mascot persona={it.persona} size={34} /> : <Bot />}<b>@{it.name}</b><small>{it.note}</small></li>)}</ul>}
      <input ref={ref} value={value} onChange={(e) => { onChange(e.target.value); look(e.target); }} onKeyDown={onKey} onClick={(e) => look(e.target)} onBlur={() => setAt(null)} maxLength={500} autoComplete="off" aria-label="Message" role="combobox" aria-expanded={items.length > 0} aria-controls="mention-list" aria-activedescendant={items.length ? 'mention-' + pick : undefined} placeholder="Say what you want, or @anyname to ask the bot" />
    </div>
  );
}
const Said = ({ text }) => text.split(/((?:^|(?<=\s))@[\p{L}\p{M}\p{N}_-]+)/gu).map((p, i) => (i % 2 ? <b className="at" key={i}>{p}</b> : p));

// ---------- chat ----------
function Log() {
  const { S, messages, earlier } = useRoom();
  const box = useRef(null), [typed, setTyped] = useState(() => new Set());
  // Bot messages are written out one at a time, in order. Later ones wait their turn.
  const queue = messages.filter((m) => m.kind === 'bot' && (m.fresh || m.streaming) && !typed.has(m.id));
  const writing = queue[0]?.id, waiting = new Set(queue.slice(1).map((m) => m.id));
  const last = messages.at(-1);
  // A card shows once, on the newest message about it, so a card sent again moves to the bottom.
  const liveId = messages.findLast((m) => (m.proposal && m.proposal === S.proposal?.id && !S.plan) || (m.plan && m.plan === S.plan?.id))?.id;

  const toEnd = useCallback((force) => {
    const l = box.current; if (l && (force || l.scrollHeight - l.scrollTop - l.clientHeight < 260)) l.scrollTop = l.scrollHeight;
  }, []);
  const topOf = useCallback((id) => {
    const l = box.current, el = l?.querySelector(`[data-id="${id}"]`);
    if (el) l.scrollTop += el.getBoundingClientRect().top - l.getBoundingClientRect().top - 14;
  }, []);
  const finish = useCallback((m) => {
    setTyped((s) => new Set(s).add(m.id));
    requestAnimationFrame(() => (m.proposal || m.plan ? topOf(m.id) : toEnd()));
  }, [toEnd, topOf]);

  useEffect(() => { const live = messages.findLast((m) => (m.proposal && m.proposal === S.proposal?.id) || (m.plan && m.plan === S.plan?.id)); if (live) topOf(live.id); else toEnd(true); }, []); // where you left off
  useEffect(() => { if (last) toEnd(last.from === S.me.id); }, [last?.id]);

  // The dots step aside once the Host's own words start arriving.
  const streaming = messages.some((m) => m.streaming), busy = S.crew.filter((c) => c.busy && !(streaming && c.id === 'host'));
  useEffect(() => { if (busy.length) toEnd(); }, [busy.length, toEnd]);

  return (
    <div className="log" ref={box} role="log" aria-label="Group chat" tabIndex={0}>
      {!earlier.length && !messages.length && <p className="note">No messages here. New ones are saved as they come in.</p>}
      {earlier.map((m) => <Past key={'e' + m.id} m={m} />)}
      {earlier.length > 0 && <p className="note">Saved chat from this browser ends here</p>}
      {messages.map((m) => {
        if (waiting.has(m.id)) return null;
        if (m.kind === 'note') return <p className="note" key={m.id}>{m.text}</p>;
        if (m.kind === 'chat' && m.from === S.me.id) return <div className="msg mine" key={m.id}><div className="text"><Said text={m.text} /></div></div>;
        if (m.kind === 'chat') return <div className="msg" key={m.id}><Face id={m.from} person={m} /><div className="who">{m.name} <Alias id={m.from} /></div><div className="text"><Said text={m.text} /></div></div>;
        return <BotMessage key={m.id} m={m} live={m.id === liveId} writing={writing === m.id} rate={queue.length} onStep={toEnd} onDone={finish} />;
      })}
      {busy.length > 0 && <div className="msg"><Bot /><div className="who">{busy.map((c) => c.name).join(' and ')}</div><div className="text dots" aria-label="Working"><i /><i /><i /></div></div>}
    </div>
  );
}
function Face({ id, person }) { const { S } = useRoom(), p = S.people.find((x) => x.id === id)?.persona; return p ? <Mascot persona={p} size={42} className="face" /> : <Avatar person={person} />; }
function Alias({ id }) { const { S } = useRoom(), p = S.people.find((x) => x.id === id)?.persona; return p ? <small>{p.name}</small> : null; }
function ChatBar() {
  const { messages, earlier, clearChat } = useRoom();
  return <div className="chatbar"><span>Saved in this browser</span><button className="link" disabled={!messages.length && !earlier.length} onClick={() => { if (confirm('Clear this chat for you? Your friends keep theirs. An open vote or order stays.')) clearChat(); }}>Clear chat</button></div>;
}
/** A message from the saved copy: just the words, no cards or buttons. */
function Past({ m }) {
  if (m.kind === 'note') return <p className="note">{m.text}</p>;
  if (m.mine) return <div className="msg mine"><div className="text"><Said text={m.text} /></div></div>;
  const bot = m.kind === 'bot';
  return <div className="msg">{bot ? <Bot /> : <Avatar person={m} />}<div className="who">{bot ? m.nick ?? AGENTS[m.agent] ?? 'SplitCheck' : m.name}</div><div className="text">{m.mention && <><span className="mention">@{m.mention.name}</span> </>}<Said text={m.text} /></div></div>;
}
const Bot = () => <img className="bot" src="/icon.svg" alt="" width="36" height="36" />;

function BotMessage({ m, live, writing, rate, onStep, onDone }) {
  const { S, send } = useRoom();
  const cards = !writing && live, me = m.mention?.id === S.me.id;
  return (
    <div className={'msg' + (cards ? ' full' : '') + (m.to ? ' private' : '')} data-id={m.id}>
      <Bot />
      <div className="who">{m.nick ?? AGENTS[m.agent] ?? 'SplitCheck'}{m.to && ', only you can see this'}</div>
      <div className="text">{m.mention && <><span className={'mention' + (me ? ' me' : '')}>@{m.mention.name}</span> </>}
        {writing ? <Typed m={m} rate={rate} onStep={onStep} onDone={onDone} /> : m.text}</div>
      {!writing && m.deal && <div className="extra"><DealCard deal={m.deal} /></div>}
      {!writing && m.dishes?.length > 0 && <div className="extra"><Dishes dishes={m.dishes} /></div>}
      {!writing && m.raise && S.me.needs.budget < m.raise && !S.plan && <div className="extra"><button className="btn" onClick={() => send({ type: 'needs', needs: { budget: m.raise } })}>Raise my cap to {rs(m.raise)}</button></div>}
      {cards && <div className={'extra' + (m.plan ? ' plan-box' : '')}>{m.proposal ? <ProposalCards /> : <PlanCard />}</div>}
    </div>
  );
}

/** The dishes a question was about: what, where, how much, and a button to check that place for everyone. */
function Dishes({ dishes }) {
  const { S, send } = useRoom();
  return <ul className="dishlist">{dishes.map((d) => <li key={d.place + d.id}><Dish kind={d.art} /><div><span><VegMark veg={d.veg} /> {d.name}</span><small>{d.at}</small></div><b>{rs(d.price)}</b>
    <button className="btn quiet" disabled={!!S.plan?.ref} onClick={() => send({ type: 'try', id: d.place })}>Check for the group</button></li>)}</ul>;
}

/** Once the meal is done and everyone has paid back, the next one starts here, under the chat. */
function NextMeal() {
  const { S, send } = useRoom(), p = S.plan;
  if (!p?.ref || !p.payer || !p.people.some((x) => x.id === S.me.id)) return null;
  const order = p.option.kind === 'order';
  if ((order && p.track?.stage !== 4) || !p.split.every((s) => s.id === p.payer.id || p.paid[s.id])) return null;
  return <div className="nextbar" role="status"><span>{order ? 'Delivered' : 'Done'} and all settled.</span><button className="btn" onClick={() => send({ type: 'fresh' })}>Plan the next meal</button></div>;
}

/** Writes text out at reading speed. If it's still coming from the model, the end just keeps moving. */
function Typed({ m, rate, onStep, onDone }) {
  const [shown, setShown] = useState(''), now = useRef({});
  now.current = { m, rate, onDone, onStep };
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let n = 0, text = '', last = performance.now();
    const t = setInterval(() => {
      const { m, rate, onDone, onStep } = now.current, at = performance.now();
      if (!m.text.startsWith(text.slice(0, n))) n = 0; // replaced after a failed check
      text = m.text; n = calm ? text.length : Math.min(text.length, n + ((at - last) / 1000) * 95 * Math.max(1, rate)); last = at;
      setShown(text.slice(0, Math.floor(n))); onStep();
      if (n >= text.length && !m.streaming) { clearInterval(t); onDone(m); }
    }, 30);
    return () => clearInterval(t);
  }, []);
  return <>{shown}<span className="caret" /></>;
}

// ---------- invite ----------
function Invite({ onClose }) {
  const { code, created, shareHost, say } = useRoom();
  const ref = useRef(null), [copied, setCopied] = useState(false);
  const link = `${shareHost ?? location.origin}/r/${code}`;
  useEffect(() => { ref.current.showModal(); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); } catch { // plain http on the local network has no clipboard
      const t = document.createElement('textarea'); t.value = link; t.style.cssText = 'position:fixed;opacity:0'; ref.current.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    setCopied(true); say('Link copied');
  };
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }} aria-label="Invite friends">
      <h2>{created ? 'Your room is ready' : 'Invite friends'}</h2><p className="big">{code}</p><p>Scan to join, or share the link. No login needed.</p><QR text={link} />
      <a className="btn full" target="_blank" rel="noopener noreferrer" href={'https://wa.me/?text=' + encodeURIComponent(`Let’s decide food here: ${link}`)}>Share on WhatsApp</a>
      <button className="btn quiet full" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>
      <div className="in-apps"><p className="hint">Or use the agent inside your own group</p><AppLinks /></div>
      <button className="link" onClick={() => ref.current.close()}>{created ? 'Go to the room' : 'Close'}</button>
    </dialog>
  );
}
