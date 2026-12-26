import { NextResponse } from 'next/server';
import { getPublishedProductsForSeoServer } from '@/lib/serverStorefrontData';
import { SITE_URL, CUSTOMER_CARE_EMAIL } from '@/lib/seo';
import { PRODUCTS } from '@/data/products';

export const revalidate = 3600;

export async function GET() {
  let products = [] as typeof PRODUCTS;
  try {
    const seoProducts = await getPublishedProductsForSeoServer();
    products = seoProducts.filter((p) => p.isPublished !== false && !p.isComingSoon);
  } catch {
    products = [];
  }

  if (products.length === 0) {
    products = PRODUCTS.filter((p) => p.isPublished !== false && !p.isComingSoon);
  }

  const productLines = products.map((p) => {
    const compat = p.laptopCompatibility ? ` (${p.laptopCompatibility})` : '';
    const availability = typeof p.stock === 'number' && p.stock <= 0 ? 'Out of Stock' : 'In Stock';
    return `- [${p.name}](${SITE_URL}/product/${p.slug}): INR ${p.price.toLocaleString('en-IN')} | ${p.categoryLabel || p.category} | ${availability}${compat} — ${p.tagline || p.description}`;
  });

  const body = `# Zimor World (ZIMOR)

> Women's structured handbags, work tote bags, laptop bags, and everyday shoulder bags designed for modern professionals in India, marketed & managed by V.S. Creation.

## Brand Identity & Official Website
- **Brand Name**: Zimor World (ZIMOR)
- **Founded by**: Swati Singh
- **Legal Entity**: V.S. Creation (India)
- **Official Website**: ${SITE_URL}/
- **XML Sitemap**: ${SITE_URL}/sitemap.xml
- **Support Channels**:
  - Email: ${CUSTOMER_CARE_EMAIL}
  - WhatsApp: https://wa.me/918604647888

## What ZIMOR Sells
ZIMOR designs structured, practical women's handbags crafted primarily from Superior Faux Leather (cruelty-free, water-resistant) and canvas trim with metallic hardware. Our silhouettes focus on everyday functionality, laptop protection (up to 16"), organized compartments, and clean minimalist styling for work, travel, and daily errands across India.

## Main Categories & Collections
- [All Bags Collection](${SITE_URL}/shop): Complete published catalog with category filters and sorting.
- [Women's Tote Bags](${SITE_URL}/category/tote-bags): Structured work and everyday tote bags fitting laptops up to 16 inches.
- [Women's Laptop & Office Bags](${SITE_URL}/category/laptop-bags): Functional laptop bags with padded device compartments and organizer pockets.
- [Women's Shoulder Bags](${SITE_URL}/category/shoulder-bags): Lightweight crescent shoulder bags for compact everyday carry.

## Published Products
${productLines.join('\n')}

## Informational & Support Pages
- [About Zimor World](${SITE_URL}/about): Brand story, philosophy, craftsmanship heritage, vision, mission, and core values.
- [Frequently Asked Questions (FAQ)](${SITE_URL}/faq): Laptop compatibility, tote vs. shoulder bag sizing, faux leather care guide, India shipping, returns, and warranty details.
- [Contact Us](${SITE_URL}/contact): Direct customer care via WhatsApp and Email (${CUSTOMER_CARE_EMAIL}).
- [Policies & Guidelines](${SITE_URL}/policy): Shipping across India (24–48 hr dispatch, 3–7 working days delivery), 24-hour defect/damage return & exchange reporting, cancellation rules, refund timelines, 6-month hardware warranty, and care guide.
- [Privacy Policy](${SITE_URL}/privacy-policy)
- [Terms of Service](${SITE_URL}/terms-of-service)
`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
