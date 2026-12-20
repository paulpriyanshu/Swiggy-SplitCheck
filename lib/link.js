// The connection to a room, over plain HTTP so it runs on serverless hosts. It behaves like the
// WebSocket it replaced: send() a frame, get frames back in onmessage, onclose when the network fails.
// While the tab is open it checks in every 1.5 seconds for new messages and the latest room.
const EVERY = 1500;

export function openLink() {
  const l = { readyState: 0, onopen: null, onmessage: null, onclose: null, code: null, token: null, last: null, open: new Set(), ver: -1, timer: null };
  const take = ({ frames = [], ver }) => {
    if (ver !== undefined) { if (ver < l.ver) return; l.ver = ver; } // an older copy of the room, overtaken by a newer reply
    for (const f of frames) {
      if (l.readyState === 3) return;
      if (f.type === 'joined') { Object.assign(l, { code: f.code, token: f.token, last: f.messages.at(-1)?.id ?? null }); f.messages.forEach((m) => m.streaming && l.open.add(m.id)); }
      else if (f.type === 'message') { l.last = f.message.id; if (f.message.streaming) l.open.add(f.message.id); }
      else if (f.type === 'stream' && f.done) l.open.delete(f.id);
      else if (f.type === 'no-room' || f.type === 'removed') l.code = null;
      l.onmessage?.(f);
    }
  };
  const call = async (frame) => {
    const r = await fetch('/api/room', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frame, code: l.code, token: l.token, since: l.last, open: [...l.open] }) });
    if (!r.ok && r.status !== 413 && r.status !== 429) throw new Error(`HTTP ${r.status}`); // 413 and 429 carry a message to show
    take(await r.json());
  };
  const fail = () => { if (l.readyState === 3) return; l.close(); l.onclose?.(); };
  const loop = async () => {
    if (l.readyState === 3) return;
    if (l.code && l.token && !document.hidden) { try { await call({ type: 'poll' }); } catch { return fail(); } }
    if (l.readyState !== 3) l.timer = setTimeout(loop, EVERY);
  };
  l.send = (s) => { call(JSON.parse(s)).catch(fail); };
  l.close = () => { l.readyState = 3; clearTimeout(l.timer); };
  setTimeout(() => { if (l.readyState === 3) return; l.readyState = 1; l.onopen?.(); loop(); });
  return l;
}
