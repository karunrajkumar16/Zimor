import type { Metadata } from 'next';
import { AboutClient } from '@/components/about/AboutClient';
import { getAboutPageServer } from '@/lib/serverStorefrontData';
import {
  buildPageMetadata,
  buildBreadcrumbJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

export const revalidate = 60;

export const metadata: Metadata = buildPageMetadata({
  title: 'About Zimor World — Our Brand Story, Craftsmanship & V.S. Creation',
  description:
    'Learn about Zimor World, founded by Swati Singh and marketed by V.S. Creation. Discover how thoughtful craftsmanship shapes our structured work totes and everyday handbags in India.',
  path: '/about',
  keywords: [
    'Zimor World',
    'About Zimor World',
    'V.S. Creation',
    'Swati Singh handbags',
    'women handbag brand India',
  ],
});

export default async function AboutPage() {
  const { aboutContent, aboutMedia } = await getAboutPageServer();
  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'About Us', path: '/about' },
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd) }}
      />
      <AboutClient initialContent={aboutContent} initialMedia={aboutMedia} />
    </>
  );
}
