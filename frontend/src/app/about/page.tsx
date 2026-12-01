import { AboutClient } from '@/components/about/AboutClient';
import { getAboutPageServer } from '@/lib/serverStorefrontData';

export const revalidate = 60;

export default async function AboutPage() {
  const { aboutContent, aboutMedia } = await getAboutPageServer();

  return <AboutClient initialContent={aboutContent} initialMedia={aboutMedia} />;
}
