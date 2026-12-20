import { WebSocketServer } from 'ws';
import { UserError } from './rooms.js';

/** The live chat connection. One socket per browser tab; every message is { type, ... }. */
export function makeSocket({ rooms, lanIp, port: PORT, preview, db = null }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  wss.on('connection', (ws, req) => {
    let room = null, me = null, tokens = 30, last = Date.now();
    ws.alive = true; ws.on('pong', () => { ws.alive = true; });
    const reply = (d) => ws.readyState === 1 && ws.send(JSON.stringify(d));

    // Links shared from localhost should still open on a friend's phone.
    const host = req.headers.host ?? '', ip = lanIp();
    const shareHost = /^(localhost|127\.0\.0\.1)(:|$)/.test(host) && ip ? `http://${ip}:${PORT}` : null;

    const enter = (r, m) => {
      room = r; me = m; m.sockets.add(ws);
      reply({ type: 'joined', code: r.code, token: m.token, shareHost, messages: r.history(m.id) });
      r.push();
    };
    const actions = {
      create: (d) => { const r = rooms.create(); try { enter(r, r.join(d.name)); } catch (e) { rooms.map.delete(r.code); throw e; } },
      join: (d) => {
        const r = rooms.get(d.code) ?? (d.revive && rooms.revive(d.code, d.revive.group));
        if (!r) return reply({ type: 'no-room', text: 'No room has that code. Check it with whoever shared it, or start a new room.' });
        const known = [...r.members.values()].some((x) => x.token === d.token), m = r.join(d.name, d.token);
        if (!known && d.revive?.needs) r.restoreNeeds(m, d.revive.needs);
        enter(r, m); if (!known && d.revive) r.schedule();
      },
      chat: (d) => room.chat(me, d.text),
      needs: (d) => room.setNeeds(me, d.needs ?? {}),
      find: (d) => room.suggest({ more: !!d.more }),
      vote: (d) => room.vote(me, d.option),
      swaps: (d) => reply({ type: 'swaps', option: d.option, dishes: room.swaps(me, d.option) }),
      swap: (d) => room.swap(me, d.option, d.dish),
      reopen: () => room.reopen(me),
      book: (d) => room.book(me, d.slot),
      pay: (d) => room.pay(me, d),
      place: (d) => room.place(me, { anyway: d.anyway === true }),
      switch: () => room.switchVote(me),
      fresh: () => room.fresh(me),
      rename: (d) => room.rename(me, d.name),
      try: (d) => room.tryPlace(me, String(d.id)),
      paid: (d) => room.markPaid(me, d.id),
      remove: (d) => room.removeOffline(me, d.id),
      leave: () => { const r = room, m = me; room = me = null; m.sockets.delete(ws); r.leave(m.id); },
    };

    ws.on('message', async (raw) => {
      const now = Date.now(); tokens = Math.min(30, tokens + (now - last) / 250); last = now;
      if (tokens < 1) return reply({ type: 'error', text: 'Slow down a little.' });
      tokens--;
      let d; try { d = JSON.parse(raw); } catch { return; }
      if (!d || typeof d.type !== 'string' || !(Object.hasOwn(actions, d.type) || d.type === 'preview' || d.type === 'preview-say')) return;
      if (d.type.startsWith('preview')) { try { preview(ws, d, reply); } catch (e) { reply({ type: 'error', text: e.message }); } return; }
      const entering = d.type === 'create' || d.type === 'join';
      if (entering ? !!room : !room) return;
      if (!entering && !room.members.has(me.id)) return reply({ type: 'removed' });
      const was = [room?.code, me?.id];
      try {
        await actions[d.type](d);
        // Chat is saved as messages, and a swaps lookup changes nothing. Keys and UPI IDs stay out.
        if (d.type !== 'chat' && d.type !== 'swaps') { const { type, token, upi, ...data } = d; db?.event(room?.code ?? was[0], me?.id ?? was[1], type, data); }
      }
      catch (e) {
        if (!(e instanceof UserError)) console.error(e);
        reply({ type: 'error', text: e instanceof UserError ? e.message : 'Something went wrong. Try that again.' });
      }
    });
    ws.on('close', () => {
      if (!me) return;
      me.sockets.delete(ws);
      room.tally(); room.push();
      // If the only person we were waiting on dropped off, carry on without them.
      if (!me.sockets.size && !room.ready(me) && !room.plan && !room.proposal && !room.thinking) room.schedule();
    });
  });
  setInterval(() => wss.clients.forEach((ws) => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 30e3).unref();
  return wss;
}
