import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { StorefrontLayoutWrapper } from '@/components/layout/StorefrontLayoutWrapper';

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
  metadataBase: new URL('https://www.zimorworld.com'),
  title: 'Zimor World — Premium Handbags & Workbags for Modern Professionals',
  description:
    'Zimor World — premium women\'s workbags, laptop totes, and crescent shoulder bags. Structured, elegant leather bags crafted for the modern working professional.',
  keywords: [
    'Zimor World',
    'women work bags',
    'laptop tote bag',
    'leather handbags India',
    'luxury handbags',
    'professional work bags',
    'delo tote',
    'rabota tote',
    'shoulder bag',
  ],
  authors: [{ name: 'Zimor World' }],
  creator: 'Zimor World',
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: 'https://www.zimorworld.com/',
    siteName: 'Zimor World',
    title: 'Zimor World — Structured Luxury Handbags',
    description:
      'Structured, elegant leather workbags crafted for the modern professional with 15.6" laptop compartments.',
    images: [
      {
        url: 'https://res.cloudinary.com/kbeyfu3d/image/upload/v1794917827/zimor/products/delo-1.webp',
        width: 1200,
        height: 800,
        alt: 'Zimor World Premium Workbags',
      },
    ],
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
  return (
    <html lang="en" className={inter.variable}>
      <head>
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="anonymous" />
        <link rel="dns-prefetch" href="https://res.cloudinary.com" />
      </head>
      <body className="font-sans antialiased bg-canvas text-ink flex flex-col min-h-screen font-normal tracking-[-0.011em]">
        <StorefrontLayoutWrapper>{children}</StorefrontLayoutWrapper>
      </body>
    </html>
  );
}
