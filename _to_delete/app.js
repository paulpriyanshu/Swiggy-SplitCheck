import { art } from './art.js';

const app = document.getElementById('app');
const CRAVINGS = { biryani: 'Biryani', pizza: 'Pizza', burger: 'Burger', chinese: 'Chinese', south: 'South Indian', north: 'North Indian', rolls: 'Rolls', chicken: 'Chicken', paneer: 'Paneer', mutton: 'Mutton', healthy: 'Healthy', dessert: 'Dessert' };
const WISHES = { spicy: 'Spicy', quick: 'Fast', top_rated: 'Top rated', cheap: 'Cheap', quiet: 'Less crowded' };
const DIETS = { veg: 'Veg', nonveg: 'Non-veg', jain: 'Jain' };
const MODES = { order: 'Order in', out: 'Go out', either: 'Either' };

// Text always goes in as text nodes; only our own constant SVG uses `html`.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter((x) => x != null && x !== false));
  return el;
}
const rs = (n) => '₹' + n.toLocaleString('en-IN');
const vegMark = (veg) => h('span', { class: 'mark', html: `<svg viewBox="0 0 16 16" role="img" aria-label="${veg ? 'Veg' : 'Non-veg'}"><rect x="1" y="1" width="14" height="14" rx="3" fill="#fff" stroke="${veg ? '#0f8a50' : '#a5371b'}" stroke-width="1.8"/>${veg ? '<circle cx="8" cy="8" r="3.6" fill="#0f8a50"/>' : '<path d="M8 4l4.2 7.4H3.8z" fill="#a5371b"/>'}</svg>` });
const star = () => h('span', { html: '<svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9.5" fill="#0f7a4c"/><path d="M10 4.6l1.6 3.4 3.7.4-2.8 2.5.8 3.7L10 12.8l-3.3 1.8.8-3.7-2.8-2.5 3.7-.4z" fill="#fff"/></svg>', style: 'display:flex' });
const ava = (p, tick) => h('span', { class: 'ava', style: `background:${p.color}`, 'aria-hidden': 'true' }, [...p.name][0].toUpperCase(),
  tick && h('span', { class: 'tick', html: '<svg viewBox="0 0 10 8"><path d="M1 4l3 3 5-6" fill="none" stroke="#fff" stroke-width="2.2"/></svg>' }));
const brand = () => h('div', { class: 'brand' }, h('img', { src: '/icon.svg', alt: '' }), h('span', {}, 'SplitCheck'));
function qr(text) { const q = window.qrcode(0, 'M'); q.addData(text); q.make(); return h('div', { class: 'qr', html: q.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) }); }
let toastTimer;
function toast(t) { const el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 4200); }

// One identity per tab, so you can play several people in several tabs.
const store = { get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { sessionStorage.setItem(k, v); } catch {} }, del: (k) => { try { sessionStorage.removeItem(k); } catch {} } };

let ws, S = null, messages = [], shareHost = null, code = null, token = null, retry = 0, entering = null, left = false;
let ui = null, draft = null, dirty = false, swap = null;
const payDraft = { upi: '', total: '' };

function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; if (entering) send(entering); else if (code && token) send({ type: 'join', code, token, name: store.get('name') ?? '' }); };
  ws.onmessage = (e) => receive(JSON.parse(e.data));
  ws.onclose = () => { if (left) return; if (ui) ui.offline.hidden = false; if (ui || entering) setTimeout(connect, Math.min(8000, 500 * 2 ** retry++)); };
}
function send(d) { if (ws?.readyState === 1) { ws.send(JSON.stringify(d)); return true; } toast('Not connected. Trying again…'); return false; }
function enter(d) { entering = d; left = false; if (ws?.readyState === 1) send(d); else if (!ws || ws.readyState > 1) connect(); }

function receive(d) {
  if (d.type === 'joined') {
    entering = null; code = d.code; token = d.token; shareHost = d.shareHost; messages = d.messages;
    store.set('token:' + code, token); history.replaceState(null, '', '/r/' + code);
    if (ui) { ui.offline.hidden = true; ui.log.replaceChildren(); typer.clear(); } else buildRoom();
    ui.nodes.clear(); typer.clear(); S = null;
  } else if (d.type === 'state') {
    const first = !S; S = d.state;
    if (first) { draft = null; dirty = false; messages.forEach((m) => addMessage(m, true)); renderForm(); }
    else if (!dirty) renderForm();
    renderState(); if (first && !S.proposal && !S.plan) scrollDown(true);
  } else if (d.type === 'message') { messages.push(d.message); addMessage(d.message); if (d.message.from === S?.me.id) scrollDown(true); }
  else if (d.type === 'stream') { const m = messages.find((x) => x.id === d.id); if (m) { m.text = d.text; if (d.done) delete m.streaming; } typer.update(d.id, d.text, d.done); if (S) showBusy(); }
  else if (d.type === 'swaps') { swap = { option: d.option, dishes: d.dishes }; refreshCards(); }
  else if (d.type === 'error') { if (ui) toast(d.text); else { entering = null; renderHome(d.text); } }
  else if (d.type === 'no-room' || d.type === 'removed') {
    if (code) store.del('token:' + code);
    const text = d.type === 'removed' ? 'You were removed from that room while offline.' : ui ? 'That room has closed. Start a new one.' : d.text;
    goHome(text);
  }
}
function goHome(text) { entering = null; ui = null; S = null; code = token = null; left = true; ws?.close(); ws = null; history.replaceState(null, '', '/'); renderHome(text); }

// ---------- home ----------
function renderHome(error) {
  const invited = location.pathname.match(/^\/r\/([^/]+)/)?.[1]?.toUpperCase() ?? '';
  const prev = { name: document.getElementById('name')?.value ?? store.get('name') ?? '', code: document.getElementById('code')?.value ?? invited };
  const name = h('input', { class: 'field', id: 'name', maxlength: 24, autocomplete: 'given-name', placeholder: 'What friends call you', value: prev.name, required: true });
  const codeIn = h('input', { class: 'field', id: 'code', maxlength: 8, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'Room code', 'aria-label': 'Room code', value: prev.code });
  const err = h('p', { class: 'err', role: 'alert' }, error ?? '');
  const go = (type) => {
    const n = name.value.trim();
    if (!n) { err.textContent = 'Enter your name first.'; return name.focus(); }
    if (type === 'join' && !codeIn.value.trim()) { err.textContent = 'Enter the room code.'; return codeIn.focus(); }
    err.textContent = ''; store.set('name', n); enter(type === 'join' ? { type, name: n, code: codeIn.value } : { type, name: n });
  };
  const joinRow = h('div', { class: 'codes' }, codeIn, h('button', { class: 'btn' + (invited ? '' : ' quiet'), type: invited ? 'submit' : 'button', onclick: invited ? null : () => go('join') }, 'Join'));
  codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go('join'); } });
  const form = h('form', { class: 'entry', novalidate: true, onsubmit: (e) => { e.preventDefault(); go(invited ? 'join' : 'create'); } },
    h('label', { for: 'name' }, 'Your name'), name,
    invited ? [h('div', { style: 'height:14px' }), joinRow, h('div', { class: 'or' }, 'or'), h('button', { class: 'btn quiet', type: 'button', style: 'margin:0', onclick: () => go('create') }, 'Start a new room')]
      : [h('button', { class: 'btn' }, 'Start a room'), h('div', { class: 'or' }, 'or join your friends'), joinRow], err);
  app.replaceChildren(h('div', { class: 'home' }, h('div', { class: 'plate l', html: art('biryani') }), h('div', { class: 'plate r', html: art('pizza') }),
    h('header', {}, brand()),
    h('main', {}, h('h1', {}, invited ? 'Your friends are picking food' : 'Dinner, decided together'),
      h('p', { class: 'lede' }, 'Everyone adds their budget, diet and craving. The bot finds one order or one table that works for all of you, then splits the bill.'), form),
    h('footer', {}, 'Concept prototype with sample restaurants. Not an official Swiggy product.')));
  if (!prev.name) name.focus();
}

// ---------- room ----------
function buildRoom() {
  const log = h('div', { class: 'log', role: 'log', 'aria-label': 'Group chat', tabindex: 0 });
  const input = h('input', { class: 'field', maxlength: 500, autocomplete: 'off', 'aria-label': 'Message', placeholder: 'Try “chicken khaunga, 200 ka budget”' });
  const form = h('form', { class: 'composer', onsubmit: (e) => { e.preventDefault(); const t = input.value.trim(); if (t && send({ type: 'chat', text: t })) input.value = ''; } },
    h('button', { class: 'btn quiet picks', type: 'button', onclick: () => sheet(true) }, 'My picks'), input, h('button', { class: 'btn' }, 'Send'));
  const formBox = h('div'), people = h('section', { class: 'people' }), crew = h('section', { class: 'people crew', 'aria-label': 'Agents' });
  const side = h('aside', { class: 'side', 'aria-label': 'Your picks and who’s here' }, formBox, people, crew,
    h('div', { class: 'foot' }, h('button', { class: 'link', onclick: () => { if (confirm('Leave this room? Your picks will be removed.')) { send({ type: 'leave' }); store.del('token:' + code); goHome(); } } }, 'Leave room')));
  const offline = h('div', { class: 'offline', role: 'status', hidden: true }, 'Connection lost. Reconnecting…');
  const top = h('header', { class: 'top' }, brand(), h('div', { class: 'code' }, h('span', {}, 'Room'), h('b', {}, code)), h('button', { class: 'btn small', onclick: invite }, 'Invite'));
  const typing = h('div', { class: 'msg', hidden: true }, botAva(), h('div', { class: 'who' }), h('div', { class: 'text dots', 'aria-label': 'Working' }, h('i'), h('i'), h('i')));
  ui = { log, input, side, formBox, people, crew, offline, typing, nodes: new Map() };
  app.replaceChildren(h('div', { class: 'room' }, h('div', {style:'grid-column:1/-1'}, offline, top), h('section', { class: 'chat' }, log, form), side));
  side.addEventListener('keydown', (e) => { if (e.key === 'Escape') sheet(false); });
}
document.addEventListener('click', (e) => { if (ui?.side.classList.contains('open') && !ui.side.contains(e.target) && !e.target.closest('.picks') && document.contains(e.target)) sheet(false); });
function sheet(open) { ui.side.classList.toggle('open', open); if (open) ui.side.querySelector('button, input')?.focus(); }
const AGENT = { listener: 'Listener', scout: 'Scout', matchmaker: 'Matchmaker', mediator: 'Mediator', dispatcher: 'Dispatcher', host: 'Host' };
const botAva = () => h('span', { class: 'ava bot', 'aria-hidden': 'true' }, h('img', { src: '/icon.svg', alt: '' }));
function scrollDown(force) { const l = ui.log; if (force || l.scrollHeight - l.scrollTop - l.clientHeight < 260) requestAnimationFrame(() => { l.scrollTop = l.scrollHeight; }); }

async function copy(text, done) {
  try { await navigator.clipboard.writeText(text); } catch {
    const host = document.querySelector('dialog[open]') ?? document.body;
    const t = h('textarea', { style: 'position:fixed;opacity:0' }); t.value = text; host.append(t); t.select(); document.execCommand('copy'); t.remove();
  }
  toast(done);
}
function invite() {
  const link = `${shareHost ?? location.origin}/r/${code}`;
  const d = h('dialog', { 'aria-label': 'Invite friends' }, h('h2', {}, 'Invite friends'), h('p', { class: 'big' }, code), h('p', {}, 'Scan to join, or share the link. No login needed.'), qr(link),
    h('div', { class: 'acts' }, h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: 'https://wa.me/?text=' + encodeURIComponent(`Let’s decide food here: ${link}`) }, 'Share on WhatsApp'),
      h('button', { class: 'btn quiet', onclick: (e) => { copy(link, 'Link copied'); e.target.textContent = 'Link copied'; } }, 'Copy link'), h('button', { class: 'link', onclick: () => d.close() }, 'Close')));
  d.addEventListener('close', () => d.remove()); d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  document.body.append(d); d.showModal();
}

function renderForm() {
  const n = S.me.needs;
  if (!dirty) draft = { budget: n.budget ?? 300, diet: n.diet, protein: n.protein, cravings: [...n.cravings], avoid: [...n.avoid], wishes: [...n.wishes], mode: n.mode };
  const focus = document.activeElement?.dataset?.k;
  const touch = (f) => () => { f(); dirty = true; renderForm(); };
  const toggle = (arr, x) => (arr.includes(x) ? arr.filter((y) => y !== x) : [...arr, x]);
  const radios = (label, opts, key) => h('fieldset', {}, h('legend', {}, label), h('div', { class: 'chips', role: 'radiogroup', 'aria-label': label },
    Object.entries(opts).map(([k, t]) => h('button', { type: 'button', class: 'chip', role: 'radio', 'data-k': key + k, 'aria-checked': String(draft[key] === k), onclick: touch(() => { draft[key] = k; }) }, key === 'diet' && vegMark(k !== 'nonveg'), t)),
    key === 'diet' && h('button', { type: 'button', class: 'chip', 'data-k': 'protein', 'aria-pressed': String(draft.protein), onclick: touch(() => { draft.protein = !draft.protein; }) }, 'High protein')));
  const num = h('input', { class: 'field', type: 'number', inputmode: 'numeric', min: 50, max: 10000, 'aria-label': 'Budget cap in rupees', value: draft.budget, 'data-k': 'num' });
  const range = h('input', { type: 'range', min: 100, max: 1500, step: 25, 'aria-label': 'Budget cap', 'data-k': 'range' }); range.value = draft.budget;
  const set = (src, other) => () => { draft.budget = src.value; other.value = src.value; dirty = true; };
  num.oninput = set(num, range); range.oninput = set(range, num);
  ui.formBox.replaceChildren(h('form', { novalidate: true, onsubmit: (e) => {
    e.preventDefault();
    if (!draft.diet) return toast('Pick veg, non-veg or Jain first.');
    if (send({ type: 'needs', needs: { ...draft, budget: Number(draft.budget) } })) { dirty = false; sheet(false); }
  } },
    h('div', { class: 'head' }, h('h2', {}, 'Your picks'), h('button', { type: 'button', class: 'link close', onclick: () => sheet(false) }, 'Close')),
    radios('What do you eat?', DIETS, 'diet'),
    h('fieldset', {}, h('legend', {}, 'Most you’ll spend'), h('div', { class: 'budget' }, range, h('div', { class: 'rupee' }, h('span', {}, '₹'), num)), h('p', { class: 'hint' }, 'Includes delivery and taxes. Only you can see this.')),
    h('fieldset', {}, h('legend', {}, 'Craving anything?'), h('div', { class: 'chips' }, Object.entries(CRAVINGS).map(([k, t]) =>
      h('button', { type: 'button', class: 'chip', 'data-k': 'c' + k, 'aria-pressed': String(draft.cravings.includes(k)), onclick: touch(() => { draft.cravings = toggle(draft.cravings, k); draft.avoid = draft.avoid.filter((x) => x !== k); }) }, t))),
      draft.avoid.length > 0 && h('p', { class: 'hint' }, `Avoiding ${draft.avoid.map((x) => CRAVINGS[x]).join(', ')}. `, h('button', { type: 'button', class: 'link', onclick: touch(() => { draft.avoid = []; }) }, 'Clear'))),
    h('fieldset', {}, h('legend', {}, 'What matters?'), h('div', { class: 'chips' }, Object.entries(WISHES).map(([k, t]) =>
      h('button', { type: 'button', class: 'chip', 'data-k': 'w' + k, 'aria-pressed': String(draft.wishes.includes(k)), onclick: touch(() => { draft.wishes = toggle(draft.wishes, k); }) }, t)))),
    radios('Where?', MODES, 'mode'),
    h('button', { class: 'btn wide' }, 'Save my picks')));
  if (focus) ui.formBox.querySelector(`[data-k="${focus}"]`)?.focus();
}

function renderState() {
  const done = S.people.filter((p) => p.ready).length;
  const desc = (p) => {
    if (!p.ready) return p.needs.diet || p.hasBudget ? 'Almost done' : 'Still choosing';
    const n = p.needs; return [DIETS[n.diet], n.protein && 'high protein', ...n.cravings.map((c) => CRAVINGS[c]), ...n.avoid.map((c) => 'no ' + CRAVINGS[c]), ...n.wishes.map((w) => WISHES[w].toLowerCase()), n.mode !== 'either' && MODES[n.mode].toLowerCase()].filter(Boolean).join(', ');
  };
  ui.people.replaceChildren(h('h2', {}, `${done} of ${S.people.length} ready`), h('ul', {}, S.people.map((p) => h('li', { class: 'person' + (p.online ? '' : ' away') }, ava(p, p.ready),
    h('div', {}, h('b', {}, p.name + (p.id === S.me.id ? ' (you)' : '')), h('small', {}, desc(p) + (p.online ? '' : ', offline'))),
    !p.online && h('button', { class: 'link', 'aria-label': `Remove ${p.name}`, onclick: () => send({ type: 'remove', id: p.id }) }, 'Remove')))),
    !S.plan && done > 0 ? h('button', { class: 'btn quiet wide', style: 'margin-top:20px', onclick: () => { send({ type: 'find' }); sheet(false); } }, S.proposal ? 'Search again' : done < S.people.length ? 'Find food without waiting' : 'Find food') : '');
  if (swap && !S.proposal?.options.some((o) => o.id === swap.option)) swap = null;
  refreshCards();
  ui.crew.replaceChildren(h('h2', {}, 'Agents'), h('p', { class: 'hint' }, S.model ? `Running on ${S.model}, on the host’s computer` : 'Basic mode. Start Ollama on the host’s computer for Gemma.'),
    h('ul', {}, S.crew.map((c) => h('li', { class: 'agent' + (c.busy ? ' busy' : '') }, h('div', {}, h('b', {}, c.name), h('small', {}, c.does)), h('span', {}, c.busy ? 'Working' : c.ms != null ? `${(c.ms / 1000).toFixed(1)}s` : '')))));
  showBusy();
  if (ui.log.lastChild !== ui.typing) ui.log.append(ui.typing);
}
// The dots step aside once the Host's own words start arriving.
function showBusy() {
  const writing = messages.some((m) => m.streaming), busy = S.crew.filter((c) => c.busy && !(writing && c.id === 'host'));
  ui.typing.hidden = !busy.length;
  ui.typing.querySelector('.who').textContent = busy.map((c) => c.name).join(' and ');
  if (busy.length) scrollDown();
}

// Writes bot messages out one at a time, in order. A message still coming from
// the model just has a target that keeps growing.
const typer = {
  line: [], last: 0, ticking: false,
  clear() { this.line = []; },
  add(item) { this.line.push(item); item.el.classList.add('typing'); item.el.hidden = this.line.length > 1; if (document.hidden || calm.matches) this.flush(); else this.start(); },
  update(id, text, done) {
    const it = this.line.find((x) => x.id === id);
    if (!it) { const n = ui?.nodes.get(id); if (n) n.el.querySelector('.say').textContent = text; return; }
    if (!text.startsWith(it.text.slice(0, it.shown))) it.shown = 0; // replaced after a failed check
    it.text = text; it.done = done;
    if (document.hidden || calm.matches) this.flush(); else this.start();
  },
  start() { if (this.ticking) return; this.ticking = true; this.last = performance.now(); requestAnimationFrame((t) => this.tick(t)); },
  tick(now) {
    const it = this.line[0], dt = Math.min(100, Math.max(0, now - this.last)) / 1000; this.last = now;
    if (!it) { this.ticking = false; return; }
    it.shown = Math.min(it.text.length, it.shown + dt * 95 * this.line.length);
    it.say.textContent = it.text.slice(0, Math.floor(it.shown));
    scrollDown();
    if (it.shown >= it.text.length) { if (it.done) this.finish(it); else { this.ticking = false; return; } }
    requestAnimationFrame((t) => this.tick(t));
  },
  finish(it) { this.line.shift(); it.say.textContent = it.text; it.el.hidden = false; it.el.classList.remove('typing'); it.after?.(); if (this.line[0]) this.line[0].el.hidden = false; },
  flush() { for (const it of [...this.line]) { if (!it.done) { it.shown = it.text.length; it.el.hidden = false; it.say.textContent = it.text; } else { this.line = this.line.filter((x) => x !== it); this.line.unshift(it); this.finish(it); } } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)');
document.addEventListener('visibilitychange', () => { if (document.hidden && ui) typer.flush(); });
const tag = (m) => m.mention && h('span', { class: 'mention' + (m.mention.id === S?.me.id ? ' me' : '') }, '@' + m.mention.name);

function addMessage(m, instant) {
  if (ui.nodes.has(m.id)) return;
  let el;
  if (m.kind === 'note') el = h('p', { class: 'note' }, m.text);
  else if (m.kind === 'chat' && m.from === S?.me.id) el = h('div', { class: 'msg mine' }, h('div', { class: 'text' }, m.text));
  else {
    const bot = m.kind === 'bot', extra = (m.proposal || m.plan) && h('div', { class: 'extra' + (m.plan ? ' planbox' : '') });
    el = h('div', { class: 'msg' + (extra ? ' full' : '') + (m.to ? ' private' : '') }, bot ? botAva() : ava(m), h('div', { class: 'who' }, bot ? (AGENT[m.agent] ?? 'SplitCheck') + (m.to ? ', only you can see this' : '') : m.name), h('div', { class: 'text' }, tag(m), m.mention && ' ', h('span', { class: 'say' }, bot && (!instant || m.streaming) ? '' : m.text)));
    if (m.raise) el.append(h('div', { class: 'extra' }, h('button', { class: 'btn small', onclick: (e) => { if (send({ type: 'needs', needs: { budget: m.raise } })) { e.target.disabled = true; dirty = false; } } }, `Raise my cap to ${rs(m.raise)}`)));
    if (extra) el.append(extra);
  }
  ui.nodes.set(m.id, { el, m });
  ui.log.insertBefore(el, ui.typing.parentNode === ui.log ? ui.typing : null);
  if (m.proposal || m.plan) refreshCards();
  // Cards appear once the sentence is out, and start at their top.
  const settle = () => { if (m.proposal || m.plan) requestAnimationFrame(() => { if (ui) ui.log.scrollTop += el.getBoundingClientRect().top - ui.log.getBoundingClientRect().top - 12; }); else scrollDown(); };
  if (m.kind === 'bot' && (!instant || m.streaming)) typer.add({ id: m.id, el, say: el.querySelector('.say'), text: m.text, shown: 0, done: !m.streaming, after: settle });
  else settle();
}

function refreshCards() {
  if (!S) return;
  const a = document.activeElement, key = a?.dataset?.k, sel = a?.selectionStart;
  for (const { el, m } of ui.nodes.values()) {
    if (!m.proposal && !m.plan) continue;
    const box = el.querySelector(':scope > .extra');
    const live = m.proposal ? S.proposal?.id === m.proposal && !S.plan : S.plan?.id === m.plan;
    const x = box.querySelector('.opts')?.scrollLeft ?? 0;
    box.hidden = !live;
    box.replaceChildren(...(live ? (m.proposal ? proposalCards() : [planCard()]) : []));
    const o = box.querySelector('.opts'); if (o && x) o.scrollLeft = x;
  }
  if (key && !document.contains(a)) { const n = ui.log.querySelector(`[data-k="${CSS.escape(key)}"]`); if (n) { n.focus({ preventScroll: true }); try { n.setSelectionRange(sel, sel); } catch {} } }
}

const person = (id) => S.people.find((p) => p.id === id) ?? S.plan?.people.find((p) => p.id === id) ?? { name: 'Someone', color: '#555' };
function picture(o, badge) {
  const c = o.bill?.coupon;
  return h('div', { class: 'pic' + (o.kind === 'dineout' ? ' out' : '') }, h('div', { html: art(o.restaurant.art) }), h('span', { class: 'kind' }, o.kind === 'order' ? 'Delivery' : 'Dineout'), badge && h('span', { class: 'kind pick' }, badge),
    h('span', { class: 'off' }, o.kind === 'dineout' ? `${o.restaurant.offPct}% off the bill` : c ? `₹${c.off} off applied` : ''));
}
const meta = (r, o) => [h('div', { class: 'meta' }, star(), `${r.rating.toFixed(1)}, ${o.kind === 'order' ? `${r.eta} mins` : `${r.km} km away`}`), h('p', { class: 'cuis' }, r.cuisines.join(', '))];
const CROWD = { calm: 'Not busy', busy: 'Busy', rush: 'Rush' };
// Three bars fill up as the kitchen does; the words say the same thing.
const meter = (level) => h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
function crowd(o) {
  const l = o.load;
  if (o.kind === 'order') return h('p', { class: 'crowd ' + l.level }, meter(), l.level === 'calm' ? 'Not busy, on usual time' : `${CROWD[l.level]}: ${l.queue} orders in the kitchen, about ${l.extra} mins extra`);
  const s = o.slots.find((x) => x.id === l.best);
  return h('p', { class: 'crowd ' + l.level }, meter(), l.level === 'rush' ? `Packed all evening, food about ${l.extra} mins late` : `Least crowded at ${s.time}, ${s.full}% full`);
}
const slotText = (s) => [h('span', {}, s.time), h('small', {}, { calm: 'Quiet', busy: 'Busy', rush: 'Packed' }[s.level])];
const clockTime = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
const bill = (b) => h('div', { class: 'sum' }, row('Items', rs(b.subtotal)), b.coupon && row(`Coupon ${b.coupon.code}`, '−' + rs(b.coupon.off), 'save'), row('Delivery, packaging, platform', rs(b.fixed)), row('GST', rs(b.gst)), row('Total', rs(b.total), 'total'));
const row = (a, b, c) => h('div', { class: c }, h('span', {}, a), h('span', {}, b));

function lines(o, canSwap) {
  return h('ul', { class: 'lines me-first' }, o.lines.map((l) => {
    const self = l.memberId === S.me.id, open = canSwap && self && swap?.option === o.id;
    return h('li', { class: self ? 'self' : '' }, vegMark(l.dish.veg), h('div', {}, h('span', {}, l.dish.name), h('small', {}, self ? 'You' : person(l.memberId).name),
      canSwap && self && h('button', { class: 'link', 'data-k': 'sw' + o.id, 'aria-expanded': String(!!open), onclick: () => { if (open) { swap = null; refreshCards(); } else send({ type: 'swaps', option: o.id }); } }, open ? 'Keep this' : 'Change dish')),
      h('b', {}, rs(l.share)),
      open && h('div', { class: 'swap' }, swap.dishes.length ? swap.dishes.map((d) => h('button', { onclick: () => { swap = null; send({ type: 'swap', option: o.id, dish: d.id }); } }, vegMark(d.veg), h('span', {}, d.name), h('span', {}, rs(d.price))))
        : h('small', {}, 'Nothing else here fits your picks and everyone’s budget.')));
  }));
}
function proposalCards() {
  const P = S.proposal, can = P.eaters.includes(S.me.id);
  return [h('div', { class: 'opts' }, P.options.map((o) => {
    const pick = P.pick?.id === o.id, votes = Object.entries(P.votes).filter(([, v]) => v === o.id).map(([id]) => person(id)), mine = P.votes[S.me.id] === o.id;
    return h('article', { class: 'opt' + (mine ? ' mine' : '') }, picture(o, pick && `${P.pick.by}’s pick`), h('div', { class: 'body' }, h('h3', {}, o.restaurant.name), meta(o.restaurant, o), crowd(o),
      o.met.length + o.missed.length > 0 && h('p', { class: 'fit', title: o.missed.length ? 'Missing: ' + o.missed.join(', ') : null }, `${o.met.length} of ${o.met.length + o.missed.length} wishes matched`),
      o.kind === 'order' ? [lines(o, true), bill(o.bill)]
        : [h('div', { class: 'sum' }, row('About each, after discount', rs(o.perHead)), row(`About, for ${P.eaters.length}`, rs(o.total), 'total')), h('p', { class: 'cuis', style: 'margin-top:12px' }, `${o.slots[0].day}, free at`), h('div', { class: 'slots' }, o.slots.map((s) => h('span', { class: 'slot ' + s.level }, slotText(s))))],
      h('div', { class: 'voters' }, votes.length > 0 && h('span', { class: 'stack' }, votes.map((p) => ava(p))), votes.length ? `${votes.length} of ${P.needed} votes needed` : `Needs ${P.needed} vote${P.needed > 1 ? 's' : ''} to win`),
      h('button', { class: 'btn wide' + (mine ? '' : ' quiet'), 'data-k': 'v' + o.id, 'aria-pressed': String(mine), disabled: !can, onclick: () => send({ type: 'vote', option: o.id }) }, mine ? 'Voted' : 'Vote for this')));
  })), h('button', { class: 'btn quiet small more', onclick: () => send({ type: 'find', more: true }) }, 'Something else')];
}

function planCard() {
  const p = S.plan, o = p.option, me = S.me.id, inPlan = p.people.some((x) => x.id === me), order = o.kind === 'order';
  const kids = [h('h3', {}, o.restaurant.name), meta(o.restaurant, o), !p.ref && crowd(o)];
  if (p.alt && !p.ref) {
    const a = p.alt.option, mine = !!p.alt.votes[me], n = Object.keys(p.alt.votes).length, share = order ? a.lines.find((l) => l.memberId === me) : null;
    kids.push(h('section', { class: 'alt' }, h('h4', {}, order ? `Faster: ${a.restaurant.name}` : `Calmer: ${a.restaurant.name}`),
      h('p', {}, order ? `${a.restaurant.eta} mins instead of ${o.restaurant.eta}, ${rs(a.bill.total)} in total` : `Rated ${a.restaurant.rating.toFixed(1)}, about ${rs(a.perHead)} each`), crowd(a),
      share && h('p', { class: 'cuis' }, `You’d get ${share.dish.name} for ${rs(share.share)}`),
      h('div', { class: 'acts' }, h('button', { class: 'btn' + (mine ? '' : ' quiet'), 'data-k': 'alt', 'aria-pressed': String(mine), disabled: !inPlan, onclick: () => send({ type: 'switch' }) }, mine ? 'Voted to switch' : 'Vote to switch'), h('span', { class: 'cuis' }, `${n} of ${p.alt.needed} votes`))));
  }
  if (order) kids.push(lines(o, false), bill(o.bill));
  if (!order) {
    if (!p.ref) kids.push(step('Pick a time', h('p', { class: 'cuis' }, `${o.slots[0].day}, table for ${p.people.length}`), h('div', { class: 'slots' }, o.slots.map((s) => h('button', { class: 'slot ' + s.level, disabled: !inPlan, onclick: () => send({ type: 'book', slot: s.id }) }, slotText(s))))));
    else kids.push(h('p', { class: 'done' }, `${p.slot.day} at ${p.slot.time}, table for ${p.people.length}. Demo booking ${p.ref}.`));
  }
  if ((order || p.ref) && !p.payer && inPlan) {
    const upi = h('input', { class: 'field', 'data-k': 'upi', placeholder: 'name@okbank', autocapitalize: 'none', spellcheck: 'false', autocomplete: 'off', value: payDraft.upi, oninput: (e) => { payDraft.upi = e.target.value; } });
    const total = h('input', { class: 'field', 'data-k': 'total', inputmode: 'numeric', placeholder: String(o.total ?? ''), value: payDraft.total, oninput: (e) => { payDraft.total = e.target.value; } });
    kids.push(step(order ? 'Who’s paying for the order?' : 'After the meal, who paid?', h('form', { class: 'payform', onsubmit: (e) => { e.preventDefault(); send({ type: 'pay', upi: upi.value, total: total.value.replace(/[₹,\s]/g, '') }); } },
      !order && h('label', {}, 'Bill total in rupees', total), h('label', {}, 'Your UPI ID, so friends can pay you back', upi), h('button', { class: 'btn' }, order ? 'I’ll pay, split it' : 'I paid, split it'))));
  }
  if (p.split) {
    const mine = p.split.find((s) => s.id === me);
    if (p.payer.id === me) {
      if (p.split.length > 1) kids.push(step('Coming back to you', h('ul', { class: 'owed' }, p.split.filter((s) => s.id !== me).map((s) => h('li', {}, ava(person(s.id)), h('span', {}, s.name), h('b', {}, rs(s.amount)),
        h('button', { class: p.paid[s.id] ? 'paid' : 'link', onclick: () => send({ type: 'paid', id: s.id }) }, p.paid[s.id] ? 'Received' : 'Mark received'))))));
      if (order && !p.ref) kids.push(h('div', { class: 'acts' }, h('button', { class: 'btn', onclick: () => send({ type: 'place', anyway: !!p.late }) }, p.late ? `Place anyway, ${o.restaurant.eta} mins` : `Place demo order, ${rs(o.bill.total)}`)));
    } else if (mine) {
      const link = `upi://pay?pa=${encodeURIComponent(p.payer.upi)}&pn=${encodeURIComponent(p.payer.name)}&am=${mine.amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent('SplitCheck ' + o.restaurant.name)}`;
      kids.push(step(`Pay ${p.payer.name}`, p.paid[me] ? h('p', { class: 'paid' }, `${rs(mine.amount)} marked as paid`) : h('div', { class: 'due' }, h('div', {}, h('div', { class: 'amt' }, rs(mine.amount)), h('p', { class: 'cuis' }, `to ${p.payer.upi}`)), qr(link)),
        h('div', { class: 'acts' }, !p.paid[me] && h('a', { class: 'btn', href: link }, 'Open UPI app'), h('button', { class: 'btn quiet', onclick: () => send({ type: 'paid', id: me }) }, p.paid[me] ? 'Undo' : 'I’ve paid'))));
    }
  }
  if (order && p.ref) kids.push(h('p', { class: 'done' }, `Demo order ${p.ref} placed. A real one would arrive around ${clockTime(p.due)}.`));
  if (!p.ref && !Object.keys(p.paid).length) kids.push(h('p', { style: 'margin-top:14px' }, h('button', { class: 'link', onclick: () => send({ type: 'reopen' }) }, 'Reopen voting')));
  return h('article', { class: 'plan' }, picture(o), h('div', { class: 'body' }, kids));
}
const step = (title, ...kids) => h('section', { class: 'step' }, h('h4', {}, title), kids);

// ---------- start ----------
const path = location.pathname.match(/^\/r\/([^/]+)/)?.[1]?.toUpperCase();
if (path && store.get('token:' + path)) { code = path; token = store.get('token:' + path); entering = { type: 'join', code, token, name: store.get('name') ?? '' }; connect(); }
else renderHome();
