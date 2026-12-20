'use client';
import { useEffect, useRef, useState } from 'react';
import Site from './Site';
import { ChatIcon } from './Squad';

const PEOPLE = { Aman: '#1763a6', Riya: '#a3245e', Kabir: '#0f7a52' };
// [who, what they say, what the bot must have said first]
const SCRIPT = [['Aman', 'veg hu, 300 tak, pizza khana hai, ghar pe'], ['Riya', 'jain, 350 max, pizza'], ['Kabir', 'chicken khaunga, 400 tak, spicy'], ['Aman', '1', /Reply with a number/], ['Riya', '1 done', /1 of 2|1 ho gaye/], ['Kabir', 'main pay karta hu kabir@okbank', /Whoever is paying/], ['Kabir', 'order kar do', /is paying/], ['Aman', 'order kahan hai?', /order placed/]];

/** A plain text chat with the real agents. No cards or buttons, because chat apps don't have ours. */
export default function TryIt() {
  const [app, setApp] = useState('whatsapp'), [log, setLog] = useState([]), [as, setAs] = useState('Aman'), [text, setText] = useState(''), [step, setStep] = useState(0), [link, setLink] = useState(null), [on, setOn] = useState(false);
  const ws = useRef(null), box = useRef(null);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('app') === 'telegram') setApp('telegram');
    fetch('/api/links').then((r) => r.json()).then((d) => setLink(d.telegram)).catch(() => {});
    // Checks in every 1.5 seconds for what the agents said. Each reply has an id, so none shows twice.
    const s = { code: null, seen: new Set(), timer: null, done: false }; ws.current = s; setLog([]);
    const add = (lines) => { const fresh = lines.filter((x) => !s.seen.has(x.id)); fresh.forEach((x) => s.seen.add(x.id)); if (fresh.length) setLog((l) => [...l, ...fresh]); };
    s.call = (d) => fetch('/api/try', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...d, code: s.code }) }).then((r) => r.json()).then((r) => { if (!s.done) add(r.lines ?? []); return r; });
    const loop = () => { if (s.done) return; s.call({ type: 'preview-poll' }).catch(() => {}).finally(() => { if (!s.done) s.timer = setTimeout(loop, 1500); }); };
    s.call({ type: 'preview' }).then((r) => { s.code = r.code; setOn(true); s.timer = setTimeout(loop, 1500); }).catch(() => setOn(false));
    return () => { s.done = true; clearTimeout(s.timer); ws.current = null; };
  }, []);
  useEffect(() => { box.current.scrollTop = box.current.scrollHeight; }, [log]);
  const say = (who, t) => { if (!t.trim() || !on) return; ws.current.call({ type: 'preview-say', as: who, text: t }).catch(() => {}); setLog((l) => [...l, { me: who, text: t }]); };
  const next = SCRIPT[step], ready = on && (!next?.[2] || log.some((m) => !m.me && next[2].test(m.text)));
  return (
    <Site><div className="try"><div className="pitch"><h1>The agent lives where you already chat</h1>
      <p>SplitCheck is an agent first, and a website second. Add it to a group on WhatsApp or Telegram, and it reads the chat, finds food, takes votes and splits the bill in plain text.</p>
      <div className="tabs" role="group" aria-label="App">{[['whatsapp', 'WhatsApp'], ['telegram', 'Telegram']].map(([k, t]) => <button key={k} aria-pressed={app === k} onClick={() => setApp(k)}>{t}</button>)}</div>
      {app === 'whatsapp' ? <><h2>WhatsApp</h2><p>This is a working preview. A real WhatsApp number needs an approved WhatsApp Business account, which a company like Swiggy already has.</p></>
        : link ? <><h2>Telegram is live</h2><p>The bot is running now. Add it to a group and start chatting.</p><a className="btn" href={link} target="_blank" rel="noopener noreferrer">Add to a Telegram group</a></>
          : <><h2>Telegram</h2><p>This is a working preview. The real bot is already built, and needs a few settings:</p><ol><li>In Telegram, message <b>@BotFather</b>, send <b>/newbot</b> and copy the token.</li><li>Send <b>/setprivacy</b> and choose Disable, so the bot can read group messages.</li><li>Add <code>TELEGRAM_BOT_TOKEN</code> and <code>TELEGRAM_WEBHOOK_SECRET</code> to the host’s settings, then run <code>npm run telegram -- https://your.app</code></li></ol></>}
      <p className="hint">You play all three friends here. The answers come from the same agents as the website.</p></div>
      <div className={'phone-chat ' + app}><div className="bar2"><span className="pic"><ChatIcon app={app} /></span><div><b>Friday dinner</b><small>Aman, Riya, Kabir, SplitCheck</small></div><em>Preview</em></div>
        <div className="lines2" ref={box} role="log" tabIndex={0}>{log.map((m, i) => <div key={i} className={m.me ? 'b me' : 'b'}><b style={{ color: m.me ? PEOPLE[m.me] : '#c23c00' }}>{m.me ?? `SplitCheck ${m.from === 'SplitCheck' ? '' : m.from}`}</b>{m.text}</div>)}</div>
        {next && <button className="next" disabled={!ready} onClick={() => { say(next[0], next[1]); setStep(step + 1); }}><small>{ready ? 'Tap to send the next line' : 'SplitCheck is working…'}</small>{next[0]}: {next[1]}</button>}
        <form onSubmit={(e) => { e.preventDefault(); say(as, text); setText(''); }}><select aria-label="Send as" value={as} onChange={(e) => setAs(e.target.value)}>{Object.keys(PEOPLE).map((p) => <option key={p}>{p}</option>)}</select><input aria-label="Message" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Or type your own" autoComplete="off" /><button className="btn" disabled={!on}>Send</button></form></div>
    </div></Site>
  );
}
