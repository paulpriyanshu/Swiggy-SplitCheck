// The same agents, inside a Telegram group. Set TELEGRAM_BOT_TOKEN to switch it on.
// It asks Telegram for new messages (long polling), so it works from a laptop with no public URL.
import { present, toText, WELCOME } from './text.js';

export class Telegram {
  constructor({ token = process.env.TELEGRAM_BOT_TOKEN, rooms, api, fetchFn = fetch } = {}) {
    Object.assign(this, { token, rooms, api: api || 'https://api.telegram.org', fetchFn }); this.chats = new Map(); this.username = null; this.offset = 0; this.on = false;
  }
  get link() { return this.username ? `https://t.me/${this.username}?startgroup=true` : null; }
  async call(method, body, ms = 15000) {
    const r = await this.fetchFn(`${this.api}/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(ms) });
    const d = await r.json(); if (!d.ok) throw Object.assign(new Error(d.description ?? 'Telegram refused that'), { code: d.error_code });
    return d.result;
  }
  async start() {
    if (!this.token) return false;
    try { this.username = (await this.call('getMe')).username; } catch (e) { console.log(`  Telegram is off: ${e.code === 401 || e.code === 404 ? 'the bot token is wrong' : 'could not reach Telegram'}.`); return false; }
    this.on = true; console.log(`  Telegram bot is on: @${this.username}`);
    this.loop(); return true;
  }
  stop() { this.on = false; }
  async loop() {
    while (this.on) {
      try { for (const u of await this.call('getUpdates', { offset: this.offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 35000)) { this.offset = u.update_id + 1; try { this.take(u); } catch (e) { console.error('Telegram message skipped:', e.message); } } }
      catch (e) { if (!this.on) return; if (e.code === 401) { console.log('  Telegram is off: the bot token stopped working.'); this.on = false; return; } await new Promise((r) => setTimeout(r, e.code === 409 ? 15000 : 3000)); }
    }
  }
  chat(id) {
    if (this.chats.has(id) && this.rooms.get(this.chats.get(id).room.code)) return this.chats.get(id);
    const room = this.rooms.create('telegram'), c = { room, people: new Map(), line: Promise.resolve() };
    // One at a time, so messages arrive in the order the agents sent them.
    room.taps.add((m) => {
      const t = toText(room, m); if (!t) return;
      const keys = m.proposal && room.proposal?.id === m.proposal ? { inline_keyboard: room.proposal.options.map((o) => [{ text: `Vote: ${o.restaurant.name}`, callback_data: `v:${room.proposal.id}:${o.id}` }]) } : undefined;
      c.line = c.line.then(() => this.call('sendMessage', { chat_id: id, text: `${t.from}: ${t.text}`, reply_markup: keys })).catch((e) => console.error('Telegram send failed:', e.message));
    });
    this.chats.set(id, c); return c;
  }
  person(c, from) {
    let m = c.people.get(from.id);
    if (!m || !c.room.members.has(m.id)) { m = c.room.join(from.first_name || from.username || 'Friend'); m.sockets.add(present()); c.people.set(from.id, m); }
    return m;
  }
  take(u) {
    const q = u.callback_query;
    if (q) {
      const c = this.chat(q.message.chat.id), [, pid, oid] = String(q.data).split(':'); let note = 'Vote counted';
      try { if (c.room.proposal?.id !== pid) throw new Error('Those options have changed'); const m = this.person(c, q.from), o = c.room.option(oid); c.room.say(m, o); c.room.push(); } catch (e) { note = e.message; }
      return void this.call('answerCallbackQuery', { callback_query_id: q.id, text: note.slice(0, 190) }).catch(() => {});
    }
    const msg = u.message; if (!msg?.text || msg.from?.is_bot) return;
    const c = this.chat(msg.chat.id), text = msg.text.replace(new RegExp(`@${this.username}\\b`, 'gi'), '@split').trim(), cmd = text.match(/^\/(\w+)(?:@split)?\s*(.*)$/s);
    if (cmd?.[1] === 'start' || cmd?.[1] === 'help') return void this.call('sendMessage', { chat_id: msg.chat.id, text: WELCOME }).catch(() => {});
    c.room.chat(this.person(c, msg.from), cmd ? cmd[2] || cmd[1] : text);
  }
}
