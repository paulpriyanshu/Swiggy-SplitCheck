export const CRAVINGS = { biryani: 'Biryani', pizza: 'Pizza', burger: 'Burger', chinese: 'Chinese', south: 'South Indian', north: 'North Indian', rolls: 'Rolls', chicken: 'Chicken', paneer: 'Paneer', mutton: 'Mutton', healthy: 'Healthy', dessert: 'Dessert' };
export const CRAVING_ART = { biryani: 'biryani', pizza: 'pizza', burger: 'burger', chinese: 'noodles', south: 'dosa', north: 'thali', rolls: 'roll', chicken: 'chicken', paneer: 'paneer', mutton: 'mutton', healthy: 'bowl', dessert: 'dessert' };
export const WISHES = { spicy: 'Spicy', mild: 'Not spicy', quick: 'Fast', top_rated: 'Top rated', cheap: 'Cheap', fancy: 'Premium', quiet: 'Less crowded' };
export const DIETS = { veg: 'Veg', nonveg: 'Non-veg', jain: 'Jain' };
export const MODES = { order: 'Order in', out: 'Go out', either: 'Either' };
/** The one agent people see. It reads the chat, finds food, takes votes, tracks the order and splits the bill. */
export const BOT = 'Chotu';
export const CROWD = { calm: 'Not busy', busy: 'Busy', rush: 'Rush' };
export const rs = (n) => '₹' + Number(n).toLocaleString('en-IN');
