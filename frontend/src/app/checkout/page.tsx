'use client';

import React, { useState, useEffect, useCallback, useRef, memo } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  ShieldCheck,
  CreditCard,
  QrCode,
  Building2,
  Banknote,
  ArrowRight,
  Loader2,
  Check,
  MapPin,
} from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { apiFetch } from '@/lib/api';
import { useAuth, type UserAddress } from '@/context/AuthContext';
import { DEFAULT_PRODUCT_MEDIA_URL, toPublicAbsoluteMediaUrl } from '@/lib/cloudinaryUrl';
import {
  getMetaBrowserIdentifiers,
  trackMetaAddPaymentInfo,
  trackMetaInitiateCheckout,
  trackMetaPurchaseFromVerifiedOrder,
} from '@/lib/metaPixel';
import { getMetaTrackingConsent, useMetaTrackingConsent } from '@/lib/metaConsent';
import type { CartItem } from '@/types';

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi NCR',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu & Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

type CheckoutPhase =
  | 'idle'
  | 'creating_order'
  | 'awaiting_gateway'
  | 'verifying_payment'
  | 'redirecting';

interface ShippingFormState {
  fullName: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
}

// Module-level singleton promise so Razorpay checkout.js never loads twice
let razorpayScriptPromise: Promise<boolean> | null = null;

function ensurePreconnect(href: string) {
  if (typeof document === 'undefined') return;
  if (document.querySelector(`link[rel="preconnect"][href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'preconnect';
  link.href = href;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof (window as any).Razorpay !== 'undefined') return Promise.resolve(true);
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!ok) {
        razorpayScriptPromise = null;
      }
      resolve(ok);
    };

    const timer = setTimeout(() => {
      finish(typeof (window as any).Razorpay !== 'undefined');
    }, 12_000);

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      if (existing.dataset.rzpFailed === '1') {
        existing.remove();
      } else {
        existing.addEventListener(
          'load',
          () => finish(typeof (window as any).Razorpay !== 'undefined'),
          { once: true }
        );
        existing.addEventListener(
          'error',
          () => {
            existing.dataset.rzpFailed = '1';
            finish(false);
          },
          { once: true }
        );
        return;
      }
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => {
      script.dataset.rzpFailed = '0';
      finish(typeof (window as any).Razorpay !== 'undefined');
    };
    script.onerror = () => {
      script.dataset.rzpFailed = '1';
      finish(false);
    };
    document.body.appendChild(script);
  });

  return razorpayScriptPromise;
}

function normalizeIndianPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits;
}

function validateShippingForm(form: ShippingFormState): Partial<Record<keyof ShippingFormState, string>> {
  const errors: Partial<Record<keyof ShippingFormState, string>> = {};
  if (!form.fullName.trim() || form.fullName.trim().length < 2) {
    errors.fullName = 'Please enter your full name.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
    errors.email = 'Please enter a valid email address.';
  }
  const phoneDigits = normalizeIndianPhone(form.phone);
  if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
    errors.phone = 'Please enter a valid 10-digit Indian mobile number.';
  }
  if (!form.addressLine1.trim() || form.addressLine1.trim().length < 5) {
    errors.addressLine1 = 'Please enter house/flat number, building, and street.';
  }
  if (!form.city.trim() || form.city.trim().length < 2) {
    errors.city = 'Please enter your city.';
  }
  if (!form.state.trim()) {
    errors.state = 'Please select your state.';
  }
  if (!/^[1-9]\d{5}$/.test(form.pincode.trim())) {
    errors.pincode = 'Please enter a valid 6-digit Indian pincode.';
  }
  return errors;
}

const CheckoutOrderSummary = memo(function CheckoutOrderSummary({
  items,
  subtotal,
  discount,
  shippingCharge,
  finalTotal,
  appliedPromo,
  promoError,
  onApplyPromo,
  onRemovePromo,
  disabled,
}: {
  items: CartItem[];
  subtotal: number;
  discount: number;
  shippingCharge: number;
  finalTotal: number;
  appliedPromo: string | null;
  promoError: string | null;
  onApplyPromo: (code: string) => Promise<boolean> | boolean;
  onRemovePromo: () => void;
  disabled: boolean;
}) {
  const [promoInput, setPromoInput] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);

  const handlePromoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!promoInput.trim() || disabled || applyingPromo) return;
    setApplyingPromo(true);
    try {
      const ok = await onApplyPromo(promoInput);
      if (ok) setPromoInput('');
    } finally {
      setApplyingPromo(false);
    }
  };

  return (
    <div className="lg:col-span-5 bg-canvas-card border border-line rounded-lg p-5 sm:p-6 space-y-4 shadow-xs lg:sticky lg:top-28">
      <h3 className="text-sm font-primary font-semibold text-ink border-b border-line pb-3">
        Items in Your Order ({items.reduce((sum, item) => sum + item.quantity, 0)})
      </h3>

      <div className="divide-y divide-line max-h-64 overflow-y-auto pr-1">
        {items.map((item) => (
          <div key={item.id} className="py-2.5 flex items-center gap-3">
            <div className="relative w-12 h-12 rounded bg-canvas-alt border border-line overflow-hidden shrink-0">
              <Image
                src={item.product.images[0]?.url || DEFAULT_PRODUCT_MEDIA_URL}
                alt={item.product.name}
                fill
                sizes="48px"
                loading="lazy"
                decoding="async"
                className="object-cover"
              />
            </div>
            <div className="flex-1 min-w-0 text-xs">
              <p className="font-semibold text-ink line-clamp-1">{item.product.name}</p>
              <p className="text-ink-muted text-[11px]">
                {item.selectedSize ? `${item.selectedSize} · ` : ''}Qty: {item.quantity}
              </p>
            </div>
            <span className="text-xs font-bold text-ink shrink-0">
              ₹{(item.product.price * item.quantity).toLocaleString('en-IN')}
            </span>
          </div>
        ))}
      </div>

      {/* Inline Promo Code */}
      <div className="border-t border-line pt-3 space-y-1.5">
        {appliedPromo ? (
          <div className="flex items-center justify-between p-2 bg-emerald-50 border border-emerald-200 rounded text-xs text-emerald-800">
            <span className="flex items-center gap-1.5 font-medium">
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              Promo <strong>{appliedPromo}</strong> applied
            </span>
            <button
              type="button"
              onClick={onRemovePromo}
              disabled={disabled}
              className="text-[11px] text-red-600 hover:underline font-semibold disabled:opacity-50 cursor-pointer"
            >
              Remove
            </button>
          </div>
        ) : (
          <form onSubmit={handlePromoSubmit} className="flex gap-2">
            <input
              type="text"
              placeholder="Promo code (e.g. WELCOME10)"
              value={promoInput}
              onChange={(e) => setPromoInput(e.target.value)}
              disabled={disabled || applyingPromo}
              className="flex-1 bg-canvas border border-line px-3 py-1.5 text-xs rounded focus:outline-none focus:border-black uppercase placeholder:normal-case disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={disabled || applyingPromo || !promoInput.trim()}
              className="bg-canvas border border-ink text-ink hover:bg-ink hover:text-white px-3 py-1.5 text-xs font-semibold rounded transition-colors disabled:opacity-50 cursor-pointer"
            >
              {applyingPromo ? '...' : 'Apply'}
            </button>
          </form>
        )}
        {promoError && <p className="text-[11px] text-red-600">{promoError}</p>}
      </div>

      {/* Calculations */}
      <div className="border-t border-line pt-3 space-y-1.5 text-xs text-ink-secondary">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>₹{subtotal.toLocaleString('en-IN')}</span>
        </div>
        {discount > 0 && (
          <div className="flex justify-between text-emerald-700 font-medium">
            <span>Promo Discount ({appliedPromo})</span>
            <span>-₹{discount.toLocaleString('en-IN')}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span>Shipping</span>
          <span>
            {shippingCharge === 0 ? (
              <strong className="text-emerald-700">FREE</strong>
            ) : (
              `₹${shippingCharge}`
            )}
          </span>
        </div>
        <div className="flex justify-between text-base font-bold text-ink border-t border-line pt-2">
          <span>Total Due</span>
          <span>₹{finalTotal.toLocaleString('en-IN')}</span>
        </div>
      </div>

      <div className="p-3 bg-canvas rounded border border-line text-[11px] text-ink-muted space-y-1">
        <p className="flex items-center gap-1.5 text-black font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-black" />
          24-Hour Defect &amp; Exchange Support
        </p>
        <p>Report damaged, defective, or incorrect items within 24 hours of delivery.</p>
      </div>
    </div>
  );
});

export default function CheckoutPage() {
  const router = useRouter();
  const {
    items,
    subtotal,
    discount,
    total,
    clearCart,
    appliedPromo,
    promoError,
    applyPromoCode,
    removePromoCode,
    isCartLoaded,
  } = useCart();
  const { user, isAuthenticated, isLoading: authLoading, loginWithGoogle, refreshSession } = useAuth();
  const hasTrackingConsent = useMetaTrackingConsent();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [shippingMethod, setShippingMethod] = useState<'standard' | 'priority'>('standard');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'cod'>('upi');
  const [checkoutPhase, setCheckoutPhase] = useState<CheckoutPhase>('idle');
  const [orderError, setOrderError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof ShippingFormState, string>>>({});
  const [selectedAddressId, setSelectedAddressId] = useState<string | null>(null);

  const submittingRef = useRef(false);
  const formCardRef = useRef<HTMLDivElement | null>(null);

  const defaultAddr = user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0];
  const resolveIndianState = (raw?: string): string => {
    const clean = (raw || '').trim();
    if (!clean) return 'Maharashtra';
    const exact = INDIAN_STATES.find((s) => s.toLowerCase() === clean.toLowerCase());
    if (exact) return exact;
    const partial = INDIAN_STATES.find(
      (s) => s.toLowerCase().includes(clean.toLowerCase()) || clean.toLowerCase().includes(s.toLowerCase())
    );
    return partial || 'Maharashtra';
  };
  const [formData, setFormData] = useState<ShippingFormState>({
    fullName: user?.name || defaultAddr?.fullName || '',
    email: user?.email || '',
    phone: user?.phone || defaultAddr?.phone || '',
    addressLine1: defaultAddr?.addressLine1 || '',
    addressLine2: defaultAddr?.addressLine2 || '',
    city: defaultAddr?.city || '',
    state: defaultAddr?.state ? resolveIndianState(defaultAddr.state) : '',
    pincode: defaultAddr?.pincode || '',
  });

  // Preconnect & warm up Razorpay checkout.js while customer fills shipping details
  useEffect(() => {
    if (!isCartLoaded || items.length === 0) return;
    ensurePreconnect('https://checkout.razorpay.com');
    ensurePreconnect('https://api.razorpay.com');
    const timer = setTimeout(() => {
      loadRazorpayScript().catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [isCartLoaded, items.length]);

  // Recover interactive state cleanly if restored from browser bfcache
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageShow = () => {
      submittingRef.current = false;
      setCheckoutPhase((prev) => (prev === 'redirecting' ? 'idle' : prev));
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
      submittingRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      const def = user.addresses?.find((a) => a.isDefault) || user.addresses?.[0];
      if (def?.id) {
        setSelectedAddressId((curr) => curr || def.id);
      }
      setFormData((prev) => ({
        fullName: prev.fullName || user.name || def?.fullName || '',
        email: prev.email || user.email || '',
        phone: prev.phone || user.phone || def?.phone || '',
        addressLine1: prev.addressLine1 || def?.addressLine1 || '',
        addressLine2: prev.addressLine2 || def?.addressLine2 || '',
        city: prev.city || def?.city || '',
        state: prev.state || resolveIndianState(def?.state),
        pincode: prev.pincode || def?.pincode || '',
      }));
    } else if (!authLoading) {
      setFormData((prev) => (prev.state ? prev : { ...prev, state: 'Maharashtra' }));
    }
  }, [user, authLoading]);

  const shippingCharge =
    shippingMethod === 'priority' ? 199 : subtotal >= 2000 ? 0 : items.length > 0 ? 250 : 0;
  const finalTotal = total + shippingCharge;
  const isBusy = checkoutPhase !== 'idle';

  // Track Meta `InitiateCheckout` once per checkout cart signature when consent is granted
  useEffect(() => {
    if (!isCartLoaded || items.length === 0 || !hasTrackingConsent) return;
    trackMetaInitiateCheckout(
      items,
      finalTotal,
      user
        ? {
            email: user.email,
            phone: user.phone,
            fullName: user.name,
            externalId: user.id,
          }
        : undefined
    );
  }, [isCartLoaded, items, finalTotal, user, hasTrackingConsent]);

  const scrollStepIntoView = useCallback(() => {
    if (typeof window !== 'undefined' && formCardRef.current && window.innerWidth < 1024) {
      formCardRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
      const { name, value } = e.target;
      setFormData((prev) => ({ ...prev, [name]: value }));
      setFieldErrors((prev) => {
        if (!prev[name as keyof ShippingFormState]) return prev;
        const next = { ...prev };
        delete next[name as keyof ShippingFormState];
        return next;
      });
    },
    []
  );

  const handleSelectSavedAddress = useCallback(
    (addr: UserAddress) => {
      setSelectedAddressId(addr.id);
      setFieldErrors({});
      setFormData((prev) => ({
        fullName: addr.fullName || prev.fullName || user?.name || '',
        email: prev.email || user?.email || '',
        phone: addr.phone || prev.phone || user?.phone || '',
        addressLine1: addr.addressLine1 || '',
        addressLine2: addr.addressLine2 || '',
        city: addr.city || '',
        state: resolveIndianState(addr.state),
        pincode: addr.pincode || '',
      }));
    },
    [user]
  );

  const goToStep = useCallback(
    (targetStep: 1 | 2 | 3) => {
      if (isBusy) return;
      if (targetStep === 1) {
        setStep(1);
        scrollStepIntoView();
        return;
      }

      const errors = validateShippingForm(formData);
      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        setStep(1);
        setOrderError('Please complete all required delivery details before continuing.');
        scrollStepIntoView();
        return;
      }

      setFieldErrors({});
      setOrderError(null);
      setStep(targetStep);
      scrollStepIntoView();
    },
    [formData, isBusy, scrollStepIntoView]
  );

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || isBusy) return;

    const validationErrors = validateShippingForm(formData);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setStep(1);
      setOrderError('Please check your highlighted shipping fields before placing your order.');
      scrollStepIntoView();
      return;
    }

    submittingRef.current = true;
    setCheckoutPhase('creating_order');
    setOrderError(null);

    const normalizedPhone = normalizeIndianPhone(formData.phone);
    const serializedItems = items.map((i) => ({
      productId: i.productId,
      productName: i.product.name,
      slug: i.product.slug,
      image: i.product.images[0]?.url || DEFAULT_PRODUCT_MEDIA_URL,
      selectedSize: i.selectedSize,
      quantity: i.quantity,
    }));

    const serializedAddress = {
      fullName: formData.fullName.trim(),
      line1: formData.addressLine1.trim(),
      line2: formData.addressLine2.trim(),
      city: formData.city.trim(),
      state: formData.state.trim(),
      pincode: formData.pincode.trim(),
      phone: normalizedPhone,
    };

    const paymentLabel =
      paymentMethod === 'upi'
        ? 'UPI (Razorpay Test Mode)'
        : paymentMethod === 'card'
          ? 'Credit / Debit Card (Razorpay Test Mode)'
          : paymentMethod === 'netbanking'
            ? 'Net Banking (Razorpay Test Mode)'
            : 'Cash on Delivery';

    // Track Meta `AddPaymentInfo` when valid payment information is submitted
    trackMetaAddPaymentInfo(items, finalTotal, paymentMethod, {
      email: formData.email.trim(),
      phone: normalizedPhone,
      fullName: formData.fullName.trim(),
      city: formData.city.trim(),
      state: formData.state.trim(),
      pincode: formData.pincode.trim(),
      externalId: user?.id,
    });

    try {
      // 1. CASH ON DELIVERY FLOW
      if (paymentMethod === 'cod') {
        const orderRes = await apiFetch('/api/orders', {
          method: 'POST',
          timeoutMs: 22_000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: serializedItems,
            customer: {
              name: formData.fullName.trim(),
              email: formData.email.trim(),
              phone: normalizedPhone,
              id: user?.id,
            },
            shippingAddress: serializedAddress,
            shipping: shippingCharge,
            shippingMethod,
            promoCode: appliedPromo,
            paymentMethod: paymentLabel,
            paymentStatus: 'Pending',
          }),
        });

        const orderData = await orderRes.json().catch(() => ({}));
        const createdOrder = orderData.order || (orderData.success ? orderData.order : null);
        if (!orderRes.ok || !createdOrder) {
          throw new Error(orderData.error || 'Failed to place Cash on Delivery order.');
        }

        setCheckoutPhase('redirecting');
        clearCart();
        if (isAuthenticated) {
          refreshSession().catch(() => {});
        }
        router.push(`/checkout/success?orderId=${encodeURIComponent(createdOrder.orderNumber)}`);
        return;
      }

      // 2. RAZORPAY ONLINE CHECKOUT FLOW
      // Run backend payment order creation and Razorpay SDK readiness concurrently
      const [payRes, isLoaded] = await Promise.all([
        apiFetch('/api/checkout/create-payment', {
          method: 'POST',
          timeoutMs: 22_000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: serializedItems,
            shippingMethod,
            promoCode: appliedPromo,
            customer: {
              name: formData.fullName.trim(),
              email: formData.email.trim(),
              phone: normalizedPhone,
            },
            shippingAddress: serializedAddress,
          }),
        }),
        loadRazorpayScript(),
      ]);

      const payData = await payRes.json().catch(() => ({}));
      if (!payRes.ok || !payData.success || !payData.razorpayOrderId) {
        throw new Error(payData.error || 'Failed to initialize Razorpay checkout session.');
      }

      if (!isLoaded || typeof (window as any).Razorpay === 'undefined') {
        throw new Error(
          'Unable to load Razorpay secure checkout. Please check your network connection and retry.'
        );
      }

      setCheckoutPhase('awaiting_gateway');

      const rzpOptions = {
        key: payData.keyId,
        amount: payData.amount,
        currency: payData.currency || 'INR',
        name: 'ZIMOR World',
        description: 'Luxury Leather Atelier',
        image: toPublicAbsoluteMediaUrl(DEFAULT_PRODUCT_MEDIA_URL),
        order_id: payData.razorpayOrderId,
        prefill: {
          name: formData.fullName.trim(),
          email: formData.email.trim(),
          contact: normalizedPhone,
        },
        theme: {
          color: '#B44220',
        },
        modal: {
          ondismiss: () => {
            submittingRef.current = false;
            setCheckoutPhase('idle');
            setOrderError(
              'Payment checkout window was closed before completion. You can retry whenever ready.'
            );
          },
        },
        handler: async (response: any) => {
          setCheckoutPhase('verifying_payment');
          try {
            const { fbp, fbc } = getMetaBrowserIdentifiers();
            const verifyRes = await apiFetch('/api/checkout/verify-payment', {
              method: 'POST',
              timeoutMs: 25_000,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                items: serializedItems,
                customer: {
                  name: formData.fullName.trim(),
                  email: formData.email.trim(),
                  phone: normalizedPhone,
                  id: user?.id,
                },
                shippingAddress: serializedAddress,
                shippingMethod,
                promoCode: appliedPromo,
                trackingConsent: getMetaTrackingConsent(),
                metaFbp: fbp,
                metaFbc: fbc,
              }),
            });

            const verifyData = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok || !verifyData.success || !verifyData.order) {
              throw new Error(verifyData.error || 'Server-side payment verification failed.');
            }

            if (
              verifyData.verified &&
              !verifyData.duplicate &&
              verifyData.order.paymentStatus === 'Paid'
            ) {
              trackMetaPurchaseFromVerifiedOrder(
                verifyData.order,
                verifyData.metaPurchaseEventId
              );
            }

            setCheckoutPhase('redirecting');
            clearCart();
            if (isAuthenticated) {
              refreshSession().catch(() => {});
            }
            router.push(
              `/checkout/success?orderId=${encodeURIComponent(verifyData.order.orderNumber)}`
            );
          } catch (verifyErr: any) {
            console.error('Payment verification failed:', verifyErr);
            setOrderError(
              verifyErr.message ||
                `Payment verification could not be finalized. Reference ID: ${response.razorpay_payment_id}`
            );
            submittingRef.current = false;
            setCheckoutPhase('idle');
          }
        },
      };

      const rzp = new (window as any).Razorpay(rzpOptions);
      rzp.on('payment.failed', (failResponse: any) => {
        console.error('Razorpay payment failed:', failResponse.error);
        setOrderError(
          `Payment failed: ${failResponse.error?.description || 'Transaction was declined by the payment gateway.'}`
        );
        submittingRef.current = false;
        setCheckoutPhase('idle');
      });
      rzp.open();
    } catch (err: any) {
      console.error('Order placement failed:', err);
      setOrderError(err.message || 'Something went wrong while placing your order. Please try again.');
      submittingRef.current = false;
      setCheckoutPhase('idle');
    }
  };

  if (!isCartLoaded) {
    return (
      <div className="bg-canvas min-h-screen py-10 sm:py-14 border-b border-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 animate-pulse space-y-8">
          <div className="max-w-3xl mx-auto h-8 bg-canvas-card border border-line rounded" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
            <div className="lg:col-span-7 h-96 bg-canvas-card border border-line rounded-lg" />
            <div className="lg:col-span-5 h-80 bg-canvas-card border border-line rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0 && checkoutPhase !== 'redirecting') {
    return (
      <div className="bg-canvas min-h-screen py-20 text-center">
        <div className="max-w-md mx-auto p-8 bg-canvas-card border border-line rounded space-y-4">
          <h2 className="text-lg font-bold text-ink">No items in your checkout bag</h2>
          <p className="text-xs text-ink-muted">Please add a handbag before proceeding to checkout.</p>
          <Link
            href="/shop"
            className="inline-block bg-ink hover:bg-ink-secondary text-white text-xs font-semibold uppercase tracking-wider py-3 px-6 rounded transition-colors"
          >
            Explore Bags
          </Link>
        </div>
      </div>
    );
  }

  if (checkoutPhase === 'redirecting') {
    return (
      <div className="bg-canvas min-h-screen py-20 flex items-center justify-center">
        <div className="max-w-md mx-auto p-8 bg-canvas-card border border-line rounded text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-ink" />
          <h2 className="text-base font-semibold text-ink">Order Confirmed</h2>
          <p className="text-xs text-ink-muted">Taking you to your order confirmation...</p>
        </div>
      </div>
    );
  }

  const phaseButtonLabel =
    checkoutPhase === 'creating_order'
      ? paymentMethod === 'cod'
        ? 'Confirming COD Order...'
        : 'Preparing Secure Payment...'
      : checkoutPhase === 'awaiting_gateway'
        ? 'Complete Payment in Razorpay...'
        : checkoutPhase === 'verifying_payment'
          ? 'Verifying Payment & Confirming...'
          : 'Redirecting to Confirmation...';

  return (
    <div className="bg-canvas min-h-screen py-10 sm:py-14 border-b border-line">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Step Indicator */}
        <div className="max-w-3xl mx-auto mb-8 sm:mb-10">
          <div className="flex items-center justify-between text-xs font-semibold">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => goToStep(1)}
              className={`flex items-center gap-2 cursor-pointer disabled:opacity-60 ${step >= 1 ? 'text-black' : 'text-ink-muted'}`}
            >
              <span
                className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs ${
                  step >= 1 ? 'bg-black text-white' : 'bg-canvas-alt text-ink-muted'
                }`}
              >
                {step > 1 ? '✓' : '1'}
              </span>
              <span className="sm:hidden">Address</span>
              <span className="hidden sm:inline">Shipping Address</span>
            </button>

            <span className="w-5 sm:w-12 h-px bg-line shrink-0" />

            <button
              type="button"
              disabled={isBusy}
              onClick={() => goToStep(2)}
              className={`flex items-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-60 ${step >= 2 ? 'text-black' : 'text-ink-muted'}`}
            >
              <span
                className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs ${
                  step >= 2 ? 'bg-black text-white' : 'bg-canvas-alt text-ink-muted'
                }`}
              >
                {step > 2 ? '✓' : '2'}
              </span>
              <span className="sm:hidden">Delivery</span>
              <span className="hidden sm:inline">Delivery Method</span>
            </button>

            <span className="w-5 sm:w-12 h-px bg-line shrink-0" />

            <button
              type="button"
              disabled={isBusy}
              onClick={() => goToStep(3)}
              className={`flex items-center gap-1.5 sm:gap-2 cursor-pointer disabled:opacity-60 ${step === 3 ? 'text-black' : 'text-ink-muted'}`}
            >
              <span
                className={`w-6 h-6 shrink-0 rounded-full flex items-center justify-center text-xs ${
                  step === 3 ? 'bg-black text-white' : 'bg-canvas-alt text-ink-muted'
                }`}
              >
                3
              </span>
              <span className="sm:hidden">Payment</span>
              <span className="hidden sm:inline">Payment & Review</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Main Form Step Area */}
          <div
            ref={formCardRef}
            className="lg:col-span-7 bg-canvas-card border border-line rounded-lg p-6 sm:p-8 shadow-xs space-y-6 scroll-mt-24"
          >
            {step === 1 && (
              <div className="space-y-4">
                <div className="border-b border-line pb-3">
                  <h2 className="text-base font-primary font-semibold text-ink">
                    1. Contact &amp; Delivery Address
                  </h2>
                  <p className="text-xs text-ink-muted">
                    We deliver across 19,000+ pin codes in India via BlueDart and Delhivery.
                  </p>
                </div>

                {!isAuthenticated ? (
                  <div className="p-3 bg-neutral-50 border border-line rounded flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-ink">Have a ZIMOR account?</p>
                      <p className="text-[11px] text-ink-muted">
                        Sign in with Google to auto-fill delivery details and track this order.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => loginWithGoogle('/checkout')}
                      className="inline-flex items-center gap-2 bg-white hover:bg-neutral-100 text-ink border border-line px-3 py-1.5 rounded font-medium shadow-2xs shrink-0 cursor-pointer text-xs"
                    >
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
                      </svg>
                      <span>Sign in with Google</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="p-2.5 bg-neutral-50 border border-line rounded flex items-center justify-between text-xs">
                      <span className="text-ink-secondary">
                        Signed in as <strong className="text-ink">{user?.name}</strong> ({user?.email})
                      </span>
                      <span className="text-[10px] bg-black text-white px-2 py-0.5 rounded font-mono font-semibold">
                        User Verified
                      </span>
                    </div>

                    {user?.addresses && user.addresses.length > 1 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[11px] font-medium text-ink-muted flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          Saved addresses:
                        </span>
                        {user.addresses.map((addr) => (
                          <button
                            key={addr.id}
                            type="button"
                            onClick={() => handleSelectSavedAddress(addr)}
                            className={`px-2.5 py-1 rounded text-[11px] border transition-colors cursor-pointer ${
                              selectedAddressId === addr.id
                                ? 'bg-black text-white border-black font-medium'
                                : 'bg-canvas border-line text-ink-secondary hover:border-black'
                            }`}
                          >
                            {addr.label || addr.city} ({addr.pincode})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {orderError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">
                    {orderError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-ink mb-1">Full Name *</label>
                    <input
                      type="text"
                      name="fullName"
                      autoComplete="name"
                      required
                      value={formData.fullName}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.fullName ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.fullName && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-ink mb-1">Email Address *</label>
                    <input
                      type="email"
                      name="email"
                      autoComplete="email"
                      required
                      value={formData.email}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.email ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-ink mb-1">
                      Phone Number (10 digits) *
                    </label>
                    <input
                      type="tel"
                      name="phone"
                      inputMode="numeric"
                      autoComplete="tel"
                      required
                      value={formData.phone}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.phone ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.phone && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.phone}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-ink mb-1">
                      Address Line 1 (Flat, House no., Building) *
                    </label>
                    <input
                      type="text"
                      name="addressLine1"
                      autoComplete="address-line1"
                      required
                      value={formData.addressLine1}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.addressLine1 ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.addressLine1 && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.addressLine1}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-ink mb-1">
                      Address Line 2 (Area, Street, Landmark)
                    </label>
                    <input
                      type="text"
                      name="addressLine2"
                      autoComplete="address-line2"
                      value={formData.addressLine2}
                      onChange={handleInputChange}
                      className="w-full p-2.5 bg-canvas border border-line rounded focus:outline-none focus:border-black"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-ink mb-1">City *</label>
                    <input
                      type="text"
                      name="city"
                      autoComplete="address-level2"
                      required
                      value={formData.city}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.city ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.city && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.city}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-ink mb-1">State *</label>
                    <select
                      name="state"
                      value={formData.state || 'Maharashtra'}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.state ? 'border-red-500' : 'border-line'
                      }`}
                    >
                      {INDIAN_STATES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    {fieldErrors.state && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.state}</p>
                    )}
                  </div>

                  <div>
                    <label className="block font-semibold text-ink mb-1">Pincode *</label>
                    <input
                      type="text"
                      name="pincode"
                      inputMode="numeric"
                      maxLength={6}
                      autoComplete="postal-code"
                      required
                      value={formData.pincode}
                      onChange={handleInputChange}
                      className={`w-full p-2.5 bg-canvas border rounded focus:outline-none focus:border-black ${
                        fieldErrors.pincode ? 'border-red-500' : 'border-line'
                      }`}
                    />
                    {fieldErrors.pincode && (
                      <p className="text-[11px] text-red-600 mt-1">{fieldErrors.pincode}</p>
                    )}
                  </div>
                </div>

                <div className="pt-4 flex justify-end">
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="w-full sm:w-auto justify-center bg-ink hover:bg-ink-secondary text-white font-primary font-medium text-sm tracking-normal py-3 px-8 rounded flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>Continue to Shipping Method</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="border-b border-line pb-3">
                  <h2 className="text-base font-primary font-semibold text-ink">
                    2. Choose Delivery Method
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Delivering to {formData.city}, {formData.state} ({formData.pincode})
                  </p>
                </div>

                <div className="space-y-3">
                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      shippingMethod === 'standard'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shippingMethod"
                          checked={shippingMethod === 'standard'}
                          onChange={() => setShippingMethod('standard')}
                          className="accent-black"
                        />
                        <div>
                          <p className="text-xs font-bold text-ink">Standard Express Air Delivery</p>
                          <p className="text-[11px] text-ink-muted">
                            Estimated delivery in 5–7 business days
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-emerald-700">
                        {subtotal >= 2000 ? 'FREE' : '₹250'}
                      </span>
                    </div>
                  </label>

                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      shippingMethod === 'priority'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="shippingMethod"
                          checked={shippingMethod === 'priority'}
                          onChange={() => setShippingMethod('priority')}
                          className="accent-black"
                        />
                        <div>
                          <p className="text-xs font-bold text-ink">Priority Expedited Transit</p>
                          <p className="text-[11px] text-ink-muted">
                            Express 2–3 business days priority dispatch
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-ink">₹199</span>
                    </div>
                  </label>
                </div>

                <div className="pt-4 flex flex-col-reverse sm:flex-row justify-between items-center gap-3">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className="text-xs text-ink-secondary hover:text-ink underline cursor-pointer"
                  >
                    ← Back to Address
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="w-full sm:w-auto justify-center bg-ink hover:bg-ink-secondary text-white font-primary font-medium text-sm tracking-normal py-3 px-8 rounded flex items-center gap-2 transition-colors cursor-pointer"
                  >
                    <span>Continue to Payment</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <form onSubmit={handlePlaceOrder} className="space-y-5">
                <div className="border-b border-line pb-3">
                  <h2 className="text-base font-primary font-semibold text-ink">
                    3. Payment Selection &amp; Review
                  </h2>
                  <p className="text-xs text-ink-muted">
                    All transactions are 100% secure and encrypted with Razorpay SSL.
                  </p>
                </div>

                {/* Payment Options Radio List */}
                <div className="space-y-3">
                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      paymentMethod === 'upi'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <input
                          type="radio"
                          name="paymentMethod"
                          disabled={isBusy}
                          checked={paymentMethod === 'upi'}
                          onChange={() => setPaymentMethod('upi')}
                          className="accent-black"
                        />
                        <div className="flex items-center gap-2">
                          <QrCode className="w-4 h-4 text-black" />
                          <span className="text-xs font-bold text-ink">UPI / QR Code</span>
                        </div>
                      </div>
                      <span className="text-[10px] text-emerald-800 font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                        Fastest Checkout
                      </span>
                    </div>
                    {paymentMethod === 'upi' && (
                      <p className="text-[11px] text-ink-secondary mt-2 pl-7">
                        Pay instantly via Google Pay, PhonePe, Paytm, or any BHIM UPI app.
                      </p>
                    )}
                  </label>

                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      paymentMethod === 'card'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        disabled={isBusy}
                        checked={paymentMethod === 'card'}
                        onChange={() => setPaymentMethod('card')}
                        className="accent-black"
                      />
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-black" />
                        <span className="text-xs font-bold text-ink">Credit &amp; Debit Cards</span>
                      </div>
                    </div>
                    {paymentMethod === 'card' && (
                      <p className="text-[11px] text-ink-secondary mt-2 pl-7">
                        All major Indian and international cards accepted (Visa, Mastercard, RuPay,
                        Amex).
                      </p>
                    )}
                  </label>

                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      paymentMethod === 'netbanking'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        disabled={isBusy}
                        checked={paymentMethod === 'netbanking'}
                        onChange={() => setPaymentMethod('netbanking')}
                        className="accent-black"
                      />
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-black" />
                        <span className="text-xs font-bold text-ink">Net Banking</span>
                      </div>
                    </div>
                    {paymentMethod === 'netbanking' && (
                      <p className="text-[11px] text-ink-secondary mt-2 pl-7">
                        HDFC, ICICI, SBI, Axis, Kotak, and 50+ other Indian banks.
                      </p>
                    )}
                  </label>

                  <label
                    className={`block p-4 border rounded cursor-pointer transition-all ${
                      paymentMethod === 'cod'
                        ? 'border-black bg-neutral-50 ring-1 ring-black'
                        : 'border-line hover:border-ink/30'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="paymentMethod"
                        disabled={isBusy}
                        checked={paymentMethod === 'cod'}
                        onChange={() => setPaymentMethod('cod')}
                        className="accent-black"
                      />
                      <div className="flex items-center gap-2">
                        <Banknote className="w-4 h-4 text-black" />
                        <span className="text-xs font-bold text-ink">Cash on Delivery (COD)</span>
                      </div>
                    </div>
                    {paymentMethod === 'cod' && (
                      <p className="text-[11px] text-ink-secondary mt-2 pl-7">
                        Pay cash or scan courier QR upon arrival at your doorstep.
                      </p>
                    )}
                  </label>
                </div>

                {isBusy && (
                  <div className="p-3 bg-neutral-50 border border-line text-ink text-xs rounded flex items-center gap-2.5">
                    <Loader2 className="w-4 h-4 animate-spin text-black shrink-0" />
                    <span>{phaseButtonLabel} Please do not close or refresh this tab.</span>
                  </div>
                )}

                {orderError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">
                    {orderError}
                  </div>
                )}

                <div className="pt-4 flex flex-col-reverse sm:flex-row justify-between items-center gap-3">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => goToStep(2)}
                    className="text-xs text-ink-secondary hover:text-ink underline disabled:opacity-50 cursor-pointer"
                  >
                    ← Back to Shipping
                  </button>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full sm:w-auto justify-center bg-ink hover:bg-ink-secondary text-white font-primary font-medium text-sm tracking-normal py-4 px-8 rounded flex items-center gap-2 transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>{phaseButtonLabel}</span>
                      </>
                    ) : (
                      <>
                        <span>Place Order • ₹{finalTotal.toLocaleString('en-IN')}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Right Summary Sidebar */}
          <CheckoutOrderSummary
            items={items}
            subtotal={subtotal}
            discount={discount}
            shippingCharge={shippingCharge}
            finalTotal={finalTotal}
            appliedPromo={appliedPromo}
            promoError={promoError}
            onApplyPromo={applyPromoCode}
            onRemovePromo={removePromoCode}
            disabled={isBusy}
          />
        </div>
      </div>
    </div>
  );
}
