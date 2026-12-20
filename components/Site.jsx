import Link from 'next/link';
import { Brand } from './Bits';
/** Header and footer for the pages around the chat. */
export default function Site({ children }) {
  return <div className="site"><header className="top"><Link href="/" className="home-link"><Brand /></Link><nav><Link href="/channels">Channels</Link><Link href="/try">Chat apps</Link><Link className="black" href="/">Start a group</Link></nav></header>
    <main>{children}</main><footer>Concept prototype for a case competition, using sample restaurants. Not an official Swiggy product.</footer></div>;
}
