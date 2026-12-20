// Plates drawn in code, so the prototype needs no photo assets. Every dish sits on
// the same bronze plate, which keeps rows of them looking like one set.
const rnd = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// Rounded, because Node and browsers differ in the last decimals of sin and cos.
const r1 = (n) => Math.round(n * 10) / 10;
const scatter = (n, r, seed, f) => { const q = rnd(seed); let s = ''; for (let i = 0; i < n; i++) { const a = q() * 6.283, d = Math.sqrt(q()) * r; s += f(r1(100 + Math.cos(a) * d), r1(100 + Math.sin(a) * d), r1(q() * 180), q()); } return s; };
const c = (x, y, r, f, e = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${e}/>`;
const leaf = (x, y, a, s = 1) => `<path transform="translate(${x} ${y}) rotate(${a}) scale(${s})" d="M0-9C7-5 7 5 0 9C-7 5-7-5 0-9Z" fill="#3c8f3f"/>`;
const plate = () => c(100, 100, 94, '#6d5138') + c(100, 100, 91, '#8a6a4c') + c(100, 100, 78, '#5f452f') + c(100, 100, 76, '#785b40') + '<path d="M22 70A84 84 0 0 1 92 14" fill="none" stroke="#c9a985" stroke-width="4" stroke-linecap="round" opacity=".7"/>';
const curry = (sauce, light, bits) => plate() + c(100, 100, 66, '#4a3322') + c(100, 100, 62, sauce) + `<path d="M52 88C70 60 120 56 146 84" fill="none" stroke="${light}" stroke-width="9" stroke-linecap="round" opacity=".75"/>` + bits + scatter(7, 46, 17, (x, y, a) => leaf(x, y, a, .75));
const chunk = (x, y, a, w, h, r, f, g) => `<g transform="translate(${x} ${y}) rotate(${a})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${r}" fill="${f}"/><rect x="${-w / 2 + 3}" y="${-h / 2 + 3}" width="${w - 10}" height="${h / 2.4}" rx="${r / 1.6}" fill="${g}"/></g>`;
const grain = (cols, n, r, seed) => scatter(n, r, seed, (x, y, a, k) => `<rect x="${x - 5}" y="${y - 1.4}" width="10" height="2.8" rx="1.4" fill="${cols[Math.floor(k * cols.length)]}" transform="rotate(${a} ${x} ${y})"/>`);

const ART = {
  biryani: () => plate() + c(100, 100, 74, '#f2c45a')
    + grain(['#fff3d0', '#f7d98a', '#f0a932', '#fffaf0'], 260, 69, 11)
    + [[72, 82, 20], [126, 92, -30], [94, 132, 70]].map(([x, y, a]) => `<g transform="translate(${x} ${y}) rotate(${a})"><ellipse rx="22" ry="15" fill="#9c3f12"/><ellipse cx="-3" cy="-3" rx="15" ry="8" fill="#c65f22"/></g>`).join('')
    + c(136, 130, 14, '#fff') + c(136, 130, 7, '#f8b42a') + scatter(9, 62, 5, (x, y, a) => leaf(x, y, a, .75)),
  pizza: () => c(100, 100, 92, '#d98b3c') + c(100, 100, 80, '#c93a1c') + c(100, 100, 76, '#f9d372')
    + scatter(14, 66, 21, (x, y, a, k) => c(x, y, 7 + k * 7, '#fff0bd')) + [[70, 66], [128, 62], [146, 108], [108, 104], [62, 116], [100, 150]].map(([x, y]) => c(x, y, 13, '#b92d18') + c(x - 3, y - 3, 7, '#d9492c')).join('')
    + [[92, 72, 30], [124, 128, 80], [78, 142, 10], [48, 92, 60]].map((p) => leaf(...p, 1.1)).join('') + [0, 60, 120].map((a) => `<path d="M100 8V192" stroke="#a85a1c" stroke-opacity=".55" stroke-width="2" transform="rotate(${a} 100 100)"/>`).join(''),
  burger: () => plate() + c(96, 100, 56, '#4b9b3d') + Array.from({ length: 12 }, (_, i) => c(r1(96 + Math.cos(i * .524) * 53), r1(100 + Math.sin(i * .524) * 53), 10, '#5fb34c')).join('') + c(96, 100, 50, '#d97e2b') + c(92, 95, 42, '#eb9c45')
    + scatter(26, 36, 9, (x, y, a) => `<ellipse cx="${x - 6}" cy="${y - 5}" rx="3.4" ry="2" fill="#fff2d2" transform="rotate(${a} ${x - 6} ${y - 5})"/>`)
    + [[150, 128, 30], [156, 112, 12], [142, 144, 52], [160, 96, -6]].map(([x, y, a]) => `<rect x="${x - 16}" y="${y - 4}" width="32" height="8" rx="2" fill="#f7c443" transform="rotate(${a} ${x} ${y})"/>`).join(''),
  noodles: () => plate() + c(100, 100, 72, '#e0a14a')
    + [66, 56, 46, 36, 26, 15].map((r, i) => `<circle cx="${100 + (i % 2 ? 5 : -5)}" cy="${100 + (i % 3) * 3}" r="${r}" fill="none" stroke="${i % 2 ? '#f5cb7c' : '#c9812f'}" stroke-width="5" stroke-dasharray="${r * 1.7} 6"/>`).join('')
    + scatter(16, 62, 33, (x, y, a, k) => `<rect x="${x - 10}" y="${y - 2.5}" width="20" height="5" rx="2.5" fill="${['#e5552c', '#4d9f42', '#c8352a'][Math.floor(k * 3)]}" transform="rotate(${a} ${x} ${y})"/>`),
  dosa: () => plate() + '<g transform="rotate(-28 100 100)"><rect x="18" y="76" width="164" height="50" rx="25" fill="#c97a2a"/><rect x="20" y="78" width="160" height="32" rx="16" fill="#e9a94f"/><path d="M38 92H160M52 102H140" stroke="#c98231" stroke-width="3" stroke-linecap="round" stroke-dasharray="14 9"/></g>'
    + c(62, 52, 20, '#fff') + c(62, 52, 15, '#f4f1de') + leaf(62, 52, 40, .7) + c(140, 152, 20, '#fff') + c(140, 152, 15, '#d4511f'),
  thali: () => plate()
    + [[58, 62, '#c4461a', '#e8763a'], [104, 44, '#d99a1f', '#f1c04d'], [148, 66, '#3f7d3a', '#6aa857'], [156, 114, '#fff', '#f6efe2']].map(([x, y, a, b]) => c(x, y, 25, '#4a3322') + c(x, y, 21, a) + c(x - 4, y - 4, 10, b)).join('')
    + '<ellipse cx="74" cy="128" rx="38" ry="32" fill="#e7b873"/><ellipse cx="80" cy="134" rx="36" ry="30" fill="#f2d09a"/>' + [[70, 126], [92, 138], [78, 150], [98, 122]].map(([x, y]) => c(x, y, 5, '#b87a36')).join('') + c(134, 152, 14, '#fffaf0'),
  bowl: () => plate() + c(100, 100, 76, '#7cb457')
    + '<path d="M100 100V22A78 78 0 0 1 174 76Z" fill="#f08a3c"/><path d="M100 100L174 76A78 78 0 0 1 146 163Z" fill="#f4dfae"/><path d="M100 100L146 163A78 78 0 0 1 54 163Z" fill="#b8324a"/>'
    + [[68, 78, 10], [54, 104, 40], [78, 112, -20]].map(([x, y, a]) => `<rect x="${x - 15}" y="${y - 9}" width="30" height="18" rx="5" fill="#fff4dc" stroke="#e0a65a" stroke-width="3" transform="rotate(${a} ${x} ${y})"/>`).join('') + c(106, 98, 18, '#fff') + c(106, 98, 12, '#fbe9b5'),
  roll: () => plate() + [[78, 84], [112, 122]].map(([x, y]) => `<g transform="translate(${x} ${y}) rotate(-35)"><rect x="-58" y="-19" width="116" height="38" rx="17" fill="#dfa45a"/><rect x="-56" y="-17" width="112" height="20" rx="10" fill="#f0c481"/><rect x="-58" y="-19" width="50" height="38" rx="8" fill="#fff"/><path d="M-50-19V19M-38-19V19M-26-19V19" stroke="#ff5200" stroke-width="4"/><circle cx="50" r="13" fill="#a2431a"/><circle cx="46" cy="-4" r="4" fill="#5cab48"/><circle cx="53" cy="5" r="4" fill="#e8472b"/></g>`).join(''),
  chicken: () => curry('#b5431a', '#e2813a', chunk(78, 92, -24, 44, 28, 13, '#8f3512', '#c96a2c') + chunk(124, 84, 30, 42, 27, 13, '#8f3512', '#c96a2c') + chunk(104, 124, 6, 48, 28, 13, '#8f3512', '#c96a2c')),
  paneer: () => curry('#d2571c', '#f09a4c', [[74, 84, 14], [112, 76, -12], [136, 106, 30], [92, 116, -20], [122, 136, 8]].map(([x, y, a]) => chunk(x, y, a, 27, 25, 5, '#f0dcb4', '#fff8e6')).join('')),
  mutton: () => curry('#6f2410', '#a8492a', [[76, 90, 20], [120, 82, -30], [106, 124, 10]].map(([x, y, a]) => chunk(x, y, a, 42, 30, 12, '#43160a', '#7d3520') + c(x + 10, y + 2, 5, '#f3e3cc')).join('')),
  dessert: () => plate() + chunk(100, 118, -6, 92, 56, 8, '#3a1d10', '#5c3019') + c(100, 84, 36, '#f7ead2') + c(90, 74, 20, '#fffaf0') + '<path d="M66 76C76 46 124 44 134 78C128 92 122 78 116 90C110 102 104 80 96 94C90 104 84 82 78 90C72 96 66 88 66 76Z" fill="#4a2413"/>' + c(102, 48, 8, '#c22f2a') + c(99, 45, 3, '#f08a80'),
};
const done = new Map();
const svg = (kind) => { if (!done.has(kind)) done.set(kind, `<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false">${(ART[kind] ?? ART.thali)()}</svg>`); return done.get(kind); };

/** `tilt` lays the plate back, as if seen from a chair rather than from above. */
export default function Dish({ kind, tilt, className = '' }) {
  return <span className={`dish ${tilt ? 'tilt ' : ''}${className}`} dangerouslySetInnerHTML={{ __html: svg(kind) }} />;
}
