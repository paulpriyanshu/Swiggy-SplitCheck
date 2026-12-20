// Everyone gets a silly food name and face, based on what they're craving.
// More specific dishes win over ingredients: "chicken biryani" is a biryani person.
const NAMES = {
  biryani: ['Biryani Bhai', 'Dum Dar Dost', 'Elaichi Hunter', 'Raita Ranger'],
  pizza: ['Pizza Pataka', 'Cheesy Chacha', 'Slice Sharma', 'Extra Cheese Express'],
  burger: ['Burger Badshah', 'Patty Pandey', 'Bun Bahadur', 'Fries Firangi'],
  chinese: ['Chowmein Charlie', 'Noodle Nawab', 'Momo Maharaj', 'Hakka Hacker'],
  south: ['Dosa Don', 'Idli Idol', 'Sambhar Superstar', 'Chutney Champion'],
  north: ['Naan Stop', 'Dal Diplomat', 'Thali Toofan', 'Roti Rockstar'],
  rolls: ['Roll Model', 'Kathi Khiladi', 'Frankie Fankaar', 'Wrap Star'],
  dessert: ['Brownie Baba', 'Sundae Singham', 'Meetha Mafia', 'Gulab Guru'],
  healthy: ['Salad Sultan', 'Kale Khiladi', 'Protein Pehelwan', 'Sprout Scout'],
  mutton: ['Rogan Rockstar', 'Nihari Nawab', 'Mutton Mastermind', 'Keema King'],
  chicken: ['Murgh Musketeer', 'Tandoori Tornado', 'Tikka Toofani', 'Leg Piece Lover'],
  paneer: ['Paneer Pablo', 'Paneer Patakha', 'Cottage Captain', 'Tikka Tiger'],
  none: ['Khali Plate', 'Bhookha Sher', 'Menu Reader', 'Hungry Aatma'],
};
const PROPS = ['shades', 'moustache', 'crown', 'party', 'none'];

/** Gives `m` a persona for its first-choice food, keeping the old one while that food stays the same. */
export function dressUp(m, everyone) {
  const art = Object.keys(NAMES).find((k) => m.needs.cravings.includes(k)) ?? 'none';
  if (m.persona?.art === art) return false;
  const others = everyone.filter((x) => x !== m && x.persona).map((x) => x.persona), n = others.filter((p) => p.art === art).length;
  const taken = new Set(others.map((p) => p.name)), pool = NAMES[art];
  const name = pool.find((x) => !taken.has(x)) ?? `${pool[n % pool.length]} ${n + 1}`;
  const prop = PROPS[(pool.indexOf(name) + Object.keys(NAMES).indexOf(art) + 5) % PROPS.length];
  m.persona = { art, name, prop };
  return true;
}
