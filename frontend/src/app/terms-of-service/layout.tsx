import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Terms of Service — Zimor World',
  description:
    'Read the Zimor World Terms of Service governing product pricing in INR, online orders, shipping across India, returns, and website usage.',
  path: '/terms-of-service',
});

export default function TermsOfServiceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
