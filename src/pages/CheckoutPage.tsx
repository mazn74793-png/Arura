import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { motion } from 'motion/react';
import { ChevronLeft, ShoppingBag, CheckCircle2, Trash2, Copy, Check } from 'lucide-react';
import { cn } from '../lib/utils';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { formatPrice } from '../lib/currency';
import { sendOrderEmails } from '../lib/email';
import { buildWhatsAppUrl, extractValidWhatsAppContacts, formatWhatsAppDisplay } from '../lib/whatsapp';

export default function CheckoutPage() {
  const navigate = useNavigate();
  const { cart, cartTotal, clearCart, removeFromCart } = useCart();
  const { profile } = useAuth();
  const [form, setForm] = useState({
    customerName: profile?.displayName || '',
    email: profile?.email || '',
    phone: '',
    address: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [copiedOrderId, setCopiedOrderId] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { settings } = useStore();
  const socialLinks = settings.socialLinks;
  const automationEmail = settings.automationEmail;

  useEffect(() => {
    if (profile) {
      setForm(prev => ({
        ...prev,
        customerName: prev.customerName || profile.displayName || '',
        email: prev.email || profile.email || '',
      }));
    }
  }, [profile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const customerName = form.customerName.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();
    const address = form.address.trim();

    if (!customerName) {
      setError('Please enter your full name.');
      return;
    }
    if (phone.length < 8) {
      setError('Please enter a valid phone number (at least 8 digits).');
      return;
    }
    if (!address) {
      setError('Please enter your full shipping address.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const orderData = {
        customerName,
        email,
        phone,
        address,
        items: cart,
        total: cartTotal,
        automationEmail,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };

      const docRef = await addDoc(collection(db, 'orders'), orderData);
      setOrderId(docRef.id);

      // Dispatch customer confirmation email + all-admins alert email
      sendOrderEmails({
        orderId: docRef.id,
        customerName,
        email,
        phone,
        address,
        items: cart,
        total: cartTotal,
        automationEmail,
      }).catch((mailErr) => console.warn('Order email dispatch error:', mailErr));

      clearCart();
      setIsSuccess(true);
    } catch (err: any) {
      console.error('Error submitting order:', err);
      setError('Failed to place order. Please verify your details and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    const whatsappContacts = extractValidWhatsAppContacts(settings.whatsappNumbers, socialLinks.whatsapp);
    const supportMessage = `Hello Aurora Support, I just placed an order (ID: #${orderId?.slice(-6)})`;

    return (
      <div className="min-h-screen bg-black flex flex-col items-center justify-center p-6 text-center">
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="max-w-md w-full bg-neutral-900 border border-white/10 p-8 md:p-10 text-center space-y-8 backdrop-blur-2xl"
        >
          <div className="space-y-4">
            <CheckCircle2 className="w-16 h-16 text-emerald-400 mx-auto stroke-[1.25]" />
            <div className="space-y-2">
              <h1 className="text-3xl md:text-4xl font-display uppercase tracking-tight">Order Confirmed</h1>
              <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest leading-relaxed">
                Your order has been received. We will contact you shortly to confirm delivery.
              </p>
              {form.email.trim() && (
                <p className="text-[10px] font-mono text-neutral-500 leading-relaxed">
                  Confirmation email sent to <span className="text-neutral-300">{form.email.trim()}</span> (check Spam/Promotions if not in Inbox).
                </p>
              )}
            </div>
            {orderId && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(orderId);
                  setCopiedOrderId(true);
                  setTimeout(() => setCopiedOrderId(false), 2000);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-black/50 border border-white/10 text-[10px] font-mono uppercase tracking-widest text-neutral-300 hover:text-white transition-colors"
              >
                <span>Order #{orderId.slice(-6).toUpperCase()}</span>
                {copiedOrderId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          <div className="bg-black/50 border border-white/5 p-6 space-y-4">
            <div className="space-y-1.5">
              <h3 className="text-sm font-display uppercase">Support & Logistics</h3>
              <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-widest leading-relaxed">
                تواصل مع خدمة العملاء للمزيد من المعلومات حول حالة طلبك
              </p>
            </div>

            {whatsappContacts.length > 0 ? (
              <div className="space-y-2.5">
                {whatsappContacts.map((wa) => (
                  <a
                    key={wa.id}
                    href={buildWhatsAppUrl(wa.number, supportMessage)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 px-4 bg-[#25D366] text-black font-mono font-bold uppercase tracking-[0.15em] hover:bg-[#1ebe5b] transition-colors text-[10px] flex flex-col items-center justify-center gap-0.5"
                  >
                    <span>{wa.label ? `WhatsApp · ${wa.label}` : 'Contact via WhatsApp'}</span>
                    <span className="text-[9px] font-medium opacity-80 tabular-nums" dir="ltr">
                      {formatWhatsAppDisplay(wa.number)}
                    </span>
                  </a>
                ))}
              </div>
            ) : settings.contactEmail ? (
              <a
                href={`mailto:${settings.contactEmail}`}
                className="w-full py-3.5 px-4 border border-white/20 text-white font-mono font-bold uppercase tracking-[0.15em] hover:bg-white hover:text-black transition-colors text-[10px] flex items-center justify-center"
              >
                {settings.contactEmail}
              </a>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => navigate('/shop')}
            className="w-full py-4 bg-white text-black font-mono font-bold uppercase tracking-[0.3em] hover:bg-neutral-200 transition-colors text-[10px]"
          >
            Return to Collection
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-white selection:bg-white selection:text-black">
      <nav className="p-6 flex justify-between items-center border-b border-white/5">
        <button 
          onClick={() => navigate('/shop')}
          className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-neutral-500 hover:text-white transition-colors"
        >
          <ChevronLeft className="w-4 h-4" /> Collection
        </button>
        <div className="text-xl font-display tracking-tighter" onClick={() => navigate('/')}>AURORA</div>
        <div className="w-20" />
      </nav>

      <main className="max-w-7xl mx-auto px-6 py-12 md:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-24">
          {/* Order Form */}
          <div className="order-2 lg:order-1 space-y-12">
            <h2 className="text-3xl font-display tracking-tighter uppercase">Order Details</h2>
            <form onSubmit={handleSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Full Name</label>
                  <input 
                    required
                    type="text" 
                    value={form.customerName}
                    onChange={(e) => setForm({...form, customerName: e.target.value})}
                    placeholder="E.G. JOHN DOE"
                    className="w-full bg-transparent border-b border-white/20 py-3 focus:outline-none focus:border-white transition-colors uppercase font-mono text-sm placeholder:text-neutral-800"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Phone Number</label>
                  <input 
                    required
                    type="tel" 
                    value={form.phone}
                    onChange={(e) => setForm({...form, phone: e.target.value})}
                    placeholder="+20 123 456 7890"
                    className="w-full bg-transparent border-b border-white/20 py-3 focus:outline-none focus:border-white transition-colors font-mono text-sm placeholder:text-neutral-800"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Email Address</label>
                <input 
                  required
                  type="email" 
                  value={form.email}
                  onChange={(e) => setForm({...form, email: e.target.value})}
                  placeholder="YOU@EXAMPLE.COM"
                  className="w-full bg-transparent border-b border-white/20 py-3 focus:outline-none focus:border-white transition-colors font-mono text-sm placeholder:text-neutral-800"
                />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">Shipping Address</label>
                <textarea 
                  required
                  rows={4}
                  value={form.address}
                  onChange={(e) => setForm({...form, address: e.target.value})}
                  placeholder="COMPLETE ADDRESS"
                  className="w-full bg-transparent border border-white/20 p-4 focus:outline-none focus:border-white transition-colors uppercase font-mono text-sm placeholder:text-neutral-800 resize-none"
                />
              </div>

              {error && (
                <div className="bg-red-500/10 border border-red-500/30 px-4 py-3 rounded-md text-red-500 font-mono text-xs uppercase tracking-wider">
                  {error}
                </div>
              )}

              <button 
                type="submit"
                disabled={isSubmitting || cart.length === 0}
                className={cn(
                  "w-full py-5 text-black font-mono font-bold uppercase tracking-[0.3em] transition-all",
                  isSubmitting ? "bg-neutral-600 cursor-not-allowed" : "bg-white hover:bg-neutral-200"
                )}
              >
                {isSubmitting ? "TRANSMITTING..." : "FINALIZE ORDER"}
              </button>
            </form>
          </div>

          {/* Cart Summary */}
          <div className="order-1 lg:order-2 space-y-12">
            <h2 className="text-3xl font-display tracking-tighter uppercase flex items-center gap-4">
              Your Selection <span className="text-sm font-mono text-neutral-500">[{cart.length}]</span>
            </h2>
            <div className="space-y-8 max-h-[60vh] overflow-y-auto pr-4 scrollbar-thin scrollbar-thumb-white/10">
              {cart.length === 0 ? (
                <div className="text-neutral-500 font-mono text-[10px] uppercase tracking-widest flex items-center gap-2">
                  <ShoppingBag className="w-4 h-4" /> Selection is empty
                </div>
              ) : (
                cart.map((item, i) => (
                  <div key={i} className="flex gap-6 items-center group">
                    <div className="w-20 aspect-[3/4] bg-neutral-900 border border-white/5 flex-shrink-0 overflow-hidden">
                      {item.image && <img src={item.image} alt={item.name} className="w-full h-full object-cover brightness-75 group-hover:brightness-100 transition-all duration-700" />}
                    </div>
                    <div className="flex-1 space-y-1">
                      <h4 className="text-xs uppercase font-medium">{item.name}</h4>
                      <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">
                        {item.gender} / Size {item.size} {item.color && `/ ${item.color}`}
                      </p>
                      <button 
                        onClick={() => removeFromCart(i)}
                        className="text-[10px] font-mono text-neutral-600 hover:text-white transition-colors uppercase tracking-widest pt-2 flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> Remove
                      </button>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-mono">{formatPrice(item.price)}</p>
                      <p className="text-[10px] font-mono text-neutral-500 uppercase">Qty: {item.quantity}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            
            <div className="pt-8 border-t border-white/10 space-y-4">
              <div className="flex justify-between items-center text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-500">
                <span>Subtotal</span>
                <span>{formatPrice(cartTotal)}</span>
              </div>
              <div className="flex justify-between items-center text-[10px] font-mono uppercase tracking-[0.2em] text-neutral-500">
                <span>Shipping</span>
                <span>Calculated at verification</span>
              </div>
              <div className="flex justify-between items-center text-xl font-display tracking-tight pt-4 border-t border-white/20">
                <span>TOTAL</span>
                <span>{formatPrice(cartTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
