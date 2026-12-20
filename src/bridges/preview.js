// "Try it" page: one browser tab plays three friends in a text-only chat. It uses the
// same text bridge as Telegram, so what you see is what a chat app would show.
import { present, toText, WELCOME } from './text.js';

export function makePreview(rooms) {
  return (ws, d, reply) => {
    if (d.type === 'preview') {
      if (ws.preview) return;
      const room = rooms.create('preview'), people = {};
      for (const n of ['Aman', 'Riya', 'Kabir']) { const m = room.join(n); m.sockets.add(present()); people[n] = m; }
      room.taps.add((m) => { const t = toText(room, m); if (t) reply({ type: 'text', ...t }); });
      ws.preview = { room, people };
      ws.on('close', () => { clearTimeout(room.timer); room.plan = room.proposal = null; rooms.map.delete(room.code); });
      reply({ type: 'text', from: 'SplitCheck', text: WELCOME });
    } else if (ws.preview) { const m = ws.preview.people[d.as]; if (m) ws.preview.room.chat(m, d.text); }
  };
}
