import type { Metadata } from 'next';
import {
  buildPageMetadata,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Shipping, Returns, Refunds & Warranty Policy — Zimor World',
  description:
    'Review Zimor World policies for India shipping, 24-hour defect return and exchange reporting, cancellations, refunds, 6-month hardware warranty, and faux leather bag care.',
  path: '/policy',
});

export default function PolicyLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Policies & Guidelines', path: '/policy' },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      {children}
    </>
  );
}
