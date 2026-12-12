'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { X, Heart, ShoppingBag, Check, Star } from 'lucide-react';
import { Product } from '@/types';
import { useCart } from '@/context/CartContext';
import { useWishlist } from '@/context/WishlistContext';
import { trackMetaViewContent } from '@/lib/metaPixel';
import { useMetaTrackingConsent } from '@/lib/metaConsent';
import { DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';
import { getProductStockIndicator } from '@/lib/stockStatus';

interface QuickViewModalProps {
  product: Product | null;
  onClose: () => void;
}

export const QuickViewModal: React.FC<QuickViewModalProps> = ({ product, onClose }) => {
  const { addItem } = useCart();
  const { isInWishlist, toggleWishlist } = useWishlist();
  const [selectedImage, setSelectedImage] = useState(0);
  const lastTrackedProductIdRef = useRef<string | null>(null);
  const hasTrackingConsent = useMetaTrackingConsent();
  const quantity = 1;

  useEffect(() => {
    if (!product?.id || !hasTrackingConsent) return;
    if (lastTrackedProductIdRef.current === product.id) return;
    lastTrackedProductIdRef.current = product.id;
    trackMetaViewContent(product);
  }, [product, hasTrackingConsent]);

  useEffect(() => {
    if (!product) return;
    setSelectedImage(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const inWishlist = isInWishlist(product.id);
  const stockInfo = getProductStockIndicator(product.stock);
  const safeImages = Array.isArray(product.images) ? product.images : [];
  const mainImage = safeImages[selectedImage] || safeImages[0];

  const handleAddToCart = () => {
    if (product.isComingSoon || stockInfo.isOutOfStock) return;
    addItem(product, quantity);
    onClose();
  };

  return (
    <div data-lenis-prevent className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />

      {/* Modal Content */}
      <div data-lenis-prevent className="relative w-full max-w-3xl bg-canvas-card border border-line rounded-lg shadow-lift overflow-hidden z-10 my-8">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 z-20 p-2 text-ink-muted hover:text-ink rounded-full bg-canvas/80 transition-colors"
          aria-label="Close modal"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          {/* Gallery Column */}
          <div className="p-4 sm:p-6 bg-canvas-alt flex flex-col justify-between">
            <div className="relative aspect-square w-full rounded border border-line overflow-hidden bg-white">
              <Image
                src={mainImage?.url || DEFAULT_PRODUCT_MEDIA_URL}
                alt={mainImage?.alt || product.name}
                fill
                loading="lazy"
                decoding="async"
                sizes="(max-width: 768px) 92vw, 380px"
                className={`object-cover ${product.isComingSoon ? 'filter blur-[7px] scale-105' : ''}`}
              />
              {product.isComingSoon && (
                <div className="absolute top-2.5 left-2.5 bg-black/90 backdrop-blur-xs text-white text-[9px] font-bold uppercase tracking-widest px-2.5 py-1">
                  COMING SOON
                </div>
              )}
            </div>

            {/* Thumbnail Row */}
            <div className="flex gap-2 mt-3 overflow-x-auto pb-1">
              {safeImages.map((img, idx) => (
                <button
                  key={`${img.url}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImage(idx)}
                  className={`relative w-14 h-14 rounded border shrink-0 overflow-hidden transition-all ${selectedImage === idx ? 'ring-2 ring-black border-transparent' : 'border-line opacity-75 hover:opacity-100'
                    }`}
                >
                  <Image src={img.url || DEFAULT_PRODUCT_MEDIA_URL} alt={img.alt || product.name} fill loading="lazy" decoding="async" sizes="56px" className="object-cover" />
                </button>
              ))}
            </div>
          </div>

          {/* Info Column */}
          <div className="p-6 sm:p-8 flex flex-col justify-between space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs text-ink-muted mb-1">
                <span className="uppercase tracking-widest font-semibold text-black">
                  {product.categoryLabel}
                </span>
                <div className="flex items-center gap-1 text-black">
                  <Star className="w-3.5 h-3.5 fill-black text-black" />
                  <span className="font-semibold text-ink">{Number(product.averageRating ?? 0).toFixed(1)}</span>
                  <span>({product.numReviews ?? 0} reviews)</span>
                </div>
              </div>

              <h2 className="text-lg sm:text-xl font-semibold font-primary text-ink">{product.name}</h2>
              <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                {product.tagline}
              </p>

              {/* Price */}
              <div className="flex items-baseline gap-3 mt-3">
                <span className="text-xl font-bold text-ink">
                  ₹{product.price.toLocaleString('en-IN')}
                </span>
                {product.compareAtPrice > product.price && (
                  <>
                    <span className="text-sm text-ink-muted line-through">
                      ₹{product.compareAtPrice.toLocaleString('en-IN')}
                    </span>
                    <span className="text-xs font-semibold text-black bg-neutral-100 px-2 py-0.5 rounded">
                      Save ₹{(product.compareAtPrice - product.price).toLocaleString('en-IN')}
                    </span>
                  </>
                )}
              </div>

              {/* Laptop fit indicator */}
              <div className="mt-4 p-2.5 bg-canvas rounded border border-line text-xs text-ink-secondary flex items-center gap-2">
                <Check className="w-4 h-4 text-ink shrink-0" />
                <span>{product.laptopCompatibility}</span>
              </div>
            </div>

            {/* CTAs */}
            <div className="space-y-3 pt-3 border-t border-line">
              <div className="flex gap-3">
                {product.isComingSoon || stockInfo.isOutOfStock ? (
                  <button
                    type="button"
                    disabled
                    className="flex-1 bg-[#b4b4b4]/20 text-ink-muted py-3 px-4 rounded font-primary font-medium text-sm tracking-normal flex items-center justify-center gap-2 cursor-not-allowed border border-line"
                  >
                    <span>{product.isComingSoon ? 'Coming Soon' : 'Out of Stock'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    className="flex-1 bg-ink hover:bg-neutral-800 text-white py-3 px-4 rounded font-primary font-medium text-sm tracking-normal flex items-center justify-center gap-2 transition-colors"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>Add to Bag</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id, product)}
                  className={`p-3 rounded border transition-colors ${inWishlist ? 'border-black text-black bg-black/5' : 'border-line text-ink hover:border-ink'
                    }`}
                  aria-label="Wishlist toggle"
                >
                  <Heart className={`w-4 h-4 ${inWishlist ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <Link
                  href={`/product/${product.slug}`}
                  onClick={onClose}
                  className="text-black hover:text-[#b4b4b4] font-medium underline"
                >
                  View Full Specifications & Reviews →
                </Link>
                <span className="text-[11px] text-ink-muted">Free Standard Shipping on orders ₹2,000+</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QuickViewModal;

