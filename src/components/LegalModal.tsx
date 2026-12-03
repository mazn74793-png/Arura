import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';

export type LegalTopic = 'privacy' | 'terms' | 'shipping' | null;

interface LegalModalProps {
  topic: LegalTopic;
  onClose: () => void;
  contactEmail?: string;
}

export const LEGAL_CONTENT: Record<Exclude<LegalTopic, null>, { title: string; subtitle: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'How Aurora Brand handles your information',
    sections: [
      {
        heading: 'Information We Collect',
        body: 'When you place an order or sign in with Google, we collect only the details needed to fulfill your delivery and maintain your saved wishlist and order history: your name, email address, phone number, and shipping address.'
      },
      {
        heading: 'Data Protection & Google Sign-In',
        body: 'Your account and order records are encrypted in transit and stored securely. Google Sign-In is used solely to authenticate your Aurora Brand account; we never sell, rent, or share customer data with third parties outside our shipping partners.'
      },
      {
        heading: 'Your Controls',
        body: 'You can view your order history and saved wishlist anytime from your Profile page, or contact our support team to request removal of your account records.'
      }
    ]
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Storefront & Order Conditions',
    sections: [
      {
        heading: 'Orders & Availability',
        body: 'All garments are produced in limited drops. Placing an order logs a pending request; our team confirms stock and dispatches via courier.'
      },
      {
        heading: 'Pricing & Currency',
        body: 'All prices displayed across Aurora Brand are listed in Egyptian Pounds (EGP). Final shipping charges are confirmed based on your delivery governorate.'
      },
      {
        heading: 'Intellectual Property',
        body: 'All Aurora / Arura Brand imagery, garment designs, and visual media remain the exclusive property of Aurora Brand.'
      }
    ]
  },
  shipping: {
    title: 'Shipping & Returns',
    subtitle: 'Delivery, Inspection & Exchanges',
    sections: [
      {
        heading: 'Delivery Timeline',
        body: 'Orders within Cairo & Giza typically arrive within 2–4 business days. Other governorates across Egypt arrive within 3–6 business days.'
      },
      {
        heading: 'Size Exchange',
        body: 'Unworn items with original tags and packaging can be exchanged for another size within 7 days of delivery by contacting us via WhatsApp or email.'
      },
      {
        heading: 'Inspection on Arrival',
        body: 'You may inspect your package upon courier arrival to verify sizing, color, and garment quality before completing handover.'
      }
    ]
  }
};

export default function LegalModal({ topic, onClose, contactEmail }: LegalModalProps) {
  const data = topic ? LEGAL_CONTENT[topic] : null;

  return (
    <AnimatePresence>
      {topic && data && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] flex items-center justify-center p-4 md:p-6 bg-black/85 backdrop-blur-md"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-neutral-950 border border-white/10 rounded-2xl p-6 md:p-8 space-y-6 max-h-[85vh] overflow-y-auto custom-scrollbar text-left"
          >
            <div className="flex items-start justify-between gap-4 border-b border-white/10 pb-4">
              <div className="space-y-1">
                <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">{data.subtitle}</p>
                <h3 className="text-2xl font-display uppercase tracking-tight text-white">{data.title}</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="p-2 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 transition-colors"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-5">
              {data.sections.map((section) => (
                <div key={section.heading} className="space-y-1.5">
                  <h4 className="text-xs font-mono uppercase tracking-widest text-white">{section.heading}</h4>
                  <p className="text-xs md:text-sm text-neutral-400 leading-relaxed font-light">{section.body}</p>
                </div>
              ))}
            </div>

            {contactEmail && (
              <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                <span>Questions? Contact us:</span>
                <a href={`mailto:${contactEmail}`} className="text-white hover:underline">
                  {contactEmail}
                </a>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
