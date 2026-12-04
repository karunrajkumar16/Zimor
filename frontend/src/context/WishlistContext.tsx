'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { Product } from '@/types';
import { useProducts } from '@/context/ProductContext';
import { trackMetaAddToWishlist } from '@/lib/metaPixel';

interface WishlistContextType {
  wishlistIds: string[];
  toggleWishlist: (productId: string, product?: Product) => void;
  isInWishlist: (productId: string) => boolean;
  removeFromWishlist: (productId: string) => void;
  clearWishlist: () => void;
  wishlistCount: number;
}

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

const STORAGE_KEY = 'zimor_wishlist_v1';

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { products } = useProducts();
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);
  const wishlistIdsRef = useRef<string[]>([]);

  useEffect(() => {
    wishlistIdsRef.current = wishlistIds;
  }, [wishlistIds]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setWishlistIds(parsed.filter((id): id is string => typeof id === 'string'));
        }
      }
    } catch (e) {
      console.error('Failed reading wishlist from localStorage', e);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch (e) {
      console.error('Failed saving wishlist to localStorage', e);
    }
  }, [wishlistIds, isLoaded]);

  const toggleWishlist = useCallback(
    (productId: string, productMeta?: Product) => {
      const currentlyWishlisted = wishlistIdsRef.current.includes(productId);
      const nextIds = currentlyWishlisted
        ? wishlistIdsRef.current.filter((id) => id !== productId)
        : [...wishlistIdsRef.current, productId];
      wishlistIdsRef.current = nextIds;
      setWishlistIds(nextIds);

      if (!currentlyWishlisted) {
        const matched =
          productMeta || products.find((p) => p.id === productId || p.slug === productId);
        if (matched) {
          trackMetaAddToWishlist(matched);
        }
      }
    },
    [products]
  );

  const isInWishlist = useCallback((productId: string) => wishlistIds.includes(productId), [wishlistIds]);

  const removeFromWishlist = useCallback((productId: string) => {
    setWishlistIds((prev) => prev.filter((id) => id !== productId));
  }, []);

  const clearWishlist = useCallback(() => setWishlistIds([]), []);

  const contextValue = useMemo(
    () => ({
      wishlistIds,
      toggleWishlist,
      isInWishlist,
      removeFromWishlist,
      clearWishlist,
      wishlistCount: wishlistIds.length,
    }),
    [wishlistIds, toggleWishlist, isInWishlist, removeFromWishlist, clearWishlist]
  );

  return <WishlistContext.Provider value={contextValue}>{children}</WishlistContext.Provider>;
};

export const useWishlist = () => {
  const context = useContext(WishlistContext);
  if (!context) {
    throw new Error('useWishlist must be used within a WishlistProvider');
  }
  return context;
};
