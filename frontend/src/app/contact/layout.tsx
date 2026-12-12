import type { Metadata } from 'next';
import {
  buildPageMetadata,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Contact Customer Care & Client Support — Zimor World',
  description:
    'Contact Zimor World customer care via email at care@zimorworld.com or WhatsApp for handbag sizing, laptop fit guidance up to 16 inches, orders, shipping, and returns in India.',
  path: '/contact',
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Contact Us', path: '/contact' },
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
