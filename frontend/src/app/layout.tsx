import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { StorefrontLayoutWrapper } from '@/components/layout/StorefrontLayoutWrapper';
import {
  SITE_URL,
  BRAND_NAME,
  DEFAULT_OG_IMAGE,
  buildOrganizationJsonLd,
  buildWebSiteJsonLd,
  serializeJsonLd,
} from '@/lib/seo';

const inter = localFont({
  src: './fonts/inter.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-inter',
});

export const viewport: Viewport = {
  themeColor: '#000000',
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Zimor World — Women's Handbags, Office Totes & Shoulder Bags in India",
    template: '%s',
  },
  description:
    "Shop structured women's handbags, 15–15.6 inch laptop tote bags, and minimalist shoulder bags in India from Zimor World. Crafted from Superior Faux Leather with complimentary express shipping.",
  keywords: [
    'Zimor World',
    'buy handbags online India',
    'handbags for women',
    'tote bags for women',
    'office bags for women',
    'laptop tote bag for women',
    'shoulder bags for women',
    'work bags for women',
    'everyday handbags India',
    'Delo Tote',
    'Rabota Tote',
    'Classic Shoulder Bag',
  ],
  authors: [{ name: BRAND_NAME }],
  creator: BRAND_NAME,
  publisher: BRAND_NAME,
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: `${SITE_URL}/`,
    siteName: BRAND_NAME,
    title: "Zimor World — Women's Handbags, Office Totes & Shoulder Bags",
    description:
      "Structured 15–15.6 inch laptop totes, office bags, and minimalist everyday shoulder bags crafted from Superior Faux Leather in India.",
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 800,
        alt: 'Zimor World Structured Handbags & Laptop Totes',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: "Zimor World — Women's Handbags & Office Totes in India",
    description:
      "Explore structured laptop tote bags, office workbags, and minimalist shoulder bags from Zimor World.",
    images: [DEFAULT_OG_IMAGE],
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.png', sizes: '128x128', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png', sizes: '128x128', type: 'image/png' },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const organizationJsonLd = buildOrganizationJsonLd();
  const webSiteJsonLd = buildWebSiteJsonLd();
  const metaPixelId = (
    process.env.NEXT_PUBLIC_META_PIXEL_ID ||
    process.env.META_PIXEL_ID ||
    '1565867585601395'
  ).trim();

  return (
    <html lang="en" className={inter.variable}>
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(webSiteJsonLd) }}
        />
      </head>
      <body className="font-sans antialiased bg-canvas text-ink flex flex-col min-h-screen font-normal tracking-[-0.011em]">
        <StorefrontLayoutWrapper metaPixelId={metaPixelId}>{children}</StorefrontLayoutWrapper>
      </body>
    </html>
  );
}
