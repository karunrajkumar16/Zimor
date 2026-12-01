import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default function AdminAboutMediaRedirectPage() {
  redirect('/admin/visual-media?tab=about');
}
