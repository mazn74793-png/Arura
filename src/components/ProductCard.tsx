import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { Product } from '../types';
import { useState, lazy, Suspense } from 'react';
import { formatPrice } from '../lib/currency';
import { optimizeImageUrl } from '../lib/media';
import { useStore } from '../context/StoreContext';
import { getCategoryLabel } from '../lib/categories';

const QuickView = lazy(() => import('./QuickView'));

interface ProductCardProps {
  product: Product;
  index: number;
}

export default function ProductCard({ product, index }: ProductCardProps) {
  const { settings } = useStore();
  const [hasHovered, setHasHovered] = useState(false);
  const [isQuickViewOpen, setIsQuickViewOpen] = useState(false);

  const primaryImage = optimizeImageUrl(product.images[0]);
  const secondaryImage = product.images[1] ? optimizeImageUrl(product.images[1]) : '';
  const staggerDelay = Math.min(index, 7) * 0.035;

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: staggerDelay, duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      className="group"
      onMouseEnter={() => {
        if (!hasHovered) setHasHovered(true);
      }}
    >
      <div className="space-y-4">
        {/* Header Row with Name and Status */}
        <div className="flex justify-between items-end gap-2">
          <h4 className="text-[10px] font-mono uppercase tracking-[0.4em] text-neutral-500 group-hover:text-white transition-colors duration-300 truncate">
            {product.name}
          </h4>

          {product.status && product.status !== 'none' && (
            <span
              className={`text-[8px] font-mono uppercase tracking-[0.2em] font-bold shrink-0 ${
                product.status === 'sold'
                  ? 'text-red-500'
                  : product.status === 'sale'
                    ? 'text-amber-400'
                    : 'text-white'
              }`}
            >
              {product.status === 'sold' ? 'Sold Out' : product.status === 'sale' ? 'Sale' : 'New Entry'}
            </span>
          )}
        </div>

        <div className="relative aspect-[3/4] overflow-hidden bg-neutral-900 border border-white/5 group/img">
          <Link to={`/product/${product.id}`} className="block h-full w-full relative">
            <img
              src={primaryImage}
              alt={product.name}
              loading={index < 4 ? 'eager' : 'lazy'}
              decoding="async"
              className={`h-full w-full object-cover transition-transform duration-500 will-change-transform group-hover/img:scale-105 ${
                product.status === 'sold' ? 'grayscale opacity-50' : 'brightness-90 group-hover/img:brightness-100'
              }`}
              referrerPolicy="no-referrer"
            />
            {hasHovered && secondaryImage && (
              <img
                src={secondaryImage}
                alt={`${product.name} alternate view`}
                decoding="async"
                className={`hidden md:block absolute inset-0 h-full w-full object-cover opacity-0 group-hover/img:opacity-100 transition-opacity duration-300 ${
                  product.status === 'sold' ? 'grayscale opacity-50' : 'brightness-95'
                }`}
                referrerPolicy="no-referrer"
              />
            )}
          </Link>

          {product.status === 'sold' && (
            <div className="absolute inset-0 flex items-center justify-center z-10 pointer-events-none">
              <span className="text-[10px] font-mono uppercase tracking-[0.8em] text-white/40 rotate-12 border border-white/10 px-4 py-2 bg-black/60">
                Unavailable
              </span>
            </div>
          )}

          {/* Quick View Button Overlay */}
          <div className="hidden md:flex absolute inset-x-0 bottom-0 p-4 translate-y-full group-hover/img:translate-y-0 transition-transform duration-200 bg-black/85 border-t border-white/10 items-center justify-center">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsQuickViewOpen(true);
              }}
              className="w-full py-3.5 bg-white text-black font-mono font-bold text-[10px] uppercase tracking-[0.3em] hover:bg-neutral-200 transition-colors active:scale-95"
            >
              Quick View
            </button>
          </div>
        </div>

        <Link to={`/product/${product.id}`} className="flex flex-col gap-2">
          <div className="flex justify-between items-end pt-1 gap-2">
            <h3 className="text-xs font-display uppercase tracking-wider text-neutral-400 group-hover:text-white transition-colors duration-200 truncate">
              {product.name}
            </h3>
            <div className="flex items-center gap-3 shrink-0 tabular-nums">
              {product.originalPrice && product.originalPrice > product.price && (
                <span className="relative text-[10px] font-mono text-neutral-600 px-1">
                  {formatPrice(product.originalPrice)}
                  <span className="absolute left-0 right-0 top-1/2 h-px bg-red-500/60 -rotate-[25deg] transform origin-center" />
                </span>
              )}
              <span className="text-[10px] font-mono text-white">{formatPrice(product.price)}</span>
            </div>
          </div>
          <div className="h-px w-0 group-hover:w-full bg-white/20 transition-all duration-300" />
          <p className="text-[10px] font-mono text-neutral-600 uppercase tracking-widest">
            {getCategoryLabel(settings.categories, product.category)}
          </p>
        </Link>
      </div>

      {isQuickViewOpen && (
        <Suspense fallback={null}>
          <QuickView
            product={product}
            isOpen={isQuickViewOpen}
            onClose={() => setIsQuickViewOpen(false)}
          />
        </Suspense>
      )}
    </motion.div>
  );
}
