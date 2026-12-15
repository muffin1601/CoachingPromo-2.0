"use client";
import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, ChevronDown, Menu, X, UserRound, Heart, ShoppingBag, Phone, GraduationCap, Truck, MessageCircle } from 'lucide-react';
import categories from '@/react-source/data/categories';
import SearchBox from '@/react-source/components/SearchBox';
import { useAuth } from '@/react-source/context/AuthContext';
import { useCart } from '@/react-source/context/CartContext';
const EnquiryModal = lazy(() => import('@/react-source/components/EnquiryModal'));
const UserProfileSidebar = lazy(() => import('@/react-source/components/UserProfileSidebar'));
// Category mega-menus. The seasonal collection is a plain link, not a dropdown.
const navGroups = categories;
export default function Header() {
  const pathname = usePathname();
  const { user } = useAuth();
  const { cartCount, isInstitute } = useCart();
  const cartHref = '/institute-dashboard?tab=catalogue&view=cart';
  const [quote, setQuote] = useState(false);
  const [profile, setProfile] = useState(false);
  const [menu, setMenu] = useState(false);
  const header = useRef(null);
  const dialog = useRef(null);
  useEffect(() => {
    header.current?.querySelectorAll('details[open]').forEach(detail => { detail.open = false; });
    setMenu(false);
  }, [pathname]);
  useEffect(() => {
    if (!menu) { dialog.current?.close(); return; }
    dialog.current?.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; };
  }, [menu]);
  useEffect(() => {
    const closeMenus = event => {
      if (event.key === 'Escape' || (event.type === 'pointerdown' && !header.current?.contains(event.target))) {
        header.current?.querySelectorAll('details[open]').forEach(detail => { detail.open = false; });
      }
    };
    document.addEventListener('keydown', closeMenus);
    document.addEventListener('pointerdown', closeMenus);
    return () => { document.removeEventListener('keydown', closeMenus); document.removeEventListener('pointerdown', closeMenus); };
  }, []);
  // Keep the original visitor integration and deferred timing.
  useEffect(() => {
    const timer = setTimeout(() => {
      let id = localStorage.getItem('visitorId');
      if (!id) { id = window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`; localStorage.setItem('visitorId', id); }
      fetch(`${process.env.NEXT_PUBLIC_API_PATH || '/api'}/visitors/count?vid=${encodeURIComponent(id)}`, { keepalive: true }).catch(() => {});
    }, 15000);
    return () => clearTimeout(timer);
  }, []);
  const active = href => pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
  return <>
    <a className="cp-skip" href="#main-content">Skip to content</a>
    <header className="cp-header" ref={header}>
      <div className="cp-announcement"><span><Truck size={15} aria-hidden="true" /> Bulk orders with custom logo branding <b className="ds-ann-sep" aria-hidden="true" /> <span className="ds-ann-extra">Delivery across India</span></span><a href="tel:+918750708222"><Phone size={14} aria-hidden="true" /> Talk to sales: +91 87507 08222</a></div>
      <div className="cp-mainbar">
        <Link href="/" className="cp-logo" aria-label="CoachingPromo home"><img src="/logo.webp" width="160" height="70" alt="Coaching Promo" /></Link>
        <div className="cp-desktop-search"><SearchBox /></div>
        <div className="cp-header-actions">
          <a className="cp-whatsapp" href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer"><MessageCircle size={18} aria-hidden="true" /> WhatsApp</a>
          {user ? <button className="cp-icon cp-account" aria-label="Open your profile" onClick={() => setProfile(true)}><UserRound size={21} /></button> : <Link className="cp-icon cp-account" href="/login" aria-label="Log in"><UserRound size={21} /></Link>}
          <Link className="cp-icon cp-favorites" href="/favorites" aria-label="Favorites"><Heart size={21} /></Link>
          {/* The enquiry cart belongs to registered institutes; visitors use "Get a quote". */}
          {isInstitute && <Link className="cp-icon" href={cartHref} aria-label={`Enquiry cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'} selected`}><ShoppingBag size={21} />{cartCount > 0 && <span className="cp-cart-count">{cartCount}</span>}</Link>}
          <button className="cp-button cp-header-quote" onClick={() => setQuote(true)}>Get a quote</button>
          <button className="cp-icon cp-menu-toggle" onClick={() => setMenu(true)} aria-label="Open navigation menu" aria-haspopup="dialog" aria-expanded={menu}><Menu size={25} /></button>
        </div>
      </div>
      <div className="cp-mobile-search"><SearchBox mobile /></div>
      <nav className="cp-navigation" aria-label="Main navigation">
        <Link href="/" aria-current={pathname === '/' ? 'page' : undefined}>Home</Link>
        <Link href="/catalogue" aria-current={active('/catalogue') ? 'page' : undefined}>Catalogue</Link>
        {navGroups.map(category => <details key={category.category} className="cp-nav-group" onToggle={event => { if (event.currentTarget.open) header.current?.querySelectorAll('details[open]').forEach(detail => { if (detail !== event.currentTarget) detail.open = false; }); }}>
          <summary>{category.category}<ChevronDown size={13} /></summary>
          <div className="cp-mega"><div className="cp-mega-intro"><p className="cp-kicker">EXPLORE THE COLLECTION</p><h2>{category.category}</h2><Link href={category.href}>{category.linkLabel || 'View all products'} <ArrowUpRight size={17} /></Link></div><div className="cp-mega-links">{category.subcategories.map(group => <div key={group.name}><strong>{group.name}</strong>{group.products?.map(product => <Link href={product.href} key={product.href}>{product.name}<ArrowUpRight size={12} /></Link>)}</div>)}</div></div>
        </details>)}
        <Link href="/new-year-collection" aria-current={active('/new-year-collection') ? 'page' : undefined}>New Year &amp; Winter Collection</Link><Link href="/blogs" aria-current={active('/blogs') ? 'page' : undefined}>Blog</Link><Link href="/about" aria-current={active('/about') ? 'page' : undefined}>About Us</Link><Link href="/contact" aria-current={active('/contact') ? 'page' : undefined}>Contact Us</Link>
        <Link href="/institutes/register?ref=header" className="cp-institute" aria-label="Register your institute free" title="Register your institute free"><GraduationCap size={17} aria-hidden="true" /> <span className="cp-institute-label">Register your institute</span></Link>
      </nav>
    </header>
    <dialog ref={dialog} className="cp-mobile-dialog" onClose={() => setMenu(false)} onCancel={() => setMenu(false)} onClick={event => { if (event.target === event.currentTarget) setMenu(false); }}>
      <div className="cp-mobile-dialog-content"><div className="cp-mobile-dialog-top"><strong>Explore CoachingPromo</strong><button className="cp-icon" onClick={() => setMenu(false)} aria-label="Close navigation"><X /></button></div>
        <nav aria-label="Mobile navigation"><Link href="/" onClick={() => setMenu(false)}>Home</Link><Link href="/catalogue" onClick={() => setMenu(false)}>Catalogue: all products</Link>{navGroups.map(category => <details key={category.category}><summary>{category.category}<ChevronDown size={16} /></summary><Link href={category.href} onClick={() => setMenu(false)}>{category.linkLabel || `View all ${category.category}`}</Link>{category.subcategories.map(group => <div className="cp-mobile-category" key={group.name}><strong>{group.name}</strong>{group.products?.map(product => <Link key={product.href} href={product.href} onClick={() => setMenu(false)}>{product.name}</Link>)}</div>)}</details>)}{[['New Year & Winter Collection', '/new-year-collection'], ['Blog', '/blogs'], ['About Us', '/about'], ['Contact Us', '/contact'], ['Careers', 'https://mfglobalservices.com/careers'], ['Favorites', '/favorites'], ['My account', user ? '/profile' : '/login'], ...(isInstitute ? [[`Cart${cartCount ? ` (${cartCount})` : ''}`, cartHref]] : [])].map(([label, href]) => <Link href={href} key={href} onClick={() => setMenu(false)}>{label}</Link>)}</nav>
        <div className="cp-mobile-dialog-actions"><button className="cp-button" onClick={() => { setMenu(false); setQuote(true); }}>Get Quote <ArrowUpRight size={18} /></button><Link className="cp-text-link" href="/institutes/register?ref=mobile-menu" onClick={() => setMenu(false)}>Register your institute</Link><a href="tel:+918750708222"><Phone size={16} /> 87507 08222</a><a href="https://wa.me/918750708222" target="_blank" rel="noopener noreferrer">WhatsApp <ArrowUpRight size={16} /></a></div>
      </div>
    </dialog>
    <Suspense fallback={null}>
      {profile && <UserProfileSidebar isOpen onClose={() => setProfile(false)} />}
      {quote && <EnquiryModal isOpen onClose={() => setQuote(false)} image="/assets/enquiry.webp" />}
    </Suspense>
  </>;
}
