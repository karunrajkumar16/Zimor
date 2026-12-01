import type { Metadata } from 'next';
import TermsOfServicePage from '../terms-of-service/page';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Terms of Service — Zimor World',
  description:
    'Read the Zimor World Terms of Service governing orders, pricing, shipping, returns, and intellectual property.',
  path: '/terms',
  canonicalPath: '/terms-of-service',
  noIndex: true,
  follow: true,
});

export default TermsOfServicePage;
