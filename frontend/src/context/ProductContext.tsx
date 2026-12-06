'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Product, Category } from '@/types';
import { apiFetch } from '@/lib/api';
import { toPublicMediaUrl, DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';

interface ProductContextType {
  products: Product[]; // Published live products from MongoDB Atlas
  allProducts: Product[]; // All products including unpublished
  categories: Category[]; // Dynamic categories from MongoDB Atlas
  isLoading: boolean;
  error: string | null;
  getProductBySlug: (slug: string) => Product | undefined;
  getProductById: (id: string) => Product | undefined;
  refreshProducts: () => Promise<void>;
  hydrateCatalog: (products: Product[], categories?: Category[]) => void;
}

const ProductContext = createContext<ProductContextType | undefined>(undefined);

function normalizeClientProduct(p: any): Product {
  return {
    ...p,
    id: p.id || p._id?.toString() || p.slug,
    categoryLabel:
      p.categoryLabel ||
      (p.category === 'tote-bags'
        ? 'Tote Bags'
        : p.category === 'laptop-bags'
          ? 'Laptop Bags'
          : p.category === 'handbags'
            ? 'Handbags'
            : p.category === 'crossbody'
              ? 'Crossbody Bags'
              : 'Shoulder Bags'),
    images: Array.isArray(p.images)
      ? p.images.map((img: any) => ({
          ...img,
          url: toPublicMediaUrl(img?.url, { fallback: img?.url || DEFAULT_PRODUCT_MEDIA_URL }),
        }))
      : [],
    suitableProfessions: p.suitableProfessions || [],
    isPublished: p.isPublished !== false,
    isFeatured: Boolean(p.isFeatured),
  };
}

export const ProductProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [allProducts, setAllProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const hasHydratedRef = useRef(false);
  const inFlightRef = useRef<Promise<void> | null>(null);

  const hydrateCatalog = useCallback((initialProducts: Product[], initialCategories?: Category[]) => {
    if (!Array.isArray(initialProducts) || initialProducts.length === 0) return;
    hasHydratedRef.current = true;
    const normalized = initialProducts.map(normalizeClientProduct);
    setAllProducts((prev) => {
      if (
        prev.length === normalized.length &&
        prev.every(
          (item, idx) =>
            item.id === normalized[idx].id &&
            (item as any).updatedAt === (normalized[idx] as any).updatedAt &&
            item.isFeatured === normalized[idx].isFeatured &&
            item.isPublished === normalized[idx].isPublished
        )
      ) {
        return prev;
      }
      return normalized;
    });
    if (Array.isArray(initialCategories) && initialCategories.length > 0) {
      setCategories((prev) => (prev.length === initialCategories.length ? prev : initialCategories));
    }
    setIsLoading(false);
    setError(null);
  }, []);

  const fetchCatalog = useCallback(async () => {
    if (inFlightRef.current) return inFlightRef.current;

    const promise = (async () => {
      try {
        const [prodRes, catRes] = await Promise.allSettled([
          apiFetch('/api/products'),
          apiFetch('/api/categories'),
        ]);

        if (prodRes.status === 'fulfilled' && prodRes.value.ok) {
          const data = await prodRes.value.json();
          if (Array.isArray(data.products)) {
            setAllProducts(data.products.map(normalizeClientProduct));
            setError(null);
            hasHydratedRef.current = true;
          }
        } else if (!hasHydratedRef.current) {
          throw new Error('Failed to load product catalog');
        }

        if (catRes.status === 'fulfilled' && catRes.value.ok) {
          const catData = await catRes.value.json();
          if (Array.isArray(catData.categories)) {
            setCategories(catData.categories);
          }
        }
      } catch (err: any) {
        console.error('[ProductContext] Live catalog fetch error:', err);
        if (!hasHydratedRef.current) {
          setError(err.message || 'Unable to connect to database');
          setAllProducts([]);
        }
      } finally {
        setIsLoading(false);
        inFlightRef.current = null;
      }
    })();

    inFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    // Allow SSR-hydrated routes (/, /shop, /product/[slug]) to populate context on mount
    // before falling back to a network fetch.
    const timer = setTimeout(() => {
      if (!hasHydratedRef.current) {
        fetchCatalog();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchCatalog]);

  // Storefront products: strictly visible and published (isPublished !== false)
  const products = useMemo(() => {
    return allProducts.filter((p) => p.isPublished !== false);
  }, [allProducts]);

  const getProductBySlug = useCallback(
    (slug: string): Product | undefined => {
      return (
        products.find((p) => p.slug === slug) ||
        allProducts.find((p) => p.slug === slug)
      );
    },
    [products, allProducts]
  );

  const getProductById = useCallback(
    (id: string): Product | undefined => {
      return (
        products.find((p) => p.id === id || p.slug === id) ||
        allProducts.find((p) => p.id === id || p.slug === id)
      );
    },
    [products, allProducts]
  );

  const value = useMemo(
    () => ({
      products,
      allProducts,
      categories,
      isLoading,
      error,
      getProductBySlug,
      getProductById,
      refreshProducts: fetchCatalog,
      hydrateCatalog,
    }),
    [products, allProducts, categories, isLoading, error, getProductBySlug, getProductById, fetchCatalog, hydrateCatalog]
  );

  return <ProductContext.Provider value={value}>{children}</ProductContext.Provider>;
};

export const useProducts = () => {
  const context = useContext(ProductContext);
  if (!context) {
    throw new Error('useProducts must be used within a ProductProvider');
  }
  return context;
};
