import type { Metadata } from 'next';
import PrivacyPolicyPage from '../privacy-policy/page';
import { buildPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildPageMetadata({
  title: 'Privacy Policy — Zimor World',
  description:
    'Read the Zimor World Privacy Policy detailing how your personal, payment, and shipping data is protected.',
  path: '/privacy',
  canonicalPath: '/privacy-policy',
  noIndex: true,
  follow: true,
});

export default PrivacyPolicyPage;
