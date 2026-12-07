import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { LEGAL_CONTENT, LegalTopic } from '../components/LegalModal';
import { useStore } from '../context/StoreContext';
import { updatePageSEO } from '../lib/seo';
import { buildWhatsAppUrl, extractValidWhatsAppContacts, formatWhatsAppDisplay } from '../lib/whatsapp';

interface LegalPageProps {
  topic: Exclude<LegalTopic, null>;
}

export default function LegalPage({ topic }: LegalPageProps) {
  const { settings } = useStore();
  const data = LEGAL_CONTENT[topic];
  const contactEmail = settings.contactEmail || 'motaem23y@gmail.com';
  const whatsappContacts = extractValidWhatsAppContacts(settings.whatsappNumbers, settings.socialLinks?.whatsapp);

  useEffect(() => {
    updatePageSEO({
      title: `${data.title} – Aurora Brand (Arura)`,
      description: `${data.title} for Aurora Brand (arura-two.vercel.app). ${data.subtitle}.`,
    });
  }, [data.title, data.subtitle]);

  return (
    <div className="min-h-screen bg-black text-white selection:bg-white selection:text-black flex flex-col">
      <nav className="p-4 md:p-6 border-b border-white/10 flex items-center justify-between bg-black/90 sticky top-0 z-30">
        <Link
          to="/"
          className="flex items-center gap-2 text-[10px] md:text-xs font-mono uppercase tracking-widest text-neutral-400 hover:text-white transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> Home
        </Link>
        <Link to="/" className="text-xl font-display tracking-tighter uppercase">
          AURORA BRAND
        </Link>
        <Link
          to="/shop"
          className="text-[10px] md:text-xs font-mono uppercase tracking-widest text-neutral-400 hover:text-white transition-colors"
        >
          Shop
        </Link>
      </nav>

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-14 md:py-20 space-y-12">
        <header className="space-y-3 border-b border-white/10 pb-8">
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-neutral-500">
            {data.subtitle}
          </p>
          <h1 className="text-3xl md:text-5xl font-display uppercase tracking-tight">
            {data.title}
          </h1>
          <p className="text-xs font-mono text-neutral-500">
            Aurora Brand · https://arura-two.vercel.app/
          </p>
        </header>

        <div className="space-y-8">
          {data.sections.map((section) => (
            <section key={section.heading} className="space-y-2.5">
              <h2 className="text-sm font-mono uppercase tracking-widest text-white">
                {section.heading}
              </h2>
              <p className="text-sm md:text-base text-neutral-400 leading-relaxed font-light">
                {section.body}
              </p>
            </section>
          ))}
        </div>

        <footer className="pt-8 border-t border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-xs font-mono text-neutral-400">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div>
              Contact:{' '}
              <a href={`mailto:${contactEmail}`} className="text-white hover:underline">
                {contactEmail}
              </a>
            </div>
            {whatsappContacts.map((wa) => (
              <a
                key={wa.id}
                href={buildWhatsAppUrl(wa.number)}
                target="_blank"
                rel="noreferrer"
                className="text-neutral-300 hover:text-white transition-colors"
              >
                {wa.label ? `${wa.label}: ` : 'WhatsApp: '}
                <span className="tabular-nums" dir="ltr">{formatWhatsAppDisplay(wa.number)}</span>
              </a>
            ))}
          </div>
          <div className="flex gap-6 uppercase text-[10px] tracking-widest">
            <Link to="/privacy" className="hover:text-white transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-white transition-colors">
              Terms of Service
            </Link>
            <Link to="/shipping" className="hover:text-white transition-colors">
              Shipping
            </Link>
          </div>
        </footer>
      </main>
    </div>
  );
}
