'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { X, Trash2, Plus, Minus, ShoppingBag, ArrowRight, Check, Loader2 } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { DEFAULT_PRODUCT_MEDIA_URL } from '@/lib/cloudinaryUrl';
import { useCheckoutNavigation } from '@/lib/useCheckoutNavigation';

export const CartDrawer: React.FC = () => {
  const {
    items,
    isCartDrawerOpen,
    closeCartDrawer,
    removeItem,
    updateQuantity,
    subtotal,
    discount,
    total,
    appliedPromo,
    promoError,
    applyPromoCode,
    removePromoCode,
  } = useCart();

  const [promoInput, setPromoInput] = useState('');
  const [isApplyingPromo, setIsApplyingPromo] = useState(false);
  const { isProceeding, navigationError, goToCheckout } = useCheckoutNavigation({
    hasItems: items.length > 0,
    shouldPrefetch: isCartDrawerOpen && items.length > 0,
    onArrivedAtCheckout: closeCartDrawer,
  });

  if (!isCartDrawerOpen) return null;

  const handleApplyPromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim() || isApplyingPromo) return;
    setIsApplyingPromo(true);
    try {
      const ok = await applyPromoCode(promoInput);
      if (ok) {
        setPromoInput('');
      }
    } finally {
      setIsApplyingPromo(false);
    }
  };

  return (
    <div data-lenis-prevent className="fixed inset-0 z-[60] overflow-hidden">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
        onClick={closeCartDrawer}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-canvas-card shadow-drawer flex flex-col justify-between animate-in slide-in-from-right duration-300">
          {/* Header */}
          <div className="p-4 sm:p-5 border-b border-line flex items-center justify-between bg-canvas">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-ink" />
              <h2 className="text-sm font-semibold uppercase tracking-luxury text-ink">
                Your Shopping Bag ({items.reduce((acc, i) => acc + i.quantity, 0)})
              </h2>
            </div>
            <button
              type="button"
              onClick={closeCartDrawer}
              className="p-1 text-ink-muted hover:text-ink transition-colors"
              aria-label="Close cart drawer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Shipping Benefit Banner */}
          <div className="bg-[#f8f8f8] border-b border-[#b4b4b4]/30 px-4 py-2.5 text-center text-xs text-black font-medium flex items-center justify-center gap-2">
            <span className="w-2 h-2 rounded-full bg-black animate-pulse" />
            <span>
              {subtotal >= 2000 ? (
                <>You&apos;ve unlocked <strong>Free Standard Shipping</strong> on this order!</>
              ) : (
                <><strong>Free Standard Shipping</strong> on orders ₹2,000 and above</>
              )}
            </span>
          </div>

          {/* Cart Items List */}
          <div data-lenis-prevent className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
            {items.length === 0 ? (
              <div className="text-center py-16 space-y-4">
                <div className="w-16 h-16 mx-auto rounded-full bg-canvas-alt flex items-center justify-center text-ink-muted">
                  <ShoppingBag className="w-8 h-8 stroke-1" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-ink">Your bag is empty</h3>
                  <p className="text-xs text-ink-muted">
                    Explore our structured handbags and find your daily work essential.
                  </p>
                </div>
                <Link
                  href="/shop"
                  onClick={closeCartDrawer}
                  className="inline-block bg-ink hover:bg-ink-secondary text-white font-primary text-sm font-medium tracking-normal py-3 px-6 rounded transition-colors"
                >
                  Explore Workbags
                </Link>
              </div>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="p-3 bg-canvas rounded border border-line flex flex-col gap-2 relative group"
                >
                  <div className="flex gap-3">
                    <div className="relative w-20 h-20 bg-canvas-alt shrink-0 border border-line rounded overflow-hidden">
                      <Image
                        src={item.product.images[0]?.url || DEFAULT_PRODUCT_MEDIA_URL}
                        alt={item.product.name}
                        fill
                        sizes="80px"
                        className="object-cover"
                      />
                    </div>

                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            href={`/product/${item.product.slug}`}
                            onClick={closeCartDrawer}
                            className="text-xs font-semibold text-ink hover:text-[#b4b4b4] transition-colors line-clamp-1"
                          >
                            {item.product.name}
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeItem(item.id)}
                            className="text-ink-muted hover:text-red-600 transition-colors p-1"
                            aria-label={`Remove ${item.product.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Size: {item.selectedSize}
                        </p>
                      </div>

                      <div className="flex items-center justify-between mt-2">
                        {/* Quantity Stepper */}
                        <div className="flex items-center border border-line bg-canvas-card rounded">
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            className="p-1 text-ink-secondary hover:text-ink"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center text-xs font-medium text-ink">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            className="p-1 text-ink-secondary hover:text-ink"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Price */}
                        <div className="text-right">
                          <span className="text-xs font-bold text-ink">
                            ₹{(item.product.price * item.quantity).toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer Subtotal & Checkout */}
          {items.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-line bg-canvas space-y-3">
              {/* Promo Code Input */}
              <div className="space-y-1">
                {appliedPromo ? (
                  <div className="flex items-center justify-between p-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
                    <span className="flex items-center gap-1.5 font-medium">
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Promo code <strong>{appliedPromo}</strong> applied
                    </span>
                    <button
                      type="button"
                      onClick={removePromoCode}
                      className="text-[11px] text-red-600 hover:underline font-semibold"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyPromo} className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Coupon code (try WELCOME10)"
                      value={promoInput}
                      disabled={isApplyingPromo}
                      onChange={(e) => setPromoInput(e.target.value)}
                      className="flex-1 bg-canvas-card border border-line px-3 py-2 text-xs rounded focus:outline-none focus:border-ink uppercase placeholder:normal-case disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={isApplyingPromo || !promoInput.trim()}
                      className="bg-canvas-card border border-ink text-ink hover:bg-ink hover:text-white px-3 py-2 text-xs font-semibold rounded uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {isApplyingPromo ? '...' : 'Apply'}
                    </button>
                  </form>
                )}
                {promoError && <p className="text-[11px] text-red-600">{promoError}</p>}
              </div>

              {/* Breakdown */}
              <div className="space-y-1.5 text-xs text-ink-secondary border-t border-line pt-2">
                <div className="flex justify-between">
                  <span>Bag Subtotal</span>
                  <span>₹{subtotal.toLocaleString('en-IN')}</span>
                </div>
                {discount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Discount ({appliedPromo})</span>
                    <span>-₹{discount.toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Express Shipping</span>
                  <span className="text-emerald-700 font-semibold">FREE</span>
                </div>
                <div className="flex justify-between text-sm font-bold text-ink border-t border-line pt-2">
                  <span>Total Amount</span>
                  <span>₹{total.toLocaleString('en-IN')}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                {navigationError && (
                  <p className="text-[11px] text-red-600 text-center">{navigationError}</p>
                )}
                <button
                  type="button"
                  onClick={goToCheckout}
                  disabled={isProceeding || items.length === 0}
                  aria-busy={isProceeding}
                  data-testid="drawer-proceed-to-checkout"
                  className="w-full bg-ink hover:bg-ink-secondary text-white py-3.5 px-4 rounded font-primary font-medium text-sm tracking-normal flex items-center justify-center gap-2 transition-colors shadow-sm disabled:opacity-75 cursor-pointer"
                >
                  {isProceeding ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Opening Checkout...</span>
                    </>
                  ) : (
                    <>
                      <span>Proceed to Checkout</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <Link
                  href="/cart"
                  onClick={closeCartDrawer}
                  className="block text-center text-xs text-ink-muted hover:text-ink py-1.5 transition-colors"
                >
                  View Full Cart Details
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

