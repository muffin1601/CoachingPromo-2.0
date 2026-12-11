import LoginForm from '@/components/network/LoginForm';

export const metadata = { title: 'Institute Partner Sign In | CoachingPromo', robots: { index: false, follow: false }, alternates: { canonical: '/institutes/login' } };
export default function Page() {
  return <div className="nw-page nw-auth"><LoginForm /></div>;
}
