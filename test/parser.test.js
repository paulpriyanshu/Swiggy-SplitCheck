import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNeeds, parseIntent } from '../src/parser.js';
const p = (t, names) => parseNeeds(t, { otherNames: names }).needs;

const cases = [
  ["I'm veg, under 300, craving biryani", { diet: 'veg', budget: 300, cravings: ['biryani'] }],
  ['non-veg 400 max, lets go out', { diet: 'nonveg', budget: 400, mode: 'out' }],
  ['jain', { diet: 'jain' }], ['250', { budget: 250 }], ['₹1,200 budget', { budget: 1200 }],
  ['mujhe pizza chahiye 200 tak', { cravings: ['pizza'], budget: 200 }],
  ['pizza nahi', { avoid: ['pizza'] }],
  ['no pizza, burger please', { avoid: ['pizza'], cravings: ['burger'] }],
  ["I don't want to go out", { mode: 'order' }],
  ["I don't eat meat", { diet: 'veg' }],
  ['i want high protein, 200-350', { protein: true, budget: 350 }],
  ['I want to eat at 8pm', {}], ['we are 12 people', {}],
  // straight from a real chat
  ['chicken khaunga spicy ho 200 ka budget h mera', { diet: 'nonveg', budget: 200, cravings: ['chicken'], wishes: ['spicy'] }],
  ['thike mai veg lunga 300 tk paneer', { diet: 'veg', budget: 300, cravings: ['paneer'] }],
  ['well mera bugdet 400 ka krle', { budget: 400 }], ['set my budget to 400', { budget: 400 }],
  ['veg food krlunga mai bhi aur under 400', { diet: 'veg', budget: 400 }],
  ['dine out karte h kisi ache restaurant p', { mode: 'out', wishes: ['top_rated'] }],
  ['mai jain hu, 250 se zyada nahi', { diet: 'jain', budget: 250 }],
  ['pyaaz lehsun nahi khata', { diet: 'jain' }], ['non veg nahi khata mai', { diet: 'veg' }],
  ['mujhe chicken nahi chahiye aaj', { avoid: ['chicken'] }],
  ['pizza se bore ho gaya, mujhe dosa khana hai', { avoid: ['pizza'], cravings: ['south'] }],
  ['budget thoda badha do mera 600 kar do', { budget: 600 }], ['mutton chalega, teen sau tak', { diet: 'nonveg', cravings: ['mutton'], budget: 300 }],
  ['bhai ghar pe mangwa lete hai kuch teekha', { mode: 'order', wishes: ['spicy'] }], ['bahar nahi jaana', { mode: 'order' }],
  ['mera 1k tak hai', { budget: 1000 }], ['kam bheed wali jagah chahiye', { wishes: ['quiet'] }], ['bhai non spicy chowmein khaunga', { cravings: ['chinese'], wishes: ['mild'] }], ['teekha nahi chahiye', { wishes: ['mild'] }], ['mujhe kuch mehnga khana hai, 1000 tak', { budget: 1000, wishes: ['fancy'] }], ['yeh bahut mehnga hai mujhe', { wishes: ['cheap'] }], ['8 baje khana khayenge', {}], ['kal biryani khayi thi', {}], ['uska budget 200 hai', {}],
  ['that pizza place was bad', {}], ['did anyone finish the assignment today?', {}], ['haha nice', {}],
];
for (const [t, want] of cases) test(`reads: ${t}`, () => assert.deepEqual(p(t), want));

test('never sets my needs from a message about someone else', () => {
  assert.deepEqual(p('Riya is veg', ['Riya']), {});
  assert.deepEqual(p('he is jain'), {});
});
test('owns up to what it cannot filter', () => assert.deepEqual(parseNeeds("I'm allergic to nuts").unsupported, ['allergies']));
test('intents', () => {
  for (const t of ['kitna time lagega', 'wahan bheed hai kya?', 'order kab aayega', 'how long will it take?']) assert.equal(parseIntent(t), 'crowd', t);
  assert.equal(parseIntent('kam bheed wali jagah chahiye'), null);
  assert.equal(parseIntent('kuch aur dikhao'), 'more'); assert.equal(parseIntent('kya khaye bhai'), 'find'); assert.equal(parseIntent('kaun bacha hai'), 'status');
  assert.equal(parseIntent('ye coupon kaise lagta hai?'), 'question'); assert.equal(parseIntent('kal ka match dekha kya'), null);
  assert.equal(parseIntent('something else pls'), 'more'); assert.equal(parseIntent('suggest something'), 'find');
  assert.equal(parseIntent("who's left"), 'status'); assert.equal(parseIntent('lol ok'), null);
});
