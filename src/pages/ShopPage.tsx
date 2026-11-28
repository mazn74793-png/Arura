import { useState, useEffect, useMemo } from 'react';
import { collection, query, getDocs, orderBy, doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Product, Category } from '../types';
import ProductCard from '../components/ProductCard';
import LegalModal, { LegalTopic } from '../components/LegalModal';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ShoppingBag, ChevronLeft, Search, X, User } from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { updatePageSEO, resolveAbsoluteUrl } from '../lib/seo';

export default function ShopPage() {
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCat = (searchParams.get('category') as Category | 'all') || 'all';
  const initialSearch = searchParams.get('q') || '';
  const initialStatus = searchParams.get('status') || '';

  const [activeCategory, setActiveCategory] = useState<Category | 'all'>(initialCat);
  const [statusFilter, setStatusFilter] = useState<string>(initialStatus);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [isSearchOpen, setIsSearchOpen] = useState(Boolean(initialSearch));

  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [socialLinks, setSocialLinks] = useState<{ instagram?: string; facebook?: string; whatsapp?: string } | null>(null);
  const [contactEmail, setContactEmail] = useState<string>('');
  const [legalTopic, setLegalTopic] = useState<LegalTopic>(null);

  const navigate = useNavigate();
  const { setIsCartOpen, cart } = useCart();
  const { user, isAdmin } = useAuth();

  const categories: { id: Category | 'all'; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'pants', label: 'Pants' },
    { id: 'shirt', label: 'Shirts' },
    { id: 'basic-tops', label: 'Basic Tops' },
    { id: 'sets', label: 'Sets' },
    { id: 'sweatshirts', label: 'Sweatshirts' },
    { id: 'hoodies', label: 'Hoodies' },
    { id: 'shorts', label: 'Shorts' },
    { id: 'accessories', label: 'Accessories' },
    { id: 'jackets', label: 'Jackets' },
  ];

  useEffect(() => {
    const catParam = (searchParams.get('category') as Category | 'all') || 'all';
    const qParam = searchParams.get('q') || '';
    const stParam = searchParams.get('status') || '';
    setActiveCategory(catParam);
    setSearchQuery(qParam);
    setStatusFilter(stParam);
  }, [searchParams]);

  useEffect(() => {
    async function fetchSettings() {
      try {
        const docRef = doc(db, 'settings', 'global');
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          if (data.logoUrl) setLogoUrl(data.logoUrl);
          if (data.socialLinks) setSocialLinks(data.socialLinks);
          if (data.contactEmail) setContactEmail(data.contactEmail);
        }
      } catch (error) {
        console.error(error);
      }
    }
    fetchSettings();
  }, []);

  useEffect(() => {
    async function fetchProducts() {
      setLoading(true);
      try {
        const productsRef = collection(db, 'products');
        const q = query(productsRef, orderBy('createdAt', 'desc'));
        const querySnapshot = await getDocs(q);
        const productsData = querySnapshot.docs.map(d => ({
          id: d.id,
          ...d.data()
        })) as Product[];
        setAllProducts(productsData);
      } catch (error) {
        console.error('Error fetching products:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchProducts();
  }, []);

  const products = useMemo(() => {
    let list = allProducts;

    if (activeCategory !== 'all') {
      list = list.filter(p => p.category === activeCategory);
    }

    if (statusFilter) {
      list = list.filter(p => p.status === statusFilter);
    }

    if (searchQuery.trim()) {
      const qLower = searchQuery.toLowerCase().trim();
      list = list.filter(
        p =>
          p.name.toLowerCase().includes(qLower) ||
          p.category.toLowerCase().includes(qLower) ||
          (p.description && p.description.toLowerCase().includes(qLower))
      );
    }

    return list;
  }, [allProducts, activeCategory, statusFilter, searchQuery]);

  // Dynamic SEO & Collection Structured Data with product images
  useEffect(() => {
    const categoryLabel =
      activeCategory === 'all'
        ? 'Full Collection'
        : categories.find(c => c.id === activeCategory)?.label || activeCategory;

    updatePageSEO({
      title: `${categoryLabel} – Aurora Brand (Arura)`,
      description: `Browse ${categoryLabel.toLowerCase()} from Aurora Brand (Arura). Architectural minimalist streetwear delivered across Egypt.`,
      image: products[0]?.images?.[0],
      jsonLd:
        products.length > 0
          ? {
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: `Aurora Brand – ${categoryLabel}`,
              itemListElement: products.slice(0, 12).map((p, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                url: `${window.location.origin}/product/${p.id}`,
                name: p.name,
                image: resolveAbsoluteUrl(p.images?.[0]),
              })),
            }
          : null,
    });
  }, [activeCategory, products]);

  const handleCategoryChange = (cat: Category | 'all') => {
    setActiveCategory(cat);
    setStatusFilter('');
    const nextParams = new URLSearchParams();
    if (cat !== 'all') nextParams.set('category', cat);
    if (searchQuery.trim()) nextParams.set('q', searchQuery.trim());
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div className="min-h-screen bg-black text-white selection:bg-white selection:text-black">
      {/* Navbar */}
      <nav className="sticky top-0 z-40 bg-black/80 backdrop-blur-md border-b border-white/5 p-4 md:p-6 flex justify-between items-center">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-2 text-[10px] md:text-xs font-mono uppercase tracking-widest text-neutral-500 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" /> <span className="hidden sm:inline">Back</span>
          </button>
          <button
            onClick={() => setIsSearchOpen(!isSearchOpen)}
            className="p-2 text-neutral-500 hover:text-white transition-colors"
            aria-label="Search collection"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        <div className="cursor-pointer" onClick={() => navigate('/')}>
          {logoUrl ? (
            <img src={logoUrl} alt="Aurora Brand Logo" className="h-6 md:h-8 w-auto brightness-200" />
          ) : (
            <div className="text-xl md:text-2xl font-display tracking-tighter uppercase">AURORA</div>
          )}
        </div>

        <div className="flex items-center gap-3 md:gap-6">
          {isAdmin && (
            <button
              onClick={() => navigate('/admin')}
              className="px-2.5 py-1 border border-white/15 bg-white/5 hover:bg-white hover:text-black text-neutral-200 transition-colors text-[9px] md:text-[10px] font-mono uppercase tracking-widest"
              title="Admin Control"
            >
              Admin
            </button>
          )}
          <button
            onClick={() => navigate(user ? '/profile' : '/auth')}
            className="p-2 text-neutral-500 hover:text-white transition-colors"
            aria-label="Account"
          >
            <User className="w-5 h-5" strokeWidth={1} />
          </button>
          <button
            onClick={() => setIsCartOpen(true)}
            className="relative group p-2"
            aria-label="Shopping bag"
          >
            <ShoppingBag className="w-5 h-5 text-white group-hover:scale-110 transition-transform" strokeWidth={1.5} />
            {cart.length > 0 && (
              <span className="absolute -top-1 -right-1 w-4 h-4 bg-white text-black text-[8px] font-bold rounded-full flex items-center justify-center tabular-nums">
                {cart.length}
              </span>
            )}
          </button>
        </div>
      </nav>

      {/* Search Overlay */}
      <AnimatePresence>
        {isSearchOpen && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-[65px] md:top-[81px] inset-x-0 bg-black border-b border-white/10 z-30 p-6"
          >
            <div className="max-w-3xl mx-auto relative">
              <input
                autoFocus
                type="text"
                placeholder="SEARCH COLLECTION"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent border-none text-2xl md:text-4xl font-display uppercase tracking-tighter outline-none placeholder:text-neutral-800"
              />
              <button
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchOpen(false);
                }}
                className="absolute right-0 top-1/2 -translate-y-1/2 p-2 text-neutral-500 hover:text-white"
                aria-label="Close search"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-8 md:py-12">
        {/* Category Filters */}
        <div className="mb-12 md:mb-20 overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
          <div className="flex flex-nowrap md:flex-wrap gap-2 md:gap-4 md:justify-center min-w-max md:min-w-0 pb-4 md:pb-0">
            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => handleCategoryChange(cat.id)}
                className={`flex-none px-6 md:px-8 py-3 text-[8px] md:text-[10px] font-mono uppercase tracking-[0.3em] transition-all duration-500 border whitespace-nowrap ${
                  activeCategory === cat.id && !statusFilter
                    ? 'bg-white text-black border-white font-bold'
                    : 'bg-transparent text-neutral-500 border-white/5 hover:border-white/20'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
          {statusFilter === 'new' && (
            <div className="mt-4 flex items-center justify-center gap-3">
              <span className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">
                Showing: New Releases
              </span>
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('');
                  setSearchParams({});
                }}
                className="text-[10px] font-mono uppercase tracking-widest text-white underline"
              >
                Show All
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="h-96 flex items-center justify-center">
            <span className="font-mono text-[10px] uppercase tracking-[0.5em] text-neutral-500 animate-pulse">
              Loading Collection...
            </span>
          </div>
        ) : products.length === 0 ? (
          <div className="h-96 flex flex-col items-center justify-center space-y-6">
            <div className="font-display text-4xl md:text-6xl uppercase tracking-tighter text-white/10">Coming Soon</div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-neutral-500 text-center px-4">
              {activeCategory !== 'all' ? `${activeCategory} collection is being cataloged` : 'No results match your filter'}
            </div>
            <button
              onClick={() => {
                setActiveCategory('all');
                setStatusFilter('');
                setSearchQuery('');
                setSearchParams({});
              }}
              className="text-white border border-white/10 px-8 py-3 font-mono text-[10px] uppercase tracking-widest hover:bg-white hover:text-black transition-all"
            >
              Reset Filter
            </button>
          </div>
        ) : (
          <motion.div
            layout
            className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 md:gap-x-8 gap-y-12 md:gap-y-20"
          >
            {products.map((product, i) => (
              <ProductCard key={product.id} product={product} index={i} />
            ))}
          </motion.div>
        )}
      </main>

      <footer className="py-20 border-t border-white/5 flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-2 cursor-pointer" onClick={() => navigate('/')}>
          {logoUrl ? (
            <img src={logoUrl} alt="Aurora Brand Logo" className="h-8 md:h-12 w-auto opacity-50 hover:opacity-100 transition-opacity" />
          ) : (
            <div className="text-xl md:text-2xl font-display tracking-tighter uppercase opacity-50">AURORA</div>
          )}
          <p className="text-[10px] font-mono text-neutral-600 uppercase tracking-[0.4em] text-center px-4">
            Aurora Brand • Architectural Foundations
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-6 md:gap-8 text-[9px] font-mono text-neutral-500 uppercase tracking-widest px-4">
          {socialLinks?.instagram && (
            <a href={socialLinks.instagram} target="_blank" rel="noreferrer" className="hover:text-white transition-colors">
              Instagram
            </a>
          )}
          {socialLinks?.whatsapp && (
            <a href={`https://wa.me/${socialLinks.whatsapp}`} target="_blank" rel="noreferrer" className="hover:text-white transition-colors">
              WhatsApp
            </a>
          )}
          <button type="button" onClick={() => setLegalTopic('shipping')} className="hover:text-white transition-colors">
            Shipping & Returns
          </button>
          <button type="button" onClick={() => setLegalTopic('privacy')} className="hover:text-white transition-colors">
            Privacy
          </button>
          {contactEmail && (
            <a href={`mailto:${contactEmail}`} className="hover:text-white transition-colors">
              Contact
            </a>
          )}
        </div>
      </footer>

      <LegalModal topic={legalTopic} onClose={() => setLegalTopic(null)} contactEmail={contactEmail} />
    </div>
  );
}
