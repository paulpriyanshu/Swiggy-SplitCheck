import localFont from 'next/font/local';
import RoomProvider from '@/components/RoomProvider';
import './globals.css';

const urbanist = localFont({ src: './fonts/urbanist-latin-wght-normal.woff2', weight: '400 900', variable: '--font-main', display: 'swap' });
// Urbanist has no rupee sign, so that one character comes from Figtree.
const rupee = localFont({ src: './fonts/rupee.woff2', weight: '400 900', variable: '--font-rupee', display: 'swap', adjustFontFallback: false, declarations: [{ prop: 'unicode-range', value: 'U+20B9' }] });

export const metadata = { title: 'SplitCheck: dinner, decided together', description: 'A no-login group chat that finds food for everyone’s budget and diet, then splits the bill.', icons: '/icon.svg' };
export const viewport = { themeColor: '#ff5200', interactiveWidget: 'resizes-content' };

export default function Layout({ children }) {
  return (
    <html lang="en" className={`${urbanist.variable} ${rupee.variable}`}>
      <body><RoomProvider>{children}</RoomProvider></body>
    </html>
  );
}
