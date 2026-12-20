// Saves rooms, people, messages and actions to Neon Postgres. Without DATABASE_URL it does nothing.
// Writes never hold up the chat: they queue in order, and a failed write is logged and skipped.
import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';

const SCHEMA = new URL('../db/schema.sql', import.meta.url);
const ts = (ms) => new Date(ms ?? Date.now()).toISOString();

export function makeDb(url = process.env.DATABASE_URL) {
  if (!url) return null;
  const sql = neon(url);
  // ponytail: one write at a time keeps rows in order and foreign keys happy; batch them if traffic grows.
  let line = Promise.resolve();
  const run = (text, params) => (line = line.then(() => sql.query(text, params)).catch((e) => console.error('Database write failed:', e.message)));
  const ready = fs.readFileSync(SCHEMA, 'utf8').replace(/--.*$/gm, '').split(';').map((s) => s.trim()).filter(Boolean).reduce((p, s) => p.then(() => sql.query(s)), Promise.resolve());
  line = ready.catch((e) => console.error('Database setup failed:', e.message));

  const room = (r) => run(`insert into rooms (code, name, host) values ($1, $2, $3)
    on conflict (code) do update set name = excluded.name, updated_at = now()`, [r.code, r.name, r.host]);
  return {
    ready,
    room,
    member: (r, m) => { room(r); run(`insert into members (room_code, id, name, color, needs) values ($1, $2, $3, $4, $5)
      on conflict (room_code, id) do update set name = excluded.name, needs = excluded.needs, left_at = null`, [r.code, m.id, m.name, m.color, m.needs]); },
    needs: (r, m) => run('update members set needs = $3 where room_code = $1 and id = $2', [r.code, m.id, m.needs]),
    left: (r, m) => run('update members set left_at = now() where room_code = $1 and id = $2', [r.code, m.id]),
    message: (r, { id, kind, from, agent, to, text, at, name, color, streaming, ...extra }) => run(
      `insert into messages (room_code, id, kind, member_id, agent, to_member, text, extra, at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      on conflict (room_code, id) do update set text = excluded.text`,
      [r.code, id, kind, from ?? null, agent ?? null, to ?? null, text, Object.keys(extra).length ? extra : null, ts(at)]),
    event: (code, memberId, type, data) => run('insert into events (room_code, member_id, type, data) values ($1, $2, $3, $4)',
      [code ?? null, memberId ?? null, type, data && Object.keys(data).length ? data : null]),
    flush: () => line,
  };
}
