'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';

export default function CheckoutErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Checkout Error Boundary]', error?.message || error);
  }, [error]);

  return (
    <div className="bg-canvas min-h-[70vh] flex flex-col items-center justify-center px-4 text-center border-b border-line">
      <div className="max-w-md w-full bg-canvas-card border border-line rounded-lg p-6 sm:p-8 space-y-4 shadow-xs">
        <h2 className="font-primary text-xl font-medium text-ink">
          Unable to load checkout right now
        </h2>
        <p className="font-secondary text-xs sm:text-sm text-ink-secondary leading-relaxed">
          Your shopping bag items have been saved safely. Please retry loading checkout or return to your bag.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto px-6 py-3 bg-black text-white hover:bg-neutral-800 rounded font-primary text-xs font-medium uppercase tracking-wider transition-colors cursor-pointer"
          >
            Retry Checkout
          </button>
          <Link
            href="/cart"
            className="w-full sm:w-auto px-6 py-3 border border-line text-ink hover:border-black rounded font-primary text-xs font-medium uppercase tracking-wider transition-colors"
          >
            Return to Bag
          </Link>
        </div>
      </div>
    </div>
  );
}
