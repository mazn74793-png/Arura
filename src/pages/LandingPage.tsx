import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShoppingBag, User as UserIcon } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import ProductCard from '../components/ProductCard';
import AuroraBulletin from '../components/AuroraBulletin';
import { updatePageSEO } from '../lib/seo';
import { optimizeImageUrl, optimizeVideoUrl } from '../lib/media';
import { buildWhatsAppUrl, extractValidWhatsAppContacts, formatWhatsAppDisplay } from '../lib/whatsapp';

// Global variable to track entry within the same JS session (lost on refresh)
let hasEnteredThisSession = false;

function detectMobilePortrait(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || (window.innerWidth <= 1024 && window.innerHeight > window.innerWidth);
}

export default function LandingPage() {
  const [isEntering, setIsEntering] = useState(hasEnteredThisSession);
  const [showContent, setShowContent] = useState(hasEnteredThisSession);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(detectMobilePortrait);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const { setIsCartOpen, cart } = useCart();
  const { user, isAdmin } = useAuth();
  const { settings, products, productsLoading } = useStore();

  const logoUrl = settings.logoUrl;
  const optimizedLogoUrl = optimizeImageUrl(logoUrl);
  const socialLinks = settings.socialLinks;
  const whatsappContacts = extractValidWhatsAppContacts(settings.whatsappNumbers, socialLinks?.whatsapp);
  const contactEmail = settings.contactEmail || 'CONCIERGE@AURORA.STUDIO';
  const featuredProducts = products.slice(0, 4);

  useEffect(() => {
    updatePageSEO({
      title: 'Aurora Brand (Arura) – Minimalist Streetwear & Essentials',
      description:
        'Shop Aurora Brand (Arura) architectural minimalist streetwear in Egypt: heavyweight hoodies, jackets, oversized shirts, pants, sets, and essentials.',
    });
  }, []);

  useEffect(() => {
    if (hasEnteredThisSession) {
      setIsEntering(true);
      setShowContent(true);
    }
  }, []);

  useEffect(() => {
    const handleResize = () => {
      const next = detectMobilePortrait();
      setIsMobileViewport((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  const rawVideoUrl = isMobileViewport
    ? settings.mobileLandingVideoUrl || settings.landingVideoUrl
    : settings.landingVideoUrl || settings.mobileLandingVideoUrl;

  const activeVideoUrl = optimizeVideoUrl(rawVideoUrl, isMobileViewport);

  const handleEnter = () => {
    setIsEntering(true);
    if (videoRef.current) {
      videoRef.current.play().catch(() => {
        setShowContent(true);
        hasEnteredThisSession = true;
      });
    } else {
      setShowContent(true);
      hasEnteredThisSession = true;
    }
  };

  const handleVideoEnd = () => {
    setShowContent(true);
    hasEnteredThisSession = true;
  };

  return (
    <div
      className={`relative bg-black selection:bg-white selection:text-black ${
        showContent ? 'min-h-screen overflow-x-hidden' : 'h-screen overflow-hidden'
      }`}
    >
      {/* Intro Overlay */}
      <AnimatePresence>
        {!showContent && (
          <motion.div
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black overflow-hidden"
          >
            {activeVideoUrl && (
              <video
                key={activeVideoUrl}
                ref={videoRef}
                id="intro-video"
                onEnded={handleVideoEnd}
                onError={handleVideoEnd}
                preload="auto"
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${isEntering ? 'opacity-100' : 'opacity-0'}`}
              >
                <source src={activeVideoUrl} type="video/mp4" />
              </video>
            )}

            {/* Enter Button Layer */}
            {!isEntering && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                className="z-[120] flex flex-col items-center gap-12"
              >
                {optimizedLogoUrl ? (
                  <img
                    src={optimizedLogoUrl}
                    alt="Aurora Brand Logo"
                    fetchPriority="high"
                    decoding="async"
                    className="w-40 md:w-64 h-auto max-w-[80vw]"
                  />
                ) : (
                  <div className="text-5xl md:text-[8rem] lg:text-[10rem] font-display tracking-tighter text-white uppercase leading-none text-center px-4">
                    AURORA
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleEnter}
                  className="px-8 md:px-20 py-4 md:py-6 border border-white text-white font-mono tracking-[0.5em] md:tracking-[1em] text-[10px] md:text-xs uppercase hover:bg-white hover:text-black transition-all duration-300 relative overflow-hidden group"
                >
                  <span className="relative z-10">ENTER THE VOID</span>
                  <div className="absolute inset-0 bg-white translate-y-full group-hover:translate-y-0 transition-transform duration-300 z-0" />
                </button>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Website Content (kept mounted for instant transition and search engine indexing) */}
      <div className="min-h-screen bg-black" aria-hidden={!showContent}>
        <nav className="p-4 md:p-8 flex justify-between items-center border-b border-white/5 sticky top-0 bg-black/85 backdrop-blur-md z-40">
          <Link to="/" className="cursor-pointer block">
            {optimizedLogoUrl ? (
              <img src={optimizedLogoUrl} alt="Aurora Brand Logo" className="h-6 md:h-8 w-auto brightness-200" />
            ) : (
              <div className="text-xl md:text-2xl font-display tracking-tighter">AURORA</div>
            )}
          </Link>
          <div className="flex items-center gap-4 md:gap-8 font-mono text-[10px] md:text-xs uppercase tracking-widest">
            <Link to="/shop" className="hover:text-white/60 transition-colors whitespace-nowrap">
              Shop
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                className="px-3 py-1.5 border border-white/15 bg-white/5 hover:bg-white hover:text-black text-neutral-200 transition-colors text-[10px] font-mono uppercase tracking-[0.2em] whitespace-nowrap"
                title="Admin Control"
              >
                Admin
              </Link>
            )}
            <Link
              to={user ? '/profile' : '/auth'}
              className="p-2 text-neutral-400 hover:text-white transition-colors"
              aria-label="Account"
            >
              <UserIcon className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1} />
            </Link>
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative p-2 text-neutral-400 hover:text-white transition-colors"
              aria-label="Shopping Bag"
            >
              <ShoppingBag className="w-5 h-5 md:w-6 md:h-6" strokeWidth={1} />
              {cart.length > 0 && (
                <span className="absolute top-1 right-1 w-3.5 h-3.5 md:w-4 md:h-4 bg-white text-black text-[8px] font-bold rounded-full flex items-center justify-center tabular-nums">
                  {cart.length}
                </span>
              )}
            </button>
          </div>
        </nav>

        <main className="max-w-7xl mx-auto px-4 md:px-8 pt-16 md:pt-24 pb-24 md:pb-48">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col items-center text-center space-y-8 md:space-y-12"
          >
            <div className="space-y-4">
              <p className="text-[10px] font-mono tracking-[0.3em] md:tracking-[0.5em] text-neutral-500 uppercase">
                Aurora Brand / Series 01
              </p>
              <h1 className="text-5xl md:text-[8rem] lg:text-[12rem] font-display leading-[0.85] tracking-tighter uppercase">
                Obsidian<br />Minimalism
              </h1>
            </div>

            <Link
              to="/shop"
              className="mt-4 md:mt-8 px-8 md:px-12 py-4 md:py-5 bg-white text-black font-mono font-bold tracking-widest text-[10px] md:text-xs uppercase hover:bg-neutral-200 transition-all active:scale-95 shadow-2xl hover:shadow-white/10 inline-block"
            >
              Enter Collection
            </Link>
          </motion.div>

          {/* Featured Products Grid */}
          <div className="mt-28 md:mt-48 space-y-14">
            <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-6 text-center md:text-left">
              <div className="space-y-4">
                <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-[0.5em] block">
                  Selected Works
                </span>
                <h2 className="text-4xl md:text-6xl font-display uppercase tracking-tight leading-none">
                  Essential Pieces
                </h2>
              </div>
              <Link
                to="/shop"
                className="group flex items-center justify-center gap-3 text-[10px] font-mono uppercase tracking-[0.3em] text-neutral-400 hover:text-white transition-all py-4 px-8 border border-white/5 hover:border-white/20"
              >
                View Collection <ArrowRight className="w-3 h-3 group-hover:translate-x-1 transition-transform" />
              </Link>
            </div>

              {productsLoading && featuredProducts.length === 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 md:gap-x-8 gap-y-12">
                  {[0, 1, 2, 3].map((idx) => (
                    <div key={idx} className="space-y-4 animate-pulse">
                      <div className="h-3 w-24 bg-neutral-900" />
                      <div className="aspect-[3/4] bg-neutral-900 border border-white/5" />
                      <div className="h-3 w-3/4 bg-neutral-900" />
                    </div>
                  ))}
                </div>
              ) : featuredProducts.length > 0 ? (
                <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 md:gap-x-8 gap-y-12">
                  {featuredProducts.map((product, i) => (
                    <ProductCard key={product.id} product={product} index={i} />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-white/5 border border-white/5">
                  {(settings.categories.length > 0
                    ? settings.categories.slice(0, 3).map((cat, idx) => ({
                        name: cat.label.toUpperCase(),
                        category: cat.id,
                        desc: 'Curated Collection',
                        accent:
                          idx === 0
                            ? 'from-neutral-900 via-neutral-950 to-black'
                            : idx === 1
                              ? 'from-zinc-900 via-neutral-950 to-black'
                              : 'from-stone-900 via-neutral-950 to-black',
                      }))
                    : [
                        { name: 'COLLECTION', category: '', desc: 'Minimalist Streetwear', accent: 'from-neutral-900 via-neutral-950 to-black' },
                      ]
                  ).map((cat) => (
                    <Link
                      key={cat.name}
                      to={cat.category ? `/shop?category=${cat.category}` : '/shop'}
                      className={`group relative aspect-[3/4] bg-gradient-to-br ${cat.accent} overflow-hidden flex flex-col justify-end p-8 md:p-12 cursor-pointer hover:brightness-125 transition-all`}
                    >
                      <div className="relative z-10 space-y-2 text-left">
                        <span className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">{cat.desc}</span>
                        <h3 className="text-3xl md:text-4xl font-display">{cat.name}</h3>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </main>

          {/* Newsletter Section */}
          <AuroraBulletin />

          <footer className="py-24 md:py-32 px-6 border-t border-white/5 bg-[#050505]">
            <div className="max-w-7xl mx-auto">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-12 md:gap-20 mb-20">
                <div className="col-span-1 md:col-span-2 space-y-8">
                  <Link to="/" className="text-4xl font-display tracking-tighter uppercase cursor-pointer inline-flex items-center gap-3">
                    {optimizedLogoUrl ? <img src={optimizedLogoUrl} alt="Aurora Brand" className="h-10 brightness-200" /> : 'AURORA'}
                  </Link>
                  <p className="text-sm font-mono text-neutral-500 uppercase tracking-[0.2em] leading-loose max-w-md">
                    Architectural minimalist garments crafted for daily form and function. Shop hoodies, jackets, oversized shirts, pants, and curated sets.
                  </p>
                </div>

                <div className="space-y-6">
                  <h4 className="text-[10px] font-mono uppercase tracking-[0.4em] text-neutral-400 border-b border-white/10 pb-3">
                    Collection
                  </h4>
                  <ul className="space-y-4 text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-500">
                    <li>
                      <Link to="/shop" className="hover:text-white transition-colors">
                        Every Piece
                      </Link>
                    </li>
                    <li>
                      <Link to="/shop?status=new" className="hover:text-white transition-colors">
                        New Releases
                      </Link>
                    </li>
                    {settings.categories.slice(0, 4).map((cat) => (
                      <li key={cat.id}>
                        <Link to={`/shop?category=${cat.id}`} className="hover:text-white transition-colors">
                          {cat.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-6">
                  <h4 className="text-[10px] font-mono uppercase tracking-[0.4em] text-neutral-400 border-b border-white/10 pb-3">
                    Connect
                  </h4>
                  <ul className="space-y-4 text-[11px] font-mono uppercase tracking-[0.25em] text-neutral-500">
                    {socialLinks?.instagram && (
                      <li>
                        <a href={socialLinks.instagram} target="_blank" rel="noreferrer" className="hover:text-white transition-colors">
                          Instagram
                        </a>
                      </li>
                    )}
                    {socialLinks?.facebook && (
                      <li>
                        <a href={socialLinks.facebook} target="_blank" rel="noreferrer" className="hover:text-white transition-colors">
                          Facebook
                        </a>
                      </li>
                    )}
                    {whatsappContacts.map((wa) => (
                      <li key={wa.id}>
                        <a
                          href={buildWhatsAppUrl(wa.number)}
                          target="_blank"
                          rel="noreferrer"
                          className="hover:text-white transition-colors inline-flex flex-wrap items-center gap-2"
                        >
                          <span>{wa.label ? `WhatsApp · ${wa.label}` : 'WhatsApp Direct'}</span>
                          <span className="text-[10px] text-neutral-600 tabular-nums" dir="ltr">
                            {formatWhatsAppDisplay(wa.number)}
                          </span>
                        </a>
                      </li>
                    ))}
                    <li className="pt-2">
                      <a
                        href={`mailto:${contactEmail}`}
                        className="text-[9px] font-bold text-neutral-300 hover:text-white transition-all break-all tracking-widest bg-white/5 py-3 px-4 block border border-white/10"
                      >
                        {contactEmail}
                      </a>
                    </li>
                  </ul>
                </div>
              </div>

              <div className="pt-12 border-t border-white/5 flex flex-col md:flex-row justify-between items-center gap-8 text-center md:text-left">
                <div className="text-[11px] font-mono text-neutral-500 uppercase tracking-[0.4em]">
                  AURORA BRAND • {new Date().getFullYear()}
                </div>

                <div className="flex flex-wrap justify-center gap-x-8 gap-y-3 text-neutral-500 font-mono text-[9px] uppercase tracking-[0.3em]">
                  <Link to="/privacy" className="hover:text-white transition-colors">
                    Privacy Policy
                  </Link>
                  <Link to="/terms" className="hover:text-white transition-colors">
                    Terms of Use
                  </Link>
                  <Link to="/shipping" className="hover:text-white transition-colors">
                    Shipping &amp; Returns
                  </Link>
                </div>
              </div>
            </div>
          </footer>
      </div>
    </div>
  );
}
