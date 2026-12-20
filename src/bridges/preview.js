// "Try it" page: one browser tab plays three friends in a text-only chat. It uses the
// same text bridge as Telegram, so what you see is what a chat app would show.
import { present, toText } from './text.js';

export const PEOPLE = ['Aman', 'Riya', 'Kabir'];

/** Keep the chat-app text on each bot message, for the page to read. Add again whenever the room is loaded. */
export function listen(room) { room.taps.add((m) => { const t = toText(room, m); if (t) m.plain = t; }); }

export function startPreview(room) { listen(room); for (const n of PEOPLE) room.join(n).sockets.add(present()); }
