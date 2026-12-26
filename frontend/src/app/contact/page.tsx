import React from 'react';
import { ContactClient } from './ContactClient';
import { getSiteContentServer } from '@/lib/serverStorefrontData';
import { toPublicMediaUrl } from '@/lib/cloudinaryUrl';

export const revalidate = 3600;

export default async function ContactPage() {
  const data = await getSiteContentServer('contact');
  const rawHeroImage =
    data?.heroImage || data?.heroBackgroundImage || data?.bannerImage || '';
  const initialHeroImage = rawHeroImage
    ? toPublicMediaUrl(rawHeroImage, { resourceType: 'image', fallback: '' })
    : '';

  return <ContactClient initialHeroImage={initialHeroImage} />;
}
