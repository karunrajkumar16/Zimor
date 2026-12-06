import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Contact Customer Care & Support — Zimor World',
  description:
    'Contact Zimor World customer care via email at care@zimorworld.com or WhatsApp for product guidance, orders, shipping, and returns in India.',
  path: '/contact',
});

export default function ContactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
