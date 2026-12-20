// The agents. Each has one narrow job, a short prompt and a check on its answer.
// Gemma understands, chooses and explains. Diets, budgets and money are always
// worked out in engine.js, never by the model.
import { normalise, moneyText, aboutOthers, CRAVINGS, WISHES } from '../parser.js';

export const ROSTER = {
  listener: ['Listener', 'Reads the chat and picks out each person’s needs'],
  scout: ['Scout', 'Checks every menu, coupon and table against diets and budgets'],
  matchmaker: ['Matchmaker', 'Picks the best match for the group and says why'],
  mediator: ['Mediator', 'Breaks ties and finds a way out when nothing fits'],
  dispatcher: ['Dispatcher', 'Watches the rush at each outlet and finds a faster place'],
  announcer: ['Announcer', 'Brings in restaurant deals that match someone’s taste'],
  host: ['Host', 'Answers questions about how this works'],
};

// ---------- Listener ----------
const FORM = { type: 'object', properties: {
  means: { type: 'string', maxLength: 90 }, who: { type: 'string', enum: ['me', 'us', 'someone_else', 'small_talk'] },
  diet: { type: 'string', enum: ['veg', 'nonveg', 'jain'] }, budget: { type: 'integer' },
  want: { type: 'string', maxLength: 24 }, type: { type: 'string', enum: Object.keys(CRAVINGS) }, skip: { type: 'string', maxLength: 24 },
  place: { type: 'string', enum: ['order_in', 'go_out', 'either'] }, wish: { type: 'string', enum: ['spicy', 'quick', 'top_rated', 'cheap', 'high_protein'] },
  ask: { type: 'string', enum: ['suggest_food', 'something_else', 'who_is_left', 'question_for_bot'] },
}, required: ['means', 'who'] };

const LISTENER = `You read one message from a group chat of Indian friends deciding what to eat. It is in English, Hindi or Hinglish, with typos. Reply as JSON. Leave out every field the message does not mention. Never guess.

means: plain English, under 10 words
who: me = the speaker's own needs. us = plan for the group. someone_else = about another person. small_talk = not about this meal
diet: veg, nonveg (chicken, mutton, fish, egg) or jain
budget: rupees
want: the food word copied from the message. type: its kind (momos, noodles = chinese. dosa = south. roti, dal = north)
skip: food word they do NOT want (nahi, mat, bore ho gaya)
place: order_in (mangwana, ghar pe) or go_out (bahar, restaurant, table)
wish: spicy (teekha), quick (jaldi, bhook), top_rated (accha), cheap (sasta), high_protein
ask: suggest_food (kya khaye, batao), something_else (kuch aur dikhao), who_is_left (kaun bacha), question_for_bot

"bhai mujhe teekha chicken chahiye 250 tak" {"means":"I want spicy chicken up to 250","who":"me","diet":"nonveg","budget":250,"want":"chicken","type":"chicken","wish":"spicy"}
"aaj bahar chalte hai yaar" {"means":"Let's go out today","who":"us","place":"go_out"}
"mera 400 kar do" {"means":"Set my budget to 400","who":"me","budget":400}
"pizza nahi yaar, idli khate hai" {"means":"Not pizza, let's eat idli","who":"us","want":"idli","type":"south","skip":"pizza"}
"assignment ho gaya kya" {"means":"Is the assignment done","who":"small_talk"}
"Aman jain hai" {"means":"Aman is Jain","who":"someone_else","diet":"jain"}`;

const GENERIC = /^(veg|nonveg|non-veg|jain|food|khana|something\w*|kuch\w*|anything|dinner|lunch|snacks?)$/;
const foodId = (word) => Object.entries(CRAVINGS).find(([, [, re]]) => new RegExp(`\\b(?:${re.source})\\b`).test(` ${word} `))?.[0];

/** Keep only what the message itself backs up. A small model sometimes adds things nobody said. */
export function ground(raw, text, { known = {}, otherNames = [] } = {}) {
  const t = normalise(text), needs = {}, says = (re) => re.test(t);
  let intent = null;
  if (!['me', 'us'].includes(raw.who) || aboutOthers(text, otherNames)) return { needs, intent };
  if (raw.budget >= 50 && raw.budget <= 10000 && new RegExp(`\\b${raw.budget}\\b`).test(moneyText(t))) needs.budget = raw.budget;
  const proof = { veg: /\b(veg\w*|shaa?kahari|sabzi|sabji|ghas ?phoos)\b/, nonveg: /\b(non|nonveg|chicken|murg\w*|chikan|mutton|gosht|keema|meat|maas|fish|mach\w*|egg\w*|anda|ande|prawns?|seekh)\b/, jain: /\b(jain|pyaa?z|lehsun|lahsun|onion|garlic)\b/ };
  if (raw.diet && says(proof[raw.diet])) needs.diet = raw.diet;
  const inText = (w) => w && w.length > 2 && !GENERIC.test(w) && !Object.values(WISHES).some(([, re]) => re.test(w)) && t.includes(` ${w} `);
  const want = normalise(raw.want ?? '').trim(), skip = normalise(raw.skip ?? '').trim();
  if (inText(skip) && foodId(skip)) needs.avoid = [foodId(skip)];
  if (inText(want)) { const id = foodId(want) ?? raw.type; if (id && !needs.avoid?.includes(id)) { needs.cravings = [id]; Object.defineProperty(needs, 'foods', { value: [{ id, word: want }], enumerable: false }); } }
  const out = says(/\b(bahar|restaurant|cafe|hotel|dhaba|table|out|jaa?(?:te|ye|yenge|na|kar)|chal(?:te|o|ein|enge))\b/), home = says(/\b(ghar|mang\w*|deliver\w*|order\w*|room|hostel|home)\b/);
  if (raw.place === 'either' ? out && home : raw.place && out !== home) needs.mode = raw.place === 'either' ? 'either' : out ? 'out' : 'order';
  if (raw.wish === 'high_protein') { if (says(/\b(protein|gym|muscle|bulk\w*)\b/)) needs.protein = true; }
  else if (raw.wish && !(raw.wish === 'cheap' && needs.budget) && (raw.wish !== 'quick' || says(/\b(jaldi|bhook\w*|bhukh\w*|hungry|starving|fast|quick\w*|hurry|der|late|time)\b/))) needs.wishes = [raw.wish];
  for (const k of Object.keys(known)) delete needs[k]; // the instant reader is exact, so it wins
  if (says(/\b(kha\w*|food|eat|suggest\w*|bata\w*|dikha\w*|option\w*|order|bhook\w*|bacha|baki|left|coupon|vote|bill|split|else|aur)\b/))
    intent = { suggest_food: 'find', something_else: 'more', who_is_left: 'status', question_for_bot: t.includes('?') ? 'question' : null }[raw.ask] ?? null;
  return { needs, intent };
}

// ---------- shared checks ----------
const numbers = (s) => s.match(/\d+(?:\.\d+)?/g) ?? [];
const SUPER = { fastest: /fast\w*|quick\w*|sabse (?:jaldi|pehle|tez)|jaldi/i, toprated: /highest|best rat\w*|top[- ]rated|better rat\w*|higher rat\w*|rating (?:zyada|sabse)|sabse (?:accha|acchi|achha)/i, saving: /cheap\w*|sast\w*|most sav\w*|biggest (?:discount|saving)|sabse zyada (?:discount|off)/i, near: /nearest|closest|sabse (?:paas|kareeb)/i, everyone: /\b(?:both|dono|everyone|everybody|sabk\w*|sabhi|all of)\b/i };

/** True only if every number and every "fastest / best rated / cheapest / for both" claim is a fact about the pick. */
export function honest(why, facts, perks) {
  if (why.length < 8 || why.length > 190 || /[{}<>*_]/.test(why)) return false;
  const ok = new Set(numbers(facts));
  if (!numbers(why).every((n) => ok.has(n))) return false;
  return Object.entries(SUPER).every(([k, re]) => !re.test(why) || perks.includes(k));
}
const letters = 'ABCDEF';
const CHOOSE = {
  matchmaker: 'You are the Matchmaker for friends choosing food. All options already fit every diet and budget. Pick the one that meets the most wishes. Reply on one line: the letter, then one short friendly reason using only the facts given for that option.',
  mediator: 'You are the Mediator. Friends are tied between options. Pick the fairest one. Reply on one line: the letter, then one short friendly reason that is fair to both sides, using only the facts given for that option.',
};
const SHOT_Q = 'A: Pizza Hub. Delivery 40 min, rated 4.1. Wishes met: none. Missed: Aman dosa, Neha fast.\nB: Idli Stop. Delivery 20 min, rated 4.0. Wishes met: Aman dosa, Neha fast. Good: fastest.';
const SHOT = { en: 'B: Aman gets his dosa, and it arrives fastest for Neha.', hi: 'B: Aman ko dosa mil jayega, aur Neha ke liye sabse jaldi bhi yahi aayega.' };

const HOST = (hi, name, facts) => `You are ${name}, a fun friend who helps a group choose food. Reply in one short line, under 30 words, ${hi ? 'in Hinglish, Hindi written in English letters' : 'in English'}. For prices, places, people and rules, use only the facts below and copy names and numbers exactly. If the facts don't have it, say you don't know. For jokes or small talk, just be playful.

How it works:
- Options fit everyone's diet and budget. More than half the votes wins.
- The best coupon is applied automatically.
- Delivery fee is split equally. The rest follows what each person ordered.
- After voting, one person pays and the others get a UPI link for their share.
- The group meter turns red when budgets or tastes are too far apart.
- Demo only: sample restaurants, no real orders or bookings.
- Allergies cannot be filtered.
- Friends join with the room code or the Invite link. No login.

Right now:
${facts}`;
const HOST_SHOTS = {
  hi: [['kya yeh real order hai?', 'Nahi, yeh demo hai. Koi real order place nahi hota.'], ['coupon kaise lagega?', 'Sabse accha coupon apne aap lag jata hai, kuch karna nahi padta.'], ['aaj weather kaisa hai?', 'Weather ka mujhe nahi pata, par khane ka mausam toh hamesha hota hai!']],
  en: [['is this a real order?', 'No, this is a demo. No real order is placed.'], ['how do coupons work?', 'The best coupon is applied automatically, so there’s nothing to do.'], ['how is the weather?', 'No idea about the weather, but it’s always a good time to eat!']],
};
const plain = (s) => s.replace(/(\d),(?=\d{3}\b)/g, '$1');

export class Agents {
  constructor(llm) { this.llm = llm; }
  get on() { return !!this.llm?.on; }
  get model() { return this.llm?.model ?? null; }
  get cloud() { return !!this.llm?.cloud; }

  async listen(text, ctx) {
    const raw = JSON.parse(await this.llm.ask([{ role: 'system', content: LISTENER }, { role: 'user', content: JSON.stringify(text) }], { format: FORM, max: 110, urgent: true }));
    return { ...ground(raw, text, ctx), means: raw.means };
  }

  /** choices: [{ id, facts, perks, met }]. Returns { id, why } or null if the answer fails its checks. */
  async choose(role, choices, { hi, best = 0 }) {
    const sheet = choices.map((c, i) => `${letters[i]}: ${c.facts}`).join('\n');
    const out = await this.llm.ask([{ role: 'system', content: CHOOSE[role] }, { role: 'user', content: SHOT_Q }, { role: 'assistant', content: SHOT[hi ? 'hi' : 'en'] }, { role: 'user', content: sheet }], { stop: ['\n'] });
    const m = out.match(/^\W*([A-F])\b[\s:.)-]*(.+)$/);
    const c = m && choices[letters.indexOf(m[1])];
    if (!c || c.met < best) return null;
    const name = (x) => x.facts.split('. ')[0];
    let why = m[2].trim();
    if (choices.some((x) => x !== c && why.includes(name(x)))) return null; // the letter and the reason disagree
    if (why.startsWith(name(c))) why = why.slice(name(c).length).replace(/^[\s,:–—-]+/, ''); // the bot says the name itself
    why = why.charAt(0).toUpperCase() + why.slice(1);
    return honest(why, c.facts, c.perks) ? { id: c.id, why: /[.!?]$/.test(why) ? why : why + '.' } : null;
  }

  /**
   * Answers from facts gathered for this question. Every number has to come from a fact, and be said
   * together with the person, dish or place it belongs to. Text streams only while that stays true.
   */
  async answer(question, { hi, onText, name = 'SplitCheck', lines = [], before = null, best = null }) {
    const system = HOST(hi, name, lines.map((l) => `- ${l.text}`).join('\n') || '- Nobody has said what they want yet.'), said = new Set(numbers(plain(question)));
    const rules = new Set(numbers(HOST(hi, '', '')));
    const clean = (out) => { const o = plain(out).toLowerCase(); return numbers(o).every((n) => said.has(n) || (Number(n) < 10 && rules.has(n)) || lines.some((l) => numbers(plain(l.text)).includes(n) && l.names.some((x) => o.includes(x) || (x.includes(' ') && o.includes(x.split(' ').slice(0, 2).join(' ')))))); };
    const right = (out) => !best || out.toLowerCase().includes(best.name.toLowerCase()) || (out.includes(best.at) && numbers(plain(out)).includes(String(best.price)));
    let shown = '';
    const words = onText && !best && ((t) => { const cut = t.search(/\s\S*$/), w = t.slice(0, cut).trim(); if (cut > 0 && w.length > shown.length && w.length < 300 && clean(w)) { shown = w; onText(w); } });
    const past = before ? [{ role: 'user', content: before.q }, { role: 'assistant', content: before.a }] : [];
    const out = (await this.llm.ask([{ role: 'system', content: system }, ...HOST_SHOTS[hi ? 'hi' : 'en'].flatMap(([q, a]) => [{ role: 'user', content: q }, { role: 'assistant', content: a }]), ...past, { role: 'user', content: question }], { stop: ['\n'], max: 80, urgent: true, onText: words })).replace(/^["“]|["”]$/g, '').replace(/\*/g, '');
    return out.length > 3 && out.length < 320 && clean(out) && right(out) ? out : null;
  }
}
