# SplitCheck: architecture

SplitCheck helps a group of friends decide what to eat, together, and settle the bill. One agent, **Chotu**, sits in the group chat. It reads what everyone wants, finds food that fits every diet and budget, runs the vote, places the order or books the table, tracks it, and splits the bill by UPI.

Live: https://splitcheck-six.vercel.app · Code: https://github.com/paulpriyanshu/Swiggy-SplitCheck

---

## 1. The problem

Ordering food as a group is slow and awkward:

- **Too many constraints, nobody tracking them.** One friend is Jain, one wants chicken, one has ₹200, one wants to go out. Somebody scrolls through menus trying to hold all of it in their head.
- **The decision drags.** "Kuch bhi chalega" turns into 40 messages and no order. The loudest person picks.
- **Budgets are awkward to say out loud.** People overspend rather than admit a limit, or the cheapest person gets overruled.
- **Paying back is messy.** One person pays; working out who owes what (with coupons, delivery, GST) and chasing UPI payments happens later, by hand.
- **The chat is where the group already is.** A separate app that everyone must install and sign up for loses half the group.

**What SplitCheck does instead:** people just talk, in English or Hinglish, in the chat they already use. Chotu keeps track of everyone's needs, checks every menu, coupon and table against all of them, offers a few options that work for everyone, takes a vote, and turns the winner into an order with each person's exact share. There is no login.

---

## 2. Works from anywhere

The agent is the product; the website is one way in. The same room logic runs behind every surface:

| Where | How it connects | Status |
|---|---|---|
| **SplitCheck web app** | `/r/CODE`, rich cards, buttons, QR codes, works on phone and desktop | Live |
| **Telegram** | Bot added to a group; Telegram posts each message to `/api/telegram` (webhook, secret-checked) | Built; on once `TELEGRAM_BOT_TOKEN` is set |
| **WhatsApp** | Same plain-text bridge as Telegram; preview at `/try` | Preview (a real number needs a WhatsApp Business account) |
| **Any chat app** | `src/bridges/text.js` turns every bot message into plain text: numbers to vote, words for everything else | Ready for new bridges |

Everything can be done by typing: `veg, 300 tak, biryani khani hai`, `2` to vote, `name@okbank` to pay, `order kar do`, `table book karo 8:30 pm`, `show the payment`, `reopen voting`, `order kahan hai?`.

---

## 3. Tech stack

| Layer | What | Why |
|---|---|---|
| Frontend | **Next.js 16** (App Router), **React 19**, plain CSS | One codebase for pages and API routes |
| Hosting | **Vercel** serverless functions, region `sin1` (Singapore) | Next to the database; close to users in India |
| Database | **Neon Postgres** (serverless), `@neondatabase/serverless` HTTP driver | Rooms survive restarts; works from short-lived functions |
| Live updates | HTTP polling every 1.5 s (`lib/link.js`) | Serverless functions can't hold WebSockets |
| Background work | Next.js `after()` (Vercel `waitUntil`) | Agent replies finish after the response is sent |
| AI model | **Gemini** (`gemini-3.1-flash-lite`) in production; **Gemma 3 4B via Ollama** locally | Cheap, fast; local runs never spend the cloud quota |
| Chat apps | Telegram Bot API (webhook) | Agent works inside existing groups |
| Payments | UPI deep links (`upi://pay`) and QR codes | No money passes through the app |
| Data | Sample catalogue in `src/providers/sample.js`, named after Swiggy MCP tools | Swaps for live Swiggy data later |
| Tests | Node's built-in test runner (`node --test`), 96 tests | No test framework to maintain |

---

## 4. System architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>Next.js pages]
    T[Telegram group]
    P[WhatsApp-style preview /try]
  end
  subgraph Vercel["Vercel functions (sin1)"]
    R["/api/room<br/>actions + check-ins"]
    TG["/api/telegram<br/>webhook"]
    TRY["/api/try"]
    CH["/api/channels, /api/outlets, /api/links"]
    HUB["src/hub.js<br/>lock · load · run · save"]
    ROOM["src/rooms.js<br/>Room: needs, votes, plan, split"]
    AG["Chotu<br/>src/agents, parser, engine, lookup"]
    LIM["src/limits.js<br/>rate limits"]
  end
  DB[(Neon Postgres)]
  LLM[Gemini API]
  W -- "POST every 1.5 s" --> R
  T -- webhook --> TG
  P --> TRY
  W --> CH
  R --> LIM --> HUB
  TG --> HUB
  TRY --> HUB
  CH --> HUB
  HUB <--> DB
  HUB --> ROOM --> AG --> LLM
  TG -. sendMessage .-> T
```

**Nothing lives in a server's memory between requests.** Every request:

1. checks rate limits for the caller's address (in memory, before any database query),
2. takes a short **lease lock** on the room's row in Postgres (`rooms.lock_id`, `lock_until`), so two requests never change one room at once,
3. loads the room's saved state, rebuilds the `Room` object, and catches up with the clock (delivery stages, who went offline, rush levels, shared-table news),
4. runs the action,
5. saves and replies at once with the new messages and the room as this person sees it,
6. keeps going in `after()` for slow work (search, the model), saving every 400 ms so others see replies appear, then releases the lock.

---

## 5. Data flow

### A message in the web app

```mermaid
sequenceDiagram
  participant A as Asha's browser
  participant K as Kabir's browser
  participant F as /api/room (Vercel)
  participant D as Neon
  participant G as Gemini
  A->>F: {type: chat, text: "veg, 400 tak, pizza"}
  F->>D: lock room, load state, who is online
  F->>F: Room.chat(): instant reader sets Asha's needs
  F->>D: save state (version + 1), log message + event
  F-->>A: new messages + room view
  Note over F: after(): Scout searches, Matchmaker picks
  F->>G: Matchmaker: which option and why?
  G-->>F: "B, everyone gets pizza..."
  F->>F: checks the reason (no wrong numbers or claims)
  F->>D: save as it goes, then release the lock
  K->>F: {type: poll, since: last message}
  F->>D: read state (no lock)
  F-->>K: options card + Matchmaker's pick
```

### Tables

| Table | Holds |
|---|---|
| `rooms` | One row per room: `state` (the whole room as JSON: members, needs, messages, proposal, plan), `version`, lease lock, Telegram group id |
| `members` | Everyone who joined: name, colour, latest needs, joined/left times |
| `messages` | Every chat line, bot reply and note, saved once final |
| `events` | Every action (create, join, needs, vote, pay, place, book, share, join a table, channel posts) |
| `presence` | When each person last checked in; offline after 12 s |
| `channels` | Restaurant channels people created, with their menus and posts |
| `pools` | Shared tables: table size, booking fee, seats taken, groups that joined |
| `limits` | Rate-limit counters shared by every server instance |

Rejoin keys and UPI IDs from the pay form are kept out of the logs.

---

## 6. The agent: Chotu

People see one agent. Inside, Chotu works in steps, and **only some of them use the model**. The model understands, chooses and explains; it never decides a diet, a budget or an amount.

```mermaid
flowchart TD
  M[Message in the chat] --> Q{A question?<br/>'@Chotu', 'kya', 'milega'}
  Q -- yes --> H[Answering<br/>facts from menus + room, model words it,<br/>dish cards with where to get them]
  Q -- no --> C{A command?<br/>vote 2, UPI ID, order kar do,<br/>book 8:30, show payment, reopen}
  C -- yes --> ACT[Do it]
  C -- no --> L[Reading the chat<br/>instant reader: diet, budget, cravings, wishes]
  L -- "words it couldn't read" --> LM[Model reads the rest,<br/>kept only if the words are in the message]
  L --> S[Searching<br/>every menu, coupon, table vs every diet and budget;<br/>each person's dish and exact share]
  LM --> S
  S -- options --> MM[Picking<br/>model chooses the best and says why]
  S -- nothing fits --> MD1[Settling<br/>who needs to raise their cap, privately]
  MM --> V[Vote]
  V -- tie --> MD2[Settling<br/>model picks a fair winner]
  V -- majority --> PL[Plan locked]
  MD2 --> PL
  PL --> DP[Watching the rush<br/>long wait? offers a faster place]
  PL --> PAY[One person pays by UPI;<br/>everyone else gets their share]
  PAY --> TR[Order placed and tracked<br/>or table booked, shared seats]
  TR --> NX[All paid: plan the next meal]
```

| Step | What it does | Runs on |
|---|---|---|
| Reading the chat | Turns messages into needs, English or Hinglish | Instant reader; model for unusual phrasing |
| Searching | Every menu, coupon and table against diets and budgets; picks a dish per person and prices each share | Code |
| Picking | Best option and why | Model |
| Settling | Fair winner on a tie; who must raise their budget when nothing fits | Model for ties, code for money |
| Watching the rush | Warns about waits, offers a faster place, tracks delivery stages | Code |
| Deals | Brings matching restaurant posts into the chat | Code |
| Answering | Questions, with dish cards for food questions | Model, given only checked facts |

**Guardrails**

- Every model answer is checked: a need must appear in the person's own words; a reason can't contain a wrong number or an untrue "fastest" or "top rated". If a check fails, Chotu says the plain facts instead.
- Questions never change anyone's picks.
- Each group gets 40 model calls per 10 minutes; after that the instant reader answers alone.
- Gemini is capped at 10 requests a minute and 300 a day, counted across all servers.

---

## 7. How a group uses it

**1. Start.** Anyone opens the site, enters a name, and shares the room code or link. No login.

![Home page](docs/screenshots/01-home.png)

**2. Say what you want.** Plain words in the chat, or the picks panel. Chotu checks every menu and table and shows options that fit everyone, with each person's dish and share. The meter on the left shows how easy the group is to please. The chips above the message box always offer a next step.

![Options for the group](docs/screenshots/02-room-options.png)

**3. Ask anything.** "@Chotu momos milenge?" gets dish cards: what, where, how much, and a button to check that place for the whole group.

![Dish cards](docs/screenshots/03-dish-cards.png)

**4. Vote, pay, order.** The majority locks the plan. One person enters their UPI ID and places the order; everyone else sees exactly what they owe, with a QR code, a button that opens their UPI app, and a field for the UPI ID they pay from. "Where's my order?" tracks it.

![Paying back](docs/screenshots/04-pay-back.png)

**5. Going out: shared tables.** The booking fee is per seat, so a group of 2 at a 6-seat table pays for 6. They can share the free seats; any group that fits joins in one tap, and everyone's share of the fee drops.

![Shared table to join](docs/screenshots/05-shared-table.png)

![Sharing your table](docs/screenshots/06-share-your-table.png)

**6. On a phone.** The same room, with picks and the squad in slide-out panels.

<img src="docs/screenshots/07-phone-room.png" alt="Room on a phone" width="320">

**7. In a chat app.** The same agent as plain text: numbers to vote, a UPI ID to pay, "order kar do" to order.

![Chat app preview](docs/screenshots/08-chat-app-preview.png)

---

## 8. Shared tables

```mermaid
sequenceDiagram
  participant A as Group A (booked a 6-seater for 2)
  participant DB as pools table
  participant B as Group B (a couple going out)
  A->>DB: share: open the 4 free seats (₹750 fee, ₹375 each)
  B->>DB: on check-in: open tables that fit our size, diet, budget?
  DB-->>B: Rooftop Grill 21, 2:30 PM, ₹188 each if you join
  B->>DB: join: add us, only if the seats are still free (one SQL update)
  B->>B: plan = the same booking, ₹188 each
  A->>DB: next check-in: anyone new?
  DB-->>A: Group B joined. Booking now ₹188 each
```

Each room only ever locks itself; the other room catches up from the `pools` row on its next check-in.

---

## 9. Safety and limits

| Layer | What |
|---|---|
| Per address, in memory | 600 room requests/min, 90 Try-it/min, 120 reads/min, 30 channel writes/min, checked before any database query |
| Shared, in Postgres | 30 new rooms/hour per address, 300/min for everyone, 15 previews/hour, 5 channels/hour |
| Per person | 30 actions in a burst, then 4 a second |
| Per group | 40 model calls per 10 minutes |
| Gemini | 10/min and 300/day across all servers |
| Telegram | Webhook only accepted with the secret header |
| Platform | Vercel's DDoS protection sits in front of everything |

---

## 10. What is real and what is simulated

- **Real:** rooms, chat, needs, votes, splits, UPI links, the agent, Telegram, the database, everything in this document.
- **Simulated:** the restaurants, menus, coupons, rush levels and tables (`src/providers/sample.js`), orders and bookings (demo references), and delivery tracking (sped up to 90 seconds).
- **Live Swiggy data:** provider methods are named after Swiggy MCP tools (`search_restaurants`, `get_restaurant_menu`, `fetch_food_coupons`, `search_restaurants_dineout`, `get_available_slots`, `book_table`, `place_food_order`). Every Swiggy MCP server (`/food`, `/im`, `/dineout`, `/scenes`) needs each person to sign in with their own Swiggy account (OAuth, phone and OTP), and production access needs Swiggy's approval. Instamart's `your_go_to_items` and Scenes' `discover_events` exist for party baskets and dinner-plus-a-show; Swiggy has no tool for a wait time before ordering, or for routes and traffic.

---

## 11. Code map

| Path | What |
|---|---|
| `app/` | Pages (`/`, `/r/CODE`, `/try`, `/channels`) and API routes (`room`, `try`, `telegram`, `channels`, `outlets`, `links`) |
| `components/` | The interface: `RoomProvider` (connection), `Room`, `Cards`, `Picks`, `Squad`, `TryIt` |
| `lib/link.js` | The browser's connection to a room: send actions, check in every 1.5 s |
| `src/hub.js` | Locks, loads, runs and saves rooms; every action; Telegram; channels |
| `src/rooms.js` | The room: people, needs, chat, votes, plan, payments, tracking |
| `src/pool.js` | Shared tables |
| `src/parser.js`, `src/lookup.js`, `src/engine.js` | Instant reader, facts for answers, option search and pricing |
| `src/agents/` | Model prompts, checks, Gemini and Ollama clients |
| `src/bridges/` | Telegram, the chat-app preview, and the plain-text format |
| `src/limits.js` | Rate limits |
| `src/db.js`, `db/schema.sql` | Database log and tables |
| `test/` | 96 tests |

## 12. Run it

```
npm install
npm run db:setup   # creates the tables in db/schema.sql (needs DATABASE_URL in .env.local)
npm run dev        # http://localhost:3000, Ollama for the model if it's running
npm test
```

Deploy: `vercel deploy --prod`, with `DATABASE_URL` and `GEMINI_API_KEY` set on the project.
