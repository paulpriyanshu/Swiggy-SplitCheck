-- Run with: npm run db:setup. Every statement is safe to run again.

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

-- The live room itself. Each request loads it, runs the room's code and saves it back.
-- lock_id / lock_until: a short lease, so two requests never change one room at once.
alter table rooms add column if not exists state jsonb;
alter table rooms add column if not exists version integer not null default 0;
alter table rooms add column if not exists lock_id text;
alter table rooms add column if not exists lock_until timestamptz;
alter table rooms add column if not exists tg_chat bigint unique;  -- the Telegram group this room belongs to

-- Who has the room open. A browser checks in every couple of seconds while the tab is open.
create table if not exists presence (
  room_code  text not null references rooms(code) on delete cascade,
  member_id  text not null,
  seen       timestamptz not null default now(),
  primary key (room_code, member_id)
);

-- Channels people made for their restaurants (the sample ones live in the code).
create table if not exists channels (
  id          text primary key,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

-- Rate limits shared by every server instance (see src/limits.js). One row per key, reset when its window ends.
create table if not exists limits (
  key    text primary key,
  until  timestamptz not null,
  n      integer not null
);

-- Shared tables. A group that booked a table with free seats can allow sharing; any group that fits can then join.
-- The joining room changes at once; the booking room reads its row on its next check-in, so rooms never wait for each other.
create table if not exists pools (
  host_code   text primary key references rooms(code) on delete cascade,
  ref         text not null,
  place       text not null,
  option      jsonb not null,           -- the restaurant, as the booking group has it
  slot        jsonb not null,           -- day, time, table size, fee
  at          timestamptz not null,     -- when the table is booked for
  table_size  integer not null,
  fee         integer not null,         -- the whole table's booking fee
  host_group  text,
  host_count  integer not null,
  open        boolean not null default true,
  guests      jsonb not null default '[]'      -- [{ code, group, count }]
);
alter table pools drop column if exists asks;
alter table pools drop column if exists declined;
