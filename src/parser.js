// Instant reader for English, Hindi-in-English-letters and the usual typos.
// It is deliberately cautious: it would rather leave a message to the Listener
// agent (src/agents) than save the wrong thing for somebody.

export const CRAVINGS = {
  biryani: ['Biryani', /biry?i?yani|biriyani|briyani|biryaani|pulao/], pizza: ['Pizza', /pizzas?/], burger: ['Burger', /burgers?/],
  chinese: ['Chinese', /chinese|noodles?|hakka|manchurian|momos?|chow ?mein|chaumin|fried rice/],
  south: ['South Indian', /south indian|dosas?|dosai|idlis?|uttapam|sambh?ar/], north: ['North Indian', /north indian|butter chicken|dal makhani|dal|daal|naan|rotis?|thali|tandoori|kebabs?|rajma|chole|khichdi|khichri|kadhi|parathas?/],
  rolls: ['Rolls', /rolls?|kathi|wraps?|shawarma|frankie/], healthy: ['Healthy', /healthy|salads?|light (?:food|meal|khana|khaana)|halka|pett? kharab|upset stomach/], dessert: ['Dessert', /desserts?|ice ?cream|cake|brownies?|something sweet|meetha|mithai/],
  chicken: ['Chicken', /chicken|murga|murgh?|chikan/], mutton: ['Mutton', /mutton|gosht/], paneer: ['Paneer', /paneer|panir/],
};
export const WISHES = {
  spicy: ['spicy', /spicy|teekha|tikha|teekhi|masaledar|chatpata/], quick: ['fast', /quick(?:ly)?|fast|jaldi|asap/],
  top_rated: ['top rated', /(?:good|nice|best|top|fancy|ache|acche|accha|achha|acha|achhe|badhiya|mast) (?:si |sa |se )?(?:wali |wale |wala )?(?:restaurants?|place|jagah|cafe|hotel)|top rated|best rated/],
  mild: ['not spicy', /(?:non|not|no|less|kam|without) ?-?(?:too |very |zyada )?(?:spicy|spice|spices|teekha|tikha|teekhi|mirchi?)|(?:spicy|teekha|tikha|teekhi|mirchi?)(?: bilkul| zyada)? (?:nahi|mat|kam)|mild|pheeka/],
  fancy: ['premium', /fancy|premium|high ?-?end|luxury|royal|expensive (?:food|khana|khaana|restaurant|place|jagah|wala|order)|(?:mehe?nga|mehe?nge)(?: sa| wala)? (?:khana|khaana|food|order|chahiye)/],
  cheap: ['cheap', /cheap(?:est)?|sasta|saste|sasti|affordable/],
  quiet: ['less crowded', /(?:kam|less|no) (?:bheed|bhid|bhee?r|rush|crowd(?:ed)?)|not (?:too )?crowded|(?:bheed|bhid|rush|crowd) (?:kam|na|nahi) (?:ho|chahiye)|shaant|peaceful/],
};

const VOCAB = ['budget', 'chicken', 'biryani', 'paneer', 'pizza', 'burger', 'noodles', 'mutton', 'protein', 'spicy', 'restaurant', 'delivery', 'vegetarian', 'dessert', 'chinese', 'healthy', 'tandoori', 'shawarma'];
const FIX = { tk: 'tak', tkk: 'tak', h: 'hai', hh: 'hai', p: 'pe', nhi: 'nahi', nahin: 'nahi', nai: 'nahi', ni: 'nahi', mei: 'me', mein: 'me', krle: 'kar le', krlo: 'kar lo', krdo: 'kar do', krna: 'karna', krlunga: 'kar lunga', krte: 'karte', chaiye: 'chahiye', chahie: 'chahiye', chahye: 'chahiye', chaie: 'chahiye', bhar: 'bahar', baahar: 'bahar', mai: 'main', mn: 'mann', man: 'mann', khunga: 'khaunga', khaenge: 'khayenge' };
const KEEP = new Set(['chicken', 'chikan', 'spice', 'sides']);

function near(a, b) { // one typo: swap, insert, drop or replace
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
const SAU = { ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9 };

export function normalise(text) {
  let t = text.toLowerCase().replace(/’/g, "'").replace(/@split\w*/g, ' ').replace(/(\d),(\d{3})\b/g, '$1$2').replace(/[,.!;()"“”]+(?=\s|$)|[,!;()"“”]/g, ' ');
  t = t.replace(/\bch(?:ow|au|ao) ?m(?:ein|een|in|ien)\b/g, 'chowmein'); // before "mein" turns into "in"
  t = t.split(/\s+/).filter(Boolean).map((w) => {
    if (Object.hasOwn(FIX, w)) return FIX[w];
    if (w.length >= 5 && !KEEP.has(w) && /^[a-z]+$/.test(w) && !VOCAB.includes(w)) return VOCAB.find((v) => near(w, v)) ?? w;
    return w;
  }).join(' ');
  t = t.replace(/\b(\d+(?:\.\d)?)k\b/g, (_, n) => String(Math.round(n * 1000)))
    .replace(new RegExp(`\\b(${Object.keys(SAU).join('|')}) ?sau\\b`, 'g'), (_, w) => String(SAU[w] * 100)).replace(/\b(?:ek )?ha[zj]aa?r\b/g, '1000');
  return ` ${t} `;
}

const PRE = "(?:no|not|don'?t want|dont want|don'?t like|don'?t eat|hate|avoid|except|without|anything but|never|tired of|bored of)(?: (?:any|more|the|a|an|to|eat|want|go for|in the mood for|feeling|that|really|have))*";
const FILL = '(?: (?:to|toh|bilkul|abhi|aaj|ab|yaar|bhai|khana|khaana|khaunga|khaungi|khate|khata|khati|khane|kha|ka|ki|mann|wann?a|chahiye|bahut|wagera|main|mujhe))*';
const has = (t, src) => new RegExp(`\\b(?:${src})\\b`).test(t);
const negated = (t, src) => new RegExp(`\\b${PRE} (?:${src})\\b|\\b(?:${src})${FILL} (?:nahi|mat|se bore|se pak)\\b`).test(t);

const CUE = /\b(i|i'?m|im|me|my|mera|meri|mere|mujhe|main|hum|hume|want|wanna|crav\w*|feel(ing)? like|chahiye|kha\w*|lunga|lungi|lenge|lena|mann|chalega|chalegi|chalenge|chalo|chalte|chalein|karte|under|max|budget|within|upto|up to|let'?s|lets|only|prefer|mood|bro|bhai|yaar|get|order|mang\w*|set|ho jaye)\b/;
const OTHERS = /\b(he|she|they|his|her|their|you|your|uska|uski|usko|uske|unka|unki|unko|tu|tum|tera|teri|tujhe|tumhara|tumhe|aap|yesterday|last (time|night|week)|was|were|had|used to|remember|tha|thi|khaya|khayi)\b/;
const HINDI = /\b(hai|hain|hu|hoon|ka|ki|ke|ko|kya|kaise|kaun|kab|kahan|mera|meri|mere|mujhe|nahi|mat|aur|bhi|toh|bhai|yaar|chahiye|kha\w{2,}|lunga|lungi|chalo|chalte|karte|kar|karo|karna|tak|wala|wali|kuch|bahar|accha|acha|ache|thike?|theek|sahi|batao|dikhao|bhook|sasta|mehnga|aaj|paise|kitna|hum|sab|suna|sunao|kisme|kaunsa|bolo|tu|tum)\b/g;
export const isHinglish = (text) => (normalise(text).match(HINDI) ?? []).length >= 1;
export const mentions = (text, names) => names.some((n) => n.length > 1 && normalise(text).includes(` ${n.toLowerCase()} `));
export const aboutOthers = (text, names = []) => OTHERS.test(normalise(text)) || mentions(text, names);

/** Numbers that could be money: times, head counts and weights are dropped. */
export const moneyText = (t) => t.replace(/\b(\d+)(?::\d\d)? ?(am|pm|baje|min\w*|people|ppl|log|logo|of us|friends|dost|km|g|grams?|pieces?|pcs)\b/g, ' ');
const inRange = (n) => n >= 50 && n <= 10000;

export function parseNeeds(text, { otherNames = [] } = {}) {
  const addressed = /@split\w*/i.test(text);
  const t = normalise(text), words = t.trim().split(' ').length;
  const unsupported = [['allerg\\w*', 'allergies'], ['vegan', 'vegan'], ['gluten\\w*', 'gluten-free'], ['lactose\\w*|dairy free', 'dairy-free'], ['halal', 'halal']].filter(([r]) => has(t, r)).map(([, n]) => n);
  const out = {};
  const listening = addressed || (words <= 4 && !t.includes('?')) || CUE.test(t) || has(t, 'bahar|dine out|dineout');
  if (aboutOthers(text, otherNames)) return { needs: out, unsupported };

  const money = moneyText(t);
  const range = money.match(/\b(\d{2,5}) ?(?:-|to|se) ?(?:₹|rs ?)?(\d{2,5})\b/);
  const m = range ? [0, range[2]]
    : money.match(/(?:₹|\brs\.? ?|\binr ?|\bunder |\bbelow |\bwithin |\bmax(?:imum)? |\bup ?to |\bbudget(?: [a-z']+){0,6} )(?:₹|rs\.? ?)?(\d{2,5})\b/)
      || money.match(/\b(\d{2,5}) ?(?:₹|rs\b|\/-|bucks|rupees|rupaye|rupay|max\b|tak\b|(?:ke |se )?(?:andar|niche|neeche)\b|se (?:zyada|jyada|upar|kam)\b|or less|(?:[a-z]+ ){0,2}budget\b)/)
      || (words <= 5 && money.match(/^ (?:mera |mere |my )?(\d{3,4})(?: (?:ka|kar|do|de|le|lo|hai|me|bas|only|rakh|rakho))* $/));
  if (m && inRange(Number(m[1]))) out.budget = Number(m[1]);

  const NV = 'non ?-?veg|non vegetarian|nonveg|chicken|murga|murgh?|chikan|mutton|gosht|fish|machh?li|prawns?|meat|maas|egg|anda';
  if (negated(t, 'pyaa?z(?: aur| and)? (?:lehsun|lahsun)|onion(?: and| or)? garlic') || has(t, 'no onion (?:and |or )?(?:no )?garlic') || (has(t, 'jain') && !negated(t, 'jain'))) out.diet = 'jain';
  else if (negated(t, 'meat|maas|non ?-?veg|nonveg')) out.diet = 'veg';
  else if (negated(t, 'veg|vegetarian')) out.diet = 'nonveg';
  else if (has(t, NV) && !negated(t, NV)) out.diet = 'nonveg';
  else if (has(t, 'veg|veggie|vegetarian|shakahari|shaakahari|vegan|sabzi|sabji')) out.diet = 'veg';

  if (has(t, 'protein')) out.protein = !negated(t, '(?:high )?protein');

  const cravings = [], avoid = [], foods = [];
  for (const [id, [, re]] of Object.entries(CRAVINGS)) {
    if (negated(t, re.source)) avoid.push(id); else if (has(t, re.source)) { cravings.push(id); foods.push(...[...t.matchAll(new RegExp(`\\b(?:${re.source})\\b`, 'g'))].map((x) => ({ id, word: x[0] }))); }
  }
  if (cravings.length) { out.cravings = cravings; Object.defineProperty(out, 'foods', { value: foods, enumerable: false }); }
  if (avoid.length) out.avoid = avoid;
  const wishes = Object.entries(WISHES).filter(([, [, re]]) => has(t, re.source) && !negated(t, re.source)).map(([id]) => id);
  if (has(t, 'mehe?nga|mehe?nge|expensive|costly') && !wishes.includes('cheap') && !wishes.includes('fancy')) wishes.push('cheap');
  if (wishes.includes('mild')) wishes.splice(wishes.indexOf('spicy'), wishes.includes('spicy') ? 1 : 0);
  if (wishes.length) out.wishes = wishes;

  const OUT = 'go out|going out|dine ?out|dine ?in|eat out|step out|book a table|table book|bahar|restaurants? (?:me|pe|chal\\w*|jaa?\\w*)', IN = 'order|order in|delivery|deliver|stay in|at home|ghar(?: pe| par)?|mangwa\\w*|manga\\w*|mangaa?o|hostel (?:me|pe)|room pe';
  if (has(t, 'either|both work|both fine|kuch bhi chalega|dono chalega')) out.mode = 'either';
  else if (negated(t, OUT) || has(t, 'bahar (?:nahi|mat)')) out.mode = 'order';
  else if (negated(t, IN)) out.mode = 'out';
  else if (has(t, OUT)) out.mode = 'out';
  else if (has(t, IN)) out.mode = 'order';
  // One stray food word in small talk isn't a pick. Two or more details are.
  const clear = listening || parseIntent(text) === 'find' || (Object.keys(out).length >= 2 && !t.includes('?'));
  return { needs: clear ? out : {}, unsupported };
}

const CROWD = /\b(bheed|bhid|crowd(?:ed)?|rush|kitn[aie] (?:time|der|late|wait|minute)|how (?:long|busy|crowded|late)|wait(?:ing)? time|(?:order|delivery|khana|food) (?:\w+ ){0,3}(?:late|kab (?:tak )?(?:aa\w*|mil\w*)))\b/;
export function parseIntent(text) {
  const t = normalise(text), at = /@split\w*/i.test(text);
  if (CROWD.test(t) && !WISHES.quiet[1].test(t)) return 'crowd';
  if (/\b(something else|other options?|more options?|show more|another option|different options?|(?:kuch )?aur (?:options? )?(?:dikha\w*|bata\w*)|(?:koi )?dusra (?:option )?(?:dikha\w*|bata\w*))\b/.test(t)) return 'more';
  if (/\b(who'?s (left|missing|pending)|who is (left|missing|pending)|status|kaun (bacha|baki|reh gaya)\w*|kiska (baki|bacha))\b/.test(t)) return 'status';
  if (/\b(suggest\w*|recommend\w*|find (us|me|something|options|food)|show options|what should we (eat|order|get)|where should we (go|eat)|decide for us|kya kha\w+|kahan (chale\w*|jaye\w*)|options? (dikha\w*|bata\w*)|dhundo|dhoondo|kuch (?:\w+ ){0,3}(batao|bata do|dikhao))\b/.test(t)) return 'find';
  const asking = t.includes('?') || /\b(kya|kaise|kyu|kyun|kitna|kitne|kab|kaun|how|why|what|when|who|can|does|is this)\b/.test(t);
  const aboutBot = /\b(coupon|discount|split|upi|paise|payment|pay|vote|voting|budget|private|dikhega|delivery fee|gst|bill|real order|demo|bot|allerg\w*|room|code)\b/.test(t);
  if (asking && (at || aboutBot)) return 'question';
  if (at && /\b(help|madad)\b/.test(t)) return 'question';
  return at ? 'mention' : null;
}

// Is a message worth a few seconds of the Listener agent's time?
const FOODISH = /\b(kha\w*|food|eat\w*|hungry|starving|bhook\w*|bhukh\w*|budget|rupe\w*|paise|\d{3,4}|order|mang\w*|deliver\w*|bahar|restaurant|cafe|dine|dinner|lunch|snacks?|veg|chahiye|mann|mood|crav\w*|taste|chalega|chalegi|ho jaye|try|something|kuch|batao|dikhao|sast\w*|mehng\w*|expensive)\b/;
const PLAIN = new Set('a an the i im i\'m me my we us is am are and or for to of in on at it this that with so just also want wanna eat have will would like please pls ok okay yes no not only under max up within budget set let\'s lets go out guys hai hain hu hoon ho ka ki ke ko kya mera meri mere mujhe main hum nahi mat aur bhi to toh bhai yaar bro chahiye khaunga khaungi khana khane khayenge kha lunga lungi lenge lena chalo chalte karte kar karo karna kardo le lo do de tak wala wali kuch aaj abhi thike theek thik haan well ghar lete hi dinner lunch se pe par me mann chalega chalegi kisi koi food rs rupees rupaye haha lol nice sahi'.split(' '));
export function leftover(text) {
  let t = normalise(text);
  for (const [, re] of [...Object.values(CRAVINGS), ...Object.values(WISHES)]) t = t.replace(new RegExp(`\\b(?:${re.source})\\b`, 'g'), ' ');
  t = t.replace(/\b(non ?-?veg|veg|vegetarian|jain|protein|high|dine ?out|bahar|order|delivery|restaurant|mangwa\w*)\b|[₹?\d/-]+/g, ' ');
  return t.split(/\s+/).filter((w) => w && !PLAIN.has(w));
}
export const worthListening = (text) => FOODISH.test(normalise(text)) || /@split/i.test(text);
