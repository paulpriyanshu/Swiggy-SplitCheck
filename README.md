# SplitCheck

A no-login group chat where a bot finds one food order, or one Dineout table, that fits everybody's budget and diet, then splits the bill over UPI. Built as a case competition prototype for "Swiggy SplitCheck".

## Run it

```
npm install
npm run db:setup
npm run dev
```

Built with Next.js 16 and React 19, so it needs Node 20.12 or newer. Rooms are kept in Postgres (Neon), so `.env.local` needs `DATABASE_URL`; `neon init` writes it. `npm run db:setup` creates the tables in `db/schema.sql` and is safe to run again.

With [Ollama](https://ollama.com) running, the agents use `gemma3:4b` on your own computer. Nothing is sent to a cloud model when you run it locally. Without Ollama, everything still works in basic mode. To use another model: `OLLAMA_MODEL=llama3.2 npm run dev`.

Open http://localhost:3000. To play several people on one computer, open the room link in more tabs: each tab is its own person. `npm test` runs the tests.

## Local and production models

| How you start it | Model |
|---|---|
| `npm run dev`, `npm start`, `npm run demo`, `npm test` | Ollama on this computer. Gemini is never called, even if a key is set |
| `npm run prod`, or any Vercel deployment | Gemini, `gemini-3.1-flash-lite` |

Copy `.env.example` to `.env.local` and put your key there, or set `GEMINI_API_KEY` in your host's settings. Git ignores `.env.local`. `npm run check-gemini` tests the key with one small request.

To protect the free tier, most messages are read by the instant reader and never reach a model. Gemini is limited to 10 requests a minute and 300 a day (`GEMINI_PER_MINUTE`, `GEMINI_PER_DAY`), thinks as little as possible, gives short answers, and isn't asked to read the same message twice. When a limit is reached, the app carries on in basic mode until it resets. On Vercel each server instance keeps its own count, so Google's own limit is the final stop.

On the free tier, Google may use what is sent to improve its products. UPI IDs are removed first, but names, budgets and chat messages can be included.

## Hosting on Vercel

Nothing is kept in a server's memory, so it runs on serverless hosts:

- Each request takes a short lock on its room in Postgres, loads it, runs it, and saves it. Searches and agent replies finish after the response (`after()` in Next.js), saving as they go.
- Browsers send actions to `/api/room` and check in every 1.5 seconds for new messages. Someone who hasn't checked in for 12 seconds counts as offline.
- Delivery tracking and rush updates move on whenever someone checks in.

Set `DATABASE_URL` and `GEMINI_API_KEY` in the project's environment variables, and run `npm run db:setup` once against that database.

## The agents

| Agent | Job | Runs on |
|---|---|---|
| Listener | Turns chat into needs, in English or Hinglish | Instant reader first; Gemma when the phrasing is unusual |
| Scout | Checks every menu, coupon and table against diets and budgets, and works out each share | Code only |
| Matchmaker | Picks the best match from Scout's list and says why | Gemma |
| Dispatcher | Watches the rush at each outlet, warns the group and offers a faster place | Code only |
| Mediator | Suggests a fair winner when votes tie, and a way out when nothing fits | Gemma for ties; code for budgets |
| Host | Answers questions such as "ye coupon kaise lagta hai?" | Gemma |

Gemma understands, chooses and explains. It never decides a diet, a budget or an amount, because a 4B model makes mistakes with those. Every answer is checked: needs must appear in the person's own message, and reasons can't contain a wrong number or an untrue "fastest" or "top rated". If a check fails, the bot falls back to a plain factual line.

Every bot message starts with who it is for: `@name` for a reply, `@everyone` for group news. Host answers stream live from the model. Matchmaker and Mediator lines are checked in full first, then written out, so a wrong claim is never shown.

Gemma answers one request at a time, in the background, so the chat never waits for it. Each agent's last response time is shown in the sidebar.

## The group, live

The left sidebar updates for everyone as people chat:

- **The squad**: each person's budget, diet, dishes by name, spice level and other wishes, with a funny food name and face. Say "pizza" and you might become Pizza Pataka.
- **Group meter**: how hard it is to feed everyone from one place. It looks at the gap between budgets, how many places still fit, whose cravings are missed, and cheap against premium tastes. Red means "Hard to please", and the Mediator says why in the chat. It is a rule-based score (`src/mood.js`), not a prediction.
- **Budget pool**: everyone's budgets added up, with a mark for what the best match costs.
- **Groups**: be in several groups in one tab and switch between them. You show as offline in the ones you aren't looking at.

Budgets used to be private. Now the whole group sees them.

## Asking the bot

Start a message with `@` and any name you like: `@chotu sabse sasta biryani kahan hai?`, `@BhukkadBaba Riya ka budget kitna hai?`, `@chef Kathi Corner me kya milta hai?`. The bot answers, and uses that name in the group from then on. Follow-ups work too: `@chotu aur sabse mehnga?`. A friend's name or funny name still reaches the friend.

The Host gets its facts from `src/lookup.js`: menus, prices, offers, tables, everyone's picks, the votes and the bill. Gemma words the answer, and a price is only shown if it appears next to the dish, place or person it belongs to. Without Gemma, the bot reads the facts out directly. In Telegram, use the bot's own @username, because other @names there are real accounts.

## What the browser remembers

Each person's browser keeps a temporary copy of every group they join, in local storage: every chat message, their picks, and their activity (picks, votes, orders, payments). It stays until they clear it, or until the group hasn't been used for 30 days (`LIFE` in `lib/memory.js`). **Clear chat**, above the messages, clears it for that person only, and new messages are saved again. Browsers allow about 5 MB, so if that fills up, the groups unused for longest go first.

- The home page shows **Pick up where you left off**, so you can continue as the same person after closing the tab.
- Groups are kept in the database, so a restart or a new deployment doesn't lose them. If a group's data is ever gone, the first person back reopens it under the same code with their picks.
- UPI IDs are left out of the saved copy. Cookies aren't used, because they hold only 4 KB and are sent to the server each time.

## Restaurant channels

Anyone can create a channel at `/channels`, add a menu and broadcast offers, new dishes or news. Posts go to every open group's "Restaurant news" tab. If one suits someone's craving and diet, the Announcer also brings it into the chat. A new channel's dishes and offers join the search straight away, so the agents can suggest and order from it.

Created channels are saved in the `channels` table. The right to post is kept in the browser that created the channel. Names aren't verified, which a real launch would need.

## Use it in a chat app

Everything can be done by typing: `Kathi Corner se mangwate hai`, `2` to vote, `name@okbank` to pay, `order kar do`, `table book karo 8:30 pm`, `switch`, `order kahan hai?`.

- **Telegram** works for real. Message @BotFather, send `/newbot`, copy the token, then send `/setprivacy` and choose Disable. Set `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_WEBHOOK_SECRET` to any long random text, on the host and in `.env.local`. Then run `npm run telegram -- https://your.app` once, so Telegram sends group messages to `/api/telegram`. The site's Telegram buttons turn into "Add to Telegram". Keep the token out of shared code.
- **WhatsApp** is a preview at `/try`, running the same agents as plain text. A real number needs an approved WhatsApp Business account and a public web address.

## Crowd and waiting time

Campus outlets slow down when everyone orders at once, so every option shows how busy it is now and a time that includes the wait.

- **Before voting**, Scout ranks rushed outlets lower and says so when it leaves a good match out.
- **After voting**, if the winner is packed, the Dispatcher offers a faster place with the same diets and budgets. The group votes to switch.
- **Before ordering**, the queue is checked once more. If the wait grew by 10 minutes or more, the order pauses and the payer can switch or place it anyway.
- **For tables**, each time slot is marked quiet, busy or packed.
- **Across rooms**, orders placed on this server join the same queue, so the next group is steered to a quieter outlet.

Ask `kitna time lagega?` or `wahan bheed hai kya?` at any point. `kam bheed wali jagah` is saved as a wish.

## Demo script

Run `npm run demo` in place of `npm run dev` to make the winning outlet get busy right after the vote, so the Dispatcher always appears.


1. Enter your name and press **Create a room**. Copy the link it shows, then open it in a second tab.
2. Tab 1 types `chicken khaunga spicy ho 300 ka budget h mera`. Tab 2 types `thike mai veg lunga 300 tk paneer`.
3. Scout finds options and Matchmaker recommends one. Vote for different places to bring in the Mediator.
4. Ask `ye coupon kaise lagta hai?` to hear from the Host. Type `misal pav khane ka mann hai` to make the Listener use Gemma.
5. Agree on one place. One person enters a UPI ID, and the other gets a link and QR for their exact share.
6. Pay, say `order kar do`, and watch the delivery map. It is sped up to about 90 seconds.
7. For the red meter, have one person say `200 ka budget` and another `1000 ka budget, premium khana hai`.
8. Create a channel in another tab and broadcast an offer. It lands in the chat if it suits someone.

## What is real and what is simulated

| Real | Simulated |
|---|---|
| Live rooms, chat, agents, voting, matching, bill split, UPI links and QR codes | Restaurants, menus, prices, coupons, table slots and crowd levels (`src/providers/sample.js`) |
| Gemma running locally through Ollama | Placing the order, booking the table and the delivery map |

"Paid" is self-reported. The app never touches money and cannot see whether a UPI payment went through.

## How it is put together

- `app/`: Next.js pages. `/` is home, `/r/CODE` is a room, `/api/outlets` is the live rush shown on the home page
- `components/`: the interface. `RoomProvider` holds the live connection, `Room`, `Picks` and `Cards` draw the room, `Dish` draws the food
- `src/hub.js`: loads, locks and saves rooms in Postgres, and what each browser message does (`app/api/room`)
- `lib/link.js`: the browser's connection to a room
- `src/db.js`, `db/schema.sql`: the tables, and the log of every message and action
- `src/rooms.js`: people, votes, the plan and the bot's flow
- `src/mood.js`, `src/persona.js`: the group meter, and the funny names
- `src/channels.js`: restaurant channels and matching posts to people
- `src/bridges/`: Telegram, the WhatsApp preview, and the plain-text format they share
- `src/agents/`: the agents, their prompts, their checks, and the Ollama and Gemini clients
- `src/parser.js`: the instant Hinglish and English reader
- `src/lines.js`: the bot's own lines in both languages
- `src/engine.js`: finds options that fit everyone and prices each share
- `src/providers/sample.js`: sample catalogue and crowd model

Rooms live in Postgres, as one saved copy per room plus a log of every message (`messages`) and action (`events`). Sample orders that slow an outlet down are counted per server instance.

## Connecting live Swiggy data

Provider methods carry the names of the Swiggy MCP tools they stand in for (`search_restaurants`, `get_restaurant_menu`, `fetch_food_coupons`, `search_restaurants_dineout`, `get_available_slots`, `book_table`, `place_food_order`). A live provider would call `mcp.swiggy.com/food` and `mcp.swiggy.com/dineout` and map the results to the same shapes. Docs: https://mcp.swiggy.com/builders/docs/

Things to settle first:

- Swiggy needs an OAuth login. The person paying would sign in; their friends still would not.
- Swiggy's order-food guide lists a ₹1,000 cart cap and cash on delivery only for v1. Many group orders exceed that.
- Crowd levels are not a separate tool in Swiggy's public docs. Live, the wait would come from Swiggy's delivery estimate, or from campus outlets sharing their queue.
- Live menus do not clearly mark Jain dishes or protein, so those would need tagging.
