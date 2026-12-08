import { useState, useEffect, lazy, Suspense } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Product, Gender } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { ChevronLeft, Plus, Minus, Info, ShoppingBag, Heart, CheckCircle2, AlertCircle } from 'lucide-react';
import { cn } from '../lib/utils';
import SwipeableGallery from '../components/SwipeableGallery';
import { formatPrice } from '../lib/currency';
import { updatePageSEO, resolveAbsoluteUrl } from '../lib/seo';
import { optimizeImageUrl } from '../lib/media';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { getCategoryLabel } from '../lib/categories';

const ImageZoomModal = lazy(() => import('../components/ImageZoomModal'));
const ProductReviews = lazy(() => import('../components/ProductReviews'));

export default function ProductDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addToCart, setIsCartOpen, cart } = useCart();
  const { wishlist, toggleWishlist, user } = useAuth();
  const { settings, getCachedProduct } = useStore();

  const cachedProduct = id ? getCachedProduct(id) : undefined;

  const [product, setProduct] = useState<Product | null>(cachedProduct || null);
  const [loading, setLoading] = useState<boolean>(!cachedProduct);
  const [selectedSize, setSelectedSize] = useState<string>(cachedProduct?.sizes?.[0] || '');
  const [selectedColor, setSelectedColor] = useState<string>(cachedProduct?.colors?.[0]?.name || '');
  const [selectedGender, setSelectedGender] = useState<Gender>(
    cachedProduct && cachedProduct.gender !== 'unisex' ? cachedProduct.gender : 'man'
  );
  const [quantity, setQuantity] = useState(1);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isZoomOpen, setIsZoomOpen] = useState(false);

  const logoUrl = optimizeImageUrl(settings.logoUrl);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    if (cachedProduct) {
      setProduct(cachedProduct);
      setSelectedSize((prev) => prev || cachedProduct.sizes[0] || '');
      setSelectedColor((prev) => prev || cachedProduct.colors?.[0]?.name || '');
      setSelectedGender(cachedProduct.gender !== 'unisex' ? cachedProduct.gender : 'man');
      setLoading(false);
    }
  }, [cachedProduct]);

  useEffect(() => {
    let active = true;
    async function fetchProduct() {
      if (!id) return;
      if (!cachedProduct) setLoading(true);
      try {
        const docRef = doc(db, 'products', id);
        const docSnap = await getDoc(docRef);
        if (active && docSnap.exists()) {
          const data = docSnap.data() as Product;
          const fresh = { ...data, id: docSnap.id };
          setProduct(fresh);
          setSelectedSize((prev) => prev || data.sizes[0] || '');
          if (data.colors && data.colors.length > 0) {
            setSelectedColor((prev) => prev || data.colors![0].name);
          }
          setSelectedGender(data.gender !== 'unisex' ? data.gender : 'man');
        }
      } catch (error) {
        console.error('Error fetching product:', error);
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchProduct();
    return () => {
      active = false;
    };
  }, [id, cachedProduct]);

  useEffect(() => {
    if (!product) return;
    const categoryLabel = getCategoryLabel(settings.categories, product.category);
    updatePageSEO({
      title: `${product.name} – Aurora Brand (Arura)`,
      description:
        product.description ||
        `Shop ${product.name} (${categoryLabel}) from Aurora Brand for ${formatPrice(product.price)}.`,
      image: product.images?.[0],
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description: product.description || `${product.name} from Aurora Brand.`,
        image: (product.images || []).map(resolveAbsoluteUrl),
        brand: {
          '@type': 'Brand',
          name: 'Aurora Brand',
        },
        category: categoryLabel,
        offers: {
          '@type': 'Offer',
          priceCurrency: 'EGP',
          price: product.price,
          availability:
            product.status === 'sold'
              ? 'https://schema.org/OutOfStock'
              : 'https://schema.org/InStock',
          url: window.location.href,
        },
      },
    });
  }, [product, settings.categories]);

  const handleAddToCart = () => {
    if (!product) return;
    if (!selectedSize) {
      showToast('Please select a size', 'error');
      return;
    }

    addToCart({
      productId: product.id,
      name: product.name,
      price: product.price,
      size: selectedSize,
      color: selectedColor,
      quantity,
      gender: selectedGender,
      image: product.colors?.find((c) => c.name === selectedColor)?.image || product.images[0],
    });

    showToast(`Added ${product.name} to dispatch`);
  };

  if (loading && !product)
    return (
      <div className="h-screen bg-black flex items-center justify-center font-mono text-[10px] uppercase tracking-widest text-neutral-500 animate-pulse">
        Revealing details...
      </div>
    );

  if (!product)
    return (
      <div className="h-screen bg-black flex flex-col items-center justify-center gap-6 px-6 text-center">
        <p className="font-mono text-xs uppercase tracking-widest text-neutral-400">
          Product not found or no longer available
        </p>
        <button
          onClick={() => navigate('/shop')}
          className="px-8 py-3 bg-white text-black font-mono text-[10px] font-bold uppercase tracking-widest hover:bg-neutral-200 transition-colors"
        >
          Back to Collection
        </button>
      </div>
    );

  const selectedColorImage = selectedColor
    ? product.colors?.find((c) => c.name === selectedColor)?.image
    : undefined;
  const galleryImages =
    product.images.length > 0
      ? product.images.map((img, idx) => (idx === 0 && selectedColorImage ? selectedColorImage : img))
      : selectedColorImage
        ? [selectedColorImage]
        : [];

  return (
    <div className="min-h-screen bg-black text-white selection:bg-white selection:text-black">
      <nav className="p-4 md:p-6 flex justify-between items-center border-b border-white/5 sticky top-0 bg-black/85 backdrop-blur-md z-40">
        <button
          onClick={() => navigate('/shop')}
          className="flex items-center gap-2 text-[10px] md:text-xs font-mono uppercase tracking-widest text-neutral-500 hover:text-white transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> <span className="hidden sm:inline">Back</span>
        </button>
        <div className="cursor-pointer" onClick={() => navigate('/')}>
          {logoUrl ? (
            <img src={logoUrl} alt="Aurora Brand Logo" className="h-6 md:h-8 w-auto brightness-200" />
          ) : (
            <div className="text-xl md:text-2xl font-display tracking-tighter uppercase">AURORA</div>
          )}
        </div>
        <button
          onClick={() => setIsCartOpen(true)}
          className="relative p-2 text-neutral-400 hover:text-white transition-colors"
          aria-label="Open bag"
        >
          <ShoppingBag className="w-5 h-5" />
          {cart.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-white text-black text-[8px] font-bold rounded-full flex items-center justify-center tabular-nums">
              {cart.length}
            </span>
          )}
        </button>
      </nav>

      <main className="max-w-7xl mx-auto px-4 md:px-6 py-8 md:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-16 items-start">
          {/* Gallery */}
          <div className="space-y-4">
            <SwipeableGallery
              images={galleryImages}
              activeIndex={activeImageIndex}
              onChangeIndex={setActiveImageIndex}
              alt={product.name}
              onImageClick={() => setIsZoomOpen(true)}
              className="aspect-[3/4] bg-neutral-900 border border-white/5"
            />

            {galleryImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                {galleryImages.map((img, i) => (
                  <button
                    key={`${img}-${i}`}
                    onClick={() => setActiveImageIndex(i)}
                    className={cn(
                      'flex-shrink-0 w-20 aspect-[3/4] bg-neutral-900 border overflow-hidden transition-all duration-200',
                      activeImageIndex === i
                        ? 'border-white'
                        : 'border-white/5 opacity-40 hover:opacity-100'
                    )}
                  >
                    <img
                      src={optimizeImageUrl(img)}
                      alt={`${product.name} thumbnail ${i + 1}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                ))}
              </div>
            )}

            {isZoomOpen && (
              <Suspense fallback={null}>
                <ImageZoomModal
                  images={galleryImages}
                  initialIndex={activeImageIndex}
                  isOpen={isZoomOpen}
                  onClose={() => setIsZoomOpen(false)}
                  alt={product.name}
                />
              </Suspense>
            )}
          </div>

          {/* Details */}
          <div className="lg:sticky lg:top-32 space-y-8 md:space-y-12">
            <header className="space-y-3 md:space-y-4">
              <div className="flex justify-between items-start">
                <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-[0.3em]">
                  {getCategoryLabel(settings.categories, product.category)}
                </p>
                {product.status && product.status !== 'none' && (
                  <span
                    className={`px-3 py-1.5 text-[8px] font-mono uppercase tracking-[0.2em] border ${
                      product.status === 'sold'
                        ? 'bg-red-500/10 border-red-500/40 text-red-500'
                        : product.status === 'sale'
                          ? 'bg-amber-400/10 border-amber-400/40 text-amber-400'
                          : 'bg-white/10 border-white/20 text-white'
                    }`}
                  >
                    {product.status === 'sold' ? 'Sold Out' : product.status === 'sale' ? 'Sale' : 'New Entry'}
                  </span>
                )}
              </div>
              <h1 className="text-3xl md:text-6xl font-display tracking-tighter leading-tight uppercase">{product.name}</h1>
              <div className="flex items-center gap-6 tabular-nums">
                {product.originalPrice && product.originalPrice > product.price && (
                  <div className="relative group">
                    <span className="text-xl md:text-3xl font-mono text-neutral-600 px-2 leading-none block">
                      {formatPrice(product.originalPrice)}
                    </span>
                    <div className="absolute left-0 right-0 top-1/2 h-[2px] bg-red-600/80 -rotate-[15deg] transform origin-center shadow-[0_0_10px_rgba(220,38,38,0.4)]" />
                  </div>
                )}
                <p className="text-2xl md:text-4xl font-mono text-white leading-none">{formatPrice(product.price)}</p>
              </div>
            </header>

            <div className="space-y-6 md:space-y-8">
              <div className="space-y-3 md:space-y-4">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Select Gender</label>
                <div className="flex gap-2 md:gap-4">
                  {['man', 'woman'].map((g) => (
                    <button
                      key={g}
                      onClick={() => setSelectedGender(g as Gender)}
                      disabled={product.gender !== 'unisex' && product.gender !== g}
                      className={cn(
                        'flex-1 py-3 border text-[10px] font-mono uppercase tracking-widest transition-colors',
                        selectedGender === g ? 'bg-white text-black border-white' : 'border-white/10 text-neutral-500 hover:border-white/40',
                        product.gender !== 'unisex' && product.gender !== g && 'opacity-20 cursor-not-allowed'
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3 md:space-y-4">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Select Size</label>
                <div className="grid grid-cols-4 gap-2">
                  {product.sizes.map((size) => (
                    <button
                      key={size}
                      onClick={() => setSelectedSize(size)}
                      className={cn(
                        'py-3 border text-[10px] font-mono uppercase tracking-widest transition-colors',
                        selectedSize === size ? 'bg-white text-black border-white' : 'border-white/10 text-neutral-500 hover:border-white/40'
                      )}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>

              {product.colors && product.colors.length > 0 && (
                <div className="space-y-3 md:space-y-4">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Select Color</label>
                  <div className="flex flex-wrap gap-4">
                    {product.colors.map((color) => (
                      <button
                        key={color.name}
                        onClick={() => {
                          setSelectedColor(color.name);
                          setActiveImageIndex(0);
                        }}
                        className="group flex flex-col items-center gap-2"
                        title={color.name}
                      >
                        <div
                          className={cn(
                            'w-10 h-10 rounded-full border-2 transition-transform p-0.5',
                            selectedColor === color.name ? 'border-white scale-110' : 'border-white/10 hover:border-white/40'
                          )}
                        >
                          <div
                            className="w-full h-full rounded-full"
                            style={{ backgroundColor: color.hex }}
                          />
                        </div>
                        <span
                          className={cn(
                            'text-[8px] font-mono uppercase tracking-widest transition-colors',
                            selectedColor === color.name ? 'text-white' : 'text-neutral-500'
                          )}
                        >
                          {color.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-3 md:space-y-4">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Quantity</label>
                <div className="flex items-center gap-6 py-2 px-4 border border-white/10 w-fit">
                  <button onClick={() => setQuantity(Math.max(1, quantity - 1))} className="hover:text-neutral-400">
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono text-sm w-8 text-center tabular-nums">{quantity}</span>
                  <button onClick={() => setQuantity(quantity + 1)} className="hover:text-neutral-400">
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="flex gap-4">
              {product.status === 'sold' ? (
                <div className="flex-1 py-5 bg-neutral-900 border border-white/10 text-neutral-500 font-mono font-bold uppercase tracking-[0.3em] text-[10px] md:text-sm text-center">
                  Coming Soon
                </div>
              ) : (
                <button
                  onClick={handleAddToCart}
                  className="flex-1 py-5 bg-white text-black font-mono font-bold uppercase tracking-[0.3em] hover:bg-neutral-200 transition-colors text-[10px] md:text-sm active:scale-[0.99]"
                >
                  Secure Choice
                </button>
              )}
              <button
                onClick={() => (user ? toggleWishlist(product.id) : navigate('/auth'))}
                className={cn(
                  'px-6 border transition-colors duration-200',
                  wishlist.includes(product.id)
                    ? 'bg-white text-black border-white'
                    : 'border-white/10 text-white hover:border-white/30'
                )}
              >
                <Heart className={cn('w-4 h-4', wishlist.includes(product.id) && 'fill-current')} />
              </button>
            </div>

            <div className="pt-8 md:pt-12 space-y-4 md:space-y-8 border-t border-white/5">
              <div className="flex items-start gap-4">
                <Info className="w-5 h-5 text-neutral-500 mt-1" />
                <div className="space-y-3">
                  <h4 className="text-[10px] font-mono uppercase tracking-widest text-neutral-300">Description</h4>
                  <p className="text-xs md:text-sm text-neutral-400 leading-relaxed font-light">
                    {product.description ||
                      'A masterfully crafted piece reflecting the Aurora aesthetic. Designed for durability and comfort with high-quality materials.'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4 text-[8px] font-mono uppercase tracking-widest text-neutral-600">
                <div className="p-4 border border-white/5">Ethically Sourced</div>
                <div className="p-4 border border-white/5">Lifetime Assembly</div>
                <div className="p-4 border border-white/5">Sync with Essentials</div>
                <div className="p-4 border border-white/5">Limited Edition</div>
              </div>
            </div>
          </div>
        </div>

        {/* Reviews Section (lazy-loaded) */}
        {product && (
          <Suspense fallback={null}>
            <ProductReviews productId={product.id} />
          </Suspense>
        )}
      </main>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-6 right-6 z-[999] max-w-sm w-full bg-neutral-900 border border-white/10 px-6 py-4 flex items-center justify-between gap-4 shadow-2xl rounded-xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-3">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-200">{toast.message}</p>
            </div>
            <button
              onClick={() => setToast(null)}
              className="text-neutral-500 hover:text-white text-xs font-mono"
            >
              [X]
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
