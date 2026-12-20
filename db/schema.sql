-- Applied on every server start; each statement is safe to run again.

-- One row per room code. A revived room reuses its code, so the row is reused too.
create table if not exists rooms (
  code        text primary key,
  name        text,
  host        text,                 -- null = web, 'telegram' or 'preview'
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Everyone who joined a room. Rejoin tokens are not stored: they let you act as that person.
create table if not exists members (
  room_code  text not null references rooms(code) on delete cascade,
  id         text not null,
  name       text not null,
  color      text,
  needs      jsonb,                 -- latest budget, diet, cravings, wishes, mode
  joined_at  timestamptz not null default now(),
  left_at    timestamptz,
  primary key (room_code, id)
);

-- Every chat line, bot reply and room note, saved once it is final.
create table if not exists messages (
  room_code  text not null references rooms(code) on delete cascade,
  id         text not null,
  kind       text not null,         -- chat, bot, note
  member_id  text,                  -- who wrote it, for chat
  agent      text,                  -- which agent spoke, for bot
  to_member  text,                  -- set when only one person sees it
  text       text,
  extra      jsonb,                 -- mention, proposal, plan, deal, raise, nick
  at         timestamptz not null,
  primary key (room_code, id)
);
create index if not exists messages_room_at on messages (room_code, at);

-- Every action a person takes (join, needs, vote, pay, place, follow a channel, ...).
create table if not exists events (
  id         bigserial primary key,
  room_code  text references rooms(code) on delete cascade,  -- null for channel actions
  member_id  text,
  type       text not null,
  data       jsonb,
  at         timestamptz not null default now()
);
create index if not exists events_room_at on events (room_code, at);
