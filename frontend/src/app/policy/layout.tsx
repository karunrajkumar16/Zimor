import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Shipping, Returns, Refunds & Warranty Policy — Zimor World',
  description:
    'Review Zimor World policies for complimentary shipping across India, 7-day returns, cancellations, refunds, 6-month hardware warranty, and faux leather bag care.',
  path: '/policy',
});

export default function PolicyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
