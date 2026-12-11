import { BadgeCheck, Inbox, Link2, QrCode, Store, TrendingUp } from 'lucide-react';
import RegisterForm from '@/components/network/RegisterForm';
import { getNetworkSettings } from '@/lib/network';
import { jsonLd, faqSchema } from '@/lib/seo';

const title = 'Register Your Coaching Institute Free | CoachingPromo Institute Network';
const description = 'List your coaching institute, school or training centre on CoachingPromo for free. Get your own page, QR code, partner badge and enquiries from students and parents.';
export const metadata = { title, description, alternates: { canonical: '/institutes/register' }, openGraph: { title, description, url: '/institutes/register', siteName: 'CoachingPromo', type: 'website' } };

const benefits = [
  [Store, 'Your own institute page', 'A public page at coachingpromo.in/institute/your-name with logo, courses, offers and contact details.'],
  [QrCode, 'QR code & share tools', 'Print the QR on posters and admission forms. Share on WhatsApp in one tap.'],
  [Inbox, 'Enquiries from students', 'Parents and students contact you straight from your page. We notify you instantly.'],
  [BadgeCheck, 'Education Partner badge', 'Show the CoachingPromo partner badge on your website and social pages.'],
  [TrendingUp, 'Homepage promotion', 'New partners rotate through the Education Partners section on our homepage.'],
  [Link2, 'Visitor statistics', 'See page views, enquiries and which links bring you the most visitors.'],
];

export default async function Page() {
  const settings = await getNetworkSettings();
  const months = Math.round((settings?.promoDays || 120) / 30);
  const faqs = [
    ['Is registration really free?', 'Yes. Registration, your public institute page, QR code, partner badge and basic enquiries are free. Your basic page and directory listing stay free even after the introductory period.'],
    ['What happens after the free promotional period?', `For the first ${months} months, new partners also get free homepage promotion. After that, your page stays online for free. Optional paid services such as featured placement and advanced analytics become available — nothing is ever charged automatically.`],
    ['How long does approval take?', 'Our team reviews new registrations, usually within one working day. You can complete your profile in the meantime.'],
    ['Can I download my information?', 'Yes. You can export your profile, enquiries and records from your dashboard at any time, free of charge.'],
  ];
  return <div className="nw-page">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema(faqs.map(([q, a]) => ({ q, a })))) }} />
    <section className="nw-reg-hero">
      <div className="ds-container nw-reg-hero__inner">
        <div className="nw-reg-hero__copy">
          <p className="ds-eyebrow">CoachingPromo Institute Network</p>
          <h1>Put your institute in front of more students — free</h1>
          <p className="nw-reg-hero__lead">Join coaching institutes, schools and training centres across India. Get your own page, QR code and enquiries. {settings?.registrationOpen === false ? '' : `Free homepage promotion for the first ${months} months.`}</p>
          <ul className="nw-benefits">{benefits.map(([Icon, heading, text]) => <li key={heading}><Icon aria-hidden="true" /><span><strong>{heading}</strong><small>{text}</small></span></li>)}</ul>
        </div>
        <div className="nw-reg-hero__form">
          {settings?.registrationOpen === false
            ? <div className="nw-card nw-register"><h2>Registrations are paused</h2><p>Please check back shortly or contact us.</p></div>
            : <RegisterForm />}
        </div>
      </div>
    </section>
    <section className="ds-section" aria-labelledby="reg-faq">
      <div className="ds-container nw-faq">
        <h2 id="reg-faq" className="ds-title">Questions institutes ask</h2>
        {faqs.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </div>
    </section>
  </div>;
}
