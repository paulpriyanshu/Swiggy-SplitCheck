// The same agents, inside a Telegram group. Set TELEGRAM_BOT_TOKEN to switch it on.
// Telegram sends each new message to /api/telegram (a webhook), and the room for that group answers it.
import { present, toText, WELCOME } from './text.js';

export const telegramApi = (token, { api = 'https://api.telegram.org', fetchFn = fetch } = {}) => async (method, body, ms = 15000) => {
  const r = await fetchFn(`${api}/bot${token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(ms) });
  const d = await r.json(); if (!d.ok) throw Object.assign(new Error(d.description ?? 'Telegram refused that'), { code: d.error_code });
  return d.result;
};

/** Everything the room says goes to the group, one message at a time so they arrive in order. Wait on room.outbox before stopping. */
export function relay(room, chatId, call) {
  room.outbox = Promise.resolve();
  room.taps.add((m) => {
    const t = toText(room, m); if (!t) return;
    const keys = m.proposal && room.proposal?.id === m.proposal ? { inline_keyboard: room.proposal.options.map((o) => [{ text: `Vote: ${o.restaurant.name}`, callback_data: `v:${room.proposal.id}:${o.id}` }]) } : undefined;
    room.outbox = room.outbox.then(() => call('sendMessage', { chat_id: chatId, text: `${t.from}: ${t.text}`, reply_markup: keys })).catch((e) => console.error('Telegram send failed:', e.message));
  });
}

/** The room member for a Telegram account, added the first time they speak. */
function person(room, from) {
  let m = [...room.members.values()].find((x) => x.tg === from.id);
  if (!m) { m = room.join(from.first_name || from.username || 'Friend'); m.tg = from.id; }
  if (!m.sockets.size) m.sockets.add(present());
  return m;
}

/** One update from Telegram, for the room that belongs to its group. */
export function take(room, u, call, username) {
  const q = u.callback_query;
  if (q) {
    const [, pid, oid] = String(q.data).split(':'); let note = 'Vote counted';
    try { if (room.proposal?.id !== pid) throw new Error('Those options have changed'); const m = person(room, q.from), o = room.option(oid); room.say(m, o); room.push(); } catch (e) { note = e.message; }
    return void call('answerCallbackQuery', { callback_query_id: q.id, text: note.slice(0, 190) }).catch(() => {});
  }
  const msg = u.message; if (!msg?.text || msg.from?.is_bot) return;
  const text = username ? msg.text.replace(new RegExp(`@${username}\\b`, 'gi'), '@split').trim() : msg.text.trim(), cmd = text.match(/^\/(\w+)(?:@split)?\s*(.*)$/s);
  if (cmd?.[1] === 'start' || cmd?.[1] === 'help') { room.outbox = room.outbox.then(() => call('sendMessage', { chat_id: msg.chat.id, text: WELCOME })).catch(() => {}); return; }
  room.chat(person(room, msg.from), cmd ? cmd[2] || cmd[1] : text);
}
