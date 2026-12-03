import { useState } from 'react';
import { motion } from 'motion/react';
import { doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Mail } from 'lucide-react';
import { db } from '../lib/firebase';
import { sendBulletinWelcomeEmail } from '../lib/email';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface AuroraBulletinProps {
  compact?: boolean;
}

export default function AuroraBulletin({ compact = false }: AuroraBulletinProps) {
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);
  const [subscribeError, setSubscribeError] = useState<string | null>(null);
  const [subscribedEmail, setSubscribedEmail] = useState<string | null>(null);
  const [welcomeEmailSent, setWelcomeEmailSent] = useState(false);

  const handleSubscribe = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newsletterEmail.trim().toLowerCase();

    if (cleaned.length < 5 || cleaned.length > 160 || !EMAIL_PATTERN.test(cleaned)) {
      setSubscribeError('Please enter a valid email address.');
      return;
    }

    setSubscribing(true);
    setSubscribeError(null);

    try {
      const safeId = cleaned.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      await setDoc(doc(db, 'subscribers', safeId), {
        email: cleaned,
        createdAt: serverTimestamp(),
      });

      const emailResult = await sendBulletinWelcomeEmail(cleaned).catch(() => ({
        ok: false,
        subscriberSent: false,
      }));

      setSubscribedEmail(cleaned);
      setWelcomeEmailSent(Boolean(emailResult.subscriberSent));
      setNewsletterEmail('');
    } catch (err) {
      console.error('Newsletter subscription failed:', err);
      setSubscribeError('Unable to subscribe right now. Please try again.');
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <section
      aria-labelledby="aurora-bulletin-heading"
      className={`${compact ? 'py-20' : 'py-28'} px-6 border-y border-white/5 bg-neutral-950/30`}
    >
      <div className="max-w-xl mx-auto text-center space-y-10">
        <div className="space-y-4">
          <h3 id="aurora-bulletin-heading" className="text-3xl font-display uppercase tracking-tight text-white">
            The Aurora Bulletin
          </h3>
          <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest leading-relaxed">
            Join our list for priority access to upcoming drops and limited releases.
          </p>
        </div>

        {subscribedEmail ? (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="p-6 border border-white/10 bg-white/5 backdrop-blur-md rounded-lg space-y-3"
          >
            <div className="flex items-center justify-center gap-2 text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <p className="text-[10px] font-mono text-white uppercase tracking-[0.2em] font-bold">
                SUBSCRIBED TO AURORA BULLETIN
              </p>
            </div>

            <p className="text-[11px] font-mono text-neutral-300 lowercase tracking-wider break-all">
              {subscribedEmail}
            </p>

            <p className="text-[9px] font-mono text-neutral-400 uppercase tracking-widest leading-relaxed flex items-center justify-center gap-1.5">
              <Mail className="w-3 h-3 text-neutral-400 shrink-0" />
              <span>
                {welcomeEmailSent
                  ? 'Welcome confirmation sent — check your inbox (or Promotions/Spam).'
                  : 'You will receive priority updates on upcoming drops and limited releases.'}
              </span>
            </p>

            <button
              type="button"
              onClick={() => {
                setSubscribedEmail(null);
                setWelcomeEmailSent(false);
                setSubscribeError(null);
              }}
              className="pt-1 text-[9px] font-mono uppercase tracking-[0.25em] text-neutral-400 hover:text-white underline underline-offset-4 transition-colors"
            >
              Add Another Email
            </button>
          </motion.div>
        ) : (
          <form onSubmit={handleSubscribe} noValidate className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="aurora-bulletin-email" className="sr-only">
                Email address for The Aurora Bulletin
              </label>
              <input
                id="aurora-bulletin-email"
                required
                type="email"
                autoComplete="email"
                value={newsletterEmail}
                onChange={(e) => {
                  setNewsletterEmail(e.target.value);
                  if (subscribeError) setSubscribeError(null);
                }}
                placeholder="YOUR@EMAIL.COM"
                className="flex-1 bg-black/50 border border-white/10 p-5 outline-none focus:border-white transition-colors font-mono text-[10px] uppercase tracking-widest text-white placeholder:text-neutral-600"
              />
              <button
                type="submit"
                disabled={subscribing}
                className="px-10 py-5 bg-white text-black font-mono font-bold text-[10px] uppercase tracking-widest hover:bg-neutral-200 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {subscribing ? 'Joining...' : 'Join'}
              </button>
            </div>
            {subscribeError && (
              <p className="text-[10px] font-mono text-red-400 uppercase tracking-widest" role="alert">
                {subscribeError}
              </p>
            )}
          </form>
        )}
      </div>
    </section>
  );
}
