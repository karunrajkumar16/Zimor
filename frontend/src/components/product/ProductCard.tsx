'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { Heart } from 'lucide-react';
import { Product } from '@/types';
import { useWishlist } from '@/context/WishlistContext';
import { DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';

interface ProductCardProps {
  product: Product;
  onQuickView?: (product: Product) => void;
  priority?: boolean;
  columns?: 2 | 3 | 4;
  collectionCompact?: boolean;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  priority = false,
  columns = 4,
  collectionCompact = false,
}) => {
  const { isInWishlist, toggleWishlist } = useWishlist();
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);

  const discountPercent = Math.round(
    ((product.compareAtPrice - product.price) / product.compareAtPrice) * 100
  );

  const inWishlist = isInWishlist(product.id);

  // Clean model title matching reference style
  const getProductDisplayTitle = () => {
    if (product.id.includes('delo')) {
      return product.id.includes('noir') ? 'Delo Tote — Noir' : 'Delo Tote';
    }
    if (product.id.includes('rabota')) {
      return product.id.includes('espresso') ? 'Rabota Tote — Espresso' : 'Rabota Tote';
    }
    if (product.id.includes('classic')) {
      return product.id.includes('tan') ? 'Classic Shoulder Bag — Tan' : 'Classic Shoulder Bag';
    }
    return product.name;
  };

  const title = getProductDisplayTitle();

  return (
    <div className="group flex flex-col relative bg-transparent">
      {/* Frameless Studio Image Canvas */}
      <div
        className={`relative w-full ${
          collectionCompact ? 'aspect-[3/4] bg-[#D9D8D8]' : 'aspect-[4/5] bg-white'
        } overflow-hidden flex items-center justify-center`}
      >
        <Link href={`/product/${product.slug}`} className="block w-full h-full relative" aria-label={`View ${product.name}`}>
          <Image
            src={product.images?.[selectedImageIndex]?.url || product.images?.[0]?.url || DEFAULT_PRODUCT_MEDIA_URL}
            alt={product.images?.[selectedImageIndex]?.alt || product.name}
            fill
            priority={priority}
            fetchPriority={priority ? 'high' : undefined}
            loading={priority ? 'eager' : 'lazy'}
            decoding="async"
            sizes={
              collectionCompact
                ? '(max-width: 767px) 64vw, 270px'
                : columns === 2
                  ? '(max-width: 640px) 48vw, 50vw'
                  : '(max-width: 640px) 48vw, (max-width: 1024px) 33vw, 25vw'
            }
            className={`${
              collectionCompact ? 'object-cover object-center p-0' : 'object-contain p-3 sm:p-5 lg:p-6'
            } ${product.isComingSoon ? 'filter blur-[7px] scale-105' : ''}`}
          />
        </Link>

        {/* Top Left: Coming Soon Badge */}
        {product.isComingSoon && (
          <div className="absolute top-2.5 left-2.5 sm:top-3.5 sm:left-3.5 z-10 bg-black/90 backdrop-blur-xs text-white text-[9px] sm:text-[10px] font-semibold uppercase tracking-widest px-2.5 py-1">
            COMING SOON
          </div>
        )}

        {/* Top Right: Delicate Minimalist Outline Heart Icon */}
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            toggleWishlist(product.id, product);
          }}
          className="absolute top-2 right-2 sm:top-3 sm:right-3 z-10 text-ink/80 hover:text-ink transition-colors p-1.5"
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
        >
          <Heart
            className={`w-4 h-4 stroke-[1.4] transition-all ${inWishlist ? 'fill-black text-black' : 'text-ink/80 hover:text-ink'}`}
          />
        </button>
      </div>

      {/* Details Container Below Image — Clean Typographic Hierarchy */}
      <div className={collectionCompact ? 'pt-2 sm:pt-2.5 space-y-0.5' : 'pt-2.5 sm:pt-3 space-y-1'}>
        {/* Line 1: Product Name */}
        <Link
          href={`/product/${product.slug}`}
          className="block text-[13px] sm:text-[14px] font-primary font-medium text-ink hover:text-ink-muted transition-colors truncate leading-snug"
        >
          {title}
        </Link>

        {/* Line 2: Price & Discount */}
        <div className="flex items-baseline flex-wrap gap-x-1.5 gap-y-0.5 font-secondary">
          <span className="text-[13px] sm:text-[13.5px] font-semibold text-ink">
            ₹{product.price.toLocaleString('en-IN')}
          </span>
          {product.compareAtPrice > product.price && (
            <span className="text-[11px] sm:text-xs text-ink-muted line-through font-normal">
              ₹{product.compareAtPrice.toLocaleString('en-IN')}
            </span>
          )}
          {!product.isComingSoon && discountPercent > 0 && (
            <span className="text-[10.5px] sm:text-[11px] font-medium text-ink-muted whitespace-nowrap">
              ({discountPercent}% off)
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
