import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  Loader2,
  Mail,
  Megaphone,
  Search,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import { OperationType, handleFirestoreError } from '../../lib/firestoreErrorHandler';
import {
  fetchEmailServiceStatus,
  sendBulletinBroadcastEmail,
  type EmailServiceStatus,
} from '../../lib/email';
import { uploadToCloudinary } from '../../lib/cloudinary';
import { formatPrice } from '../../lib/currency';
import { useStore } from '../../context/StoreContext';
import { cn } from '../../lib/utils';

interface SubscriberRecord {
  id: string;
  email: string;
  createdAt?: { toDate?: () => Date } | null;
}

interface AccountRecord {
  uid: string;
  email: string;
  displayName?: string;
  createdAt?: { toDate?: () => Date } | null;
}

interface UnifiedRecipient {
  email: string;
  subscriberId?: string;
  displayName?: string;
  isSubscriber: boolean;
  isAccount: boolean;
  joinedDateLabel: string;
  joinedIso: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatJoinedDate(ts?: { toDate?: () => Date } | null): { label: string; iso: string } {
  if (!ts?.toDate) return { label: 'Registered', iso: '' };
  const date = ts.toDate();
  return {
    label: date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    iso: date.toISOString(),
  };
}

export default function BulletinManagement() {
  const { products } = useStore();

  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [accounts, setAccounts] = useState<AccountRecord[]>([]);
  const [loadingSubscribers, setLoadingSubscribers] = useState(true);
  const [emailStatus, setEmailStatus] = useState<EmailServiceStatus | null>(null);

  // Audience directory controls
  const [searchTerm, setSearchTerm] = useState('');
  const [directoryTab, setDirectoryTab] = useState<'all' | 'subscribers' | 'accounts'>('all');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [addingSubscriber, setAddingSubscriber] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedList, setCopiedList] = useState(false);

  // Campaign composer (defaults to All Audience: Bulletin subscribers + Registered Accounts)
  const [audience, setAudience] = useState<'subscribers' | 'all'>('all');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [subject, setSubject] = useState('');
  const [headline, setHeadline] = useState('');
  const [message, setMessage] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('Explore Collection');
  const [ctaUrl, setCtaUrl] = useState('/shop');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sendingBroadcast, setSendingBroadcast] = useState(false);

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ message: msg, type });
    window.setTimeout(() => setToast(null), 4200);
  };

  useEffect(() => {
    const q = query(collection(db, 'subscribers'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          email: String(d.data().email || '').trim().toLowerCase(),
          createdAt: d.data().createdAt || null,
        }));
        setSubscribers(list);
        setLoadingSubscribers(false);
      },
      (error) => {
        setLoadingSubscribers(false);
        handleFirestoreError(error, OperationType.LIST, 'subscribers');
      }
    );

    return () => unsub();
  }, []);

  useEffect(() => {
    async function loadSupportingData() {
      try {
        const usersSnap = await getDocs(collection(db, 'users'));
        const list: AccountRecord[] = [];
        usersSnap.docs.forEach((d) => {
          const email = String(d.data().email || '').trim().toLowerCase();
          if (EMAIL_PATTERN.test(email)) {
            list.push({
              uid: d.id,
              email,
              displayName: typeof d.data().displayName === 'string' ? d.data().displayName : undefined,
              createdAt: d.data().createdAt || null,
            });
          }
        });
        setAccounts(list);
      } catch (err) {
        console.warn('Unable to load user accounts for Bulletin reach:', err);
      }
    }

    void loadSupportingData();
    void fetchEmailServiceStatus().then(setEmailStatus);
  }, []);

  const unifiedAudience = useMemo(() => {
    const byEmail = new Map<string, UnifiedRecipient>();

    subscribers.forEach((sub) => {
      if (!EMAIL_PATTERN.test(sub.email)) return;
      const dateInfo = formatJoinedDate(sub.createdAt);
      byEmail.set(sub.email, {
        email: sub.email,
        subscriberId: sub.id,
        isSubscriber: true,
        isAccount: false,
        joinedDateLabel: dateInfo.label,
        joinedIso: dateInfo.iso,
      });
    });

    accounts.forEach((acc) => {
      const existing = byEmail.get(acc.email);
      const dateInfo = formatJoinedDate(acc.createdAt);
      if (existing) {
        existing.isAccount = true;
        existing.displayName = existing.displayName || acc.displayName;
      } else {
        byEmail.set(acc.email, {
          email: acc.email,
          displayName: acc.displayName,
          isSubscriber: false,
          isAccount: true,
          joinedDateLabel: dateInfo.label,
          joinedIso: dateInfo.iso,
        });
      }
    });

    return Array.from(byEmail.values());
  }, [subscribers, accounts]);

  const totalUniqueAudience = unifiedAudience.length;
  const targetCount = audience === 'all' ? totalUniqueAudience : subscribers.length;

  const filteredDirectory = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return unifiedAudience.filter((item) => {
      if (directoryTab === 'subscribers' && !item.isSubscriber) return false;
      if (directoryTab === 'accounts' && !item.isAccount) return false;
      if (!term) return true;
      return (
        item.email.includes(term) ||
        (item.displayName && item.displayName.toLowerCase().includes(term))
      );
    });
  }, [unifiedAudience, directoryTab, searchTerm]);

  const handleSelectFeaturedProduct = (productId: string) => {
    setSelectedProductId(productId);
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    setSubject(`New Release: ${product.name} — Aurora Brand`);
    setHeadline(product.name);
    setMessage(
      `${product.description || 'Limited architectural streetwear release now available.'}\n\nPrice: ${formatPrice(product.price)}\n\nقطعة جديدة متاحة الآن في متجر أورورا — اطلبها قبل نفاد الكمية.`
    );
    setImageUrl(product.images?.[0] || '');
    setCtaLabel('View Piece');
    setCtaUrl(`/product/${product.id}`);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const uploaded = await uploadToCloudinary(file, 'image');
      setImageUrl(uploaded);
      showToast('Spotlight image uploaded.', 'success');
    } catch {
      showToast('Image upload failed.', 'error');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleAddSubscriber = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newEmailInput.trim().toLowerCase();
    if (cleaned.length < 5 || cleaned.length > 160 || !EMAIL_PATTERN.test(cleaned)) {
      showToast('Enter a valid email address.', 'error');
      return;
    }

    setAddingSubscriber(true);
    try {
      const safeId = cleaned.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
      await setDoc(doc(db, 'subscribers', safeId), {
        email: cleaned,
        createdAt: serverTimestamp(),
      });
      setNewEmailInput('');
      showToast(`${cleaned} added to The Aurora Bulletin.`, 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'subscribers');
    } finally {
      setAddingSubscriber(false);
    }
  };

  const handleDeleteSubscriber = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteDoc(doc(db, 'subscribers', id));
      setConfirmDeleteId(null);
      showToast('Subscriber removed from Bulletin list.', 'success');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscribers/${id}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopyEmails = async () => {
    if (filteredDirectory.length === 0) return;
    try {
      await navigator.clipboard.writeText(filteredDirectory.map((s) => s.email).join(', '));
      setCopiedList(true);
      window.setTimeout(() => setCopiedList(false), 2000);
      showToast(`Copied ${filteredDirectory.length} email(s) to clipboard.`, 'success');
    } catch {
      showToast('Unable to copy emails.', 'error');
    }
  };

  const handleExportCsv = () => {
    if (filteredDirectory.length === 0) return;
    const rows = [
      'email,source,joined_at',
      ...filteredDirectory.map((s) => {
        const source =
          s.isSubscriber && s.isAccount
            ? 'Bulletin + Account'
            : s.isSubscriber
              ? 'Bulletin'
              : 'Account';
        return `"${s.email.replace(/"/g, '""')}","${source}","${s.joinedIso}"`;
      }),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aurora-bulletin-audience-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleSendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !headline.trim() || !message.trim()) {
      showToast('Subject, headline, and message are required.', 'error');
      return;
    }
    if (targetCount === 0) {
      showToast('No recipients available for this audience yet.', 'error');
      return;
    }

    setSendingBroadcast(true);
    try {
      const res = await sendBulletinBroadcastEmail({
        audience,
        subject: subject.trim(),
        headline: headline.trim(),
        message: message.trim(),
        image: imageUrl.trim() || undefined,
        ctaLabel: ctaLabel.trim() || 'Explore Collection',
        ctaUrl: ctaUrl.trim() || '/shop',
      });

      if (res.ok) {
        if ((res.sentCount || 0) > 0) {
          showToast(`Bulletin emailed to ${res.sentCount} recipient(s).`, 'success');
          setSubject('');
          setHeadline('');
          setMessage('');
          setSelectedProductId('');
        } else {
          showToast(res.message || 'No audience emails found yet.', 'error');
        }
      } else {
        showToast(res.error || 'Failed to send Bulletin email. Check SMTP settings.', 'error');
      }
    } catch {
      showToast('Failed to send Bulletin email.', 'error');
    } finally {
      setSendingBroadcast(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-20 md:pb-8">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 px-1">
        <div className="space-y-2">
          <h2 className="text-2xl md:text-3xl font-display uppercase tracking-tight">
            The Aurora Bulletin
          </h2>
          <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest leading-relaxed max-w-xl">
            Manage Bulletin subscribers and registered account holders, and broadcast release updates across your audience.
          </p>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-widest text-neutral-400">
          <Mail className="w-3.5 h-3.5" />
          <span>
            {emailStatus?.configured ? 'SMTP Ready' : 'SMTP Setup Needed in Env'}
          </span>
        </div>
      </header>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-neutral-900 border border-white/5 p-5 rounded-2xl space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-500 flex items-center gap-2">
            <Megaphone className="w-3.5 h-3.5" /> Total Reach (All)
          </div>
          <div className="text-3xl font-display tabular-nums text-white">{totalUniqueAudience}</div>
        </div>

        <div className="bg-neutral-900 border border-white/5 p-5 rounded-2xl space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-500 flex items-center gap-2">
            <Mail className="w-3.5 h-3.5" /> Bulletin Subscribers
          </div>
          <div className="text-3xl font-display tabular-nums text-white">{subscribers.length}</div>
        </div>

        <div className="bg-neutral-900 border border-white/5 p-5 rounded-2xl space-y-1.5">
          <div className="text-[10px] font-mono uppercase tracking-widest text-neutral-500 flex items-center gap-2">
            <Users className="w-3.5 h-3.5" /> Registered Accounts
          </div>
          <div className="text-3xl font-display tabular-nums text-white">{accounts.length}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Broadcast Composer */}
        <form
          onSubmit={handleSendBroadcast}
          className="lg:col-span-7 bg-neutral-900 border border-white/5 p-6 md:p-7 rounded-2xl space-y-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-white/5 border border-white/10 rounded-xl">
                <Megaphone className="w-4 h-4 text-white" />
              </div>
              <div>
                <h3 className="font-display uppercase text-lg">Send Bulletin Update</h3>
                <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">
                  Emails all subscribers and registered accounts by default
                </p>
              </div>
            </div>
          </div>

          {/* Audience Switch */}
          <div className="space-y-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
              Target Audience
            </label>
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-black border border-white/10 rounded-xl">
              <button
                type="button"
                onClick={() => setAudience('all')}
                className={cn(
                  'py-2.5 px-3 rounded-lg text-[10px] font-mono uppercase tracking-widest transition-colors whitespace-nowrap tabular-nums',
                  audience === 'all'
                    ? 'bg-white text-black font-bold'
                    : 'text-neutral-400 hover:text-white'
                )}
              >
                All Audience ({totalUniqueAudience})
              </button>
              <button
                type="button"
                onClick={() => setAudience('subscribers')}
                className={cn(
                  'py-2.5 px-3 rounded-lg text-[10px] font-mono uppercase tracking-widest transition-colors whitespace-nowrap tabular-nums',
                  audience === 'subscribers'
                    ? 'bg-white text-black font-bold'
                    : 'text-neutral-400 hover:text-white'
                )}
              >
                Bulletin Only ({subscribers.length})
              </button>
            </div>
          </div>

          {/* Optional Quick-Fill From Product */}
          {products.length > 0 && (
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
                Quick-Fill From Catalog (Optional)
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleSelectFeaturedProduct(e.target.value)}
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              >
                <option value="">— Write custom announcement —</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({formatPrice(product.price)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
                Email Subject
              </label>
              <input
                required
                maxLength={160}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Drop 02 Early Access — Aurora Brand"
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
                Headline Inside Email
              </label>
              <input
                required
                maxLength={160}
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                placeholder="Priority Access Is Live"
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
              Message (English or Arabic)
            </label>
            <textarea
              required
              rows={5}
              maxLength={4000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your drop update, launch details, or promo note..."
              className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors resize-y leading-relaxed"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">
                Spotlight Image URL (Optional)
              </label>
              <div className="relative">
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleImageUpload}
                  disabled={uploadingImage}
                  className="absolute inset-0 opacity-0 cursor-pointer z-10"
                />
                <span className="text-[10px] font-mono uppercase tracking-widest text-neutral-300 hover:text-white flex items-center gap-1.5 cursor-pointer">
                  {uploadingImage ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Upload className="w-3 h-3" />
                  )}
                  {uploadingImage ? 'Uploading...' : 'Upload Image'}
                </span>
              </div>
            </div>
            <div className="relative">
              <ImageIcon className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 pl-10 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
                Button Text
              </label>
              <input
                value={ctaLabel}
                onChange={(e) => setCtaLabel(e.target.value)}
                placeholder="Explore Collection"
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              />
            </div>

            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400 block">
                Button Link
              </label>
              <input
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                placeholder="/shop"
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={sendingBroadcast || targetCount === 0}
            className="w-full py-4 px-6 bg-white text-black font-mono font-bold text-[10px] uppercase tracking-widest rounded-xl hover:bg-neutral-200 transition-colors disabled:opacity-50 flex items-center justify-center gap-2.5"
          >
            {sendingBroadcast ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            <span>
              {sendingBroadcast
                ? 'Sending Bulletin...'
                : `Send Bulletin to ${targetCount} Recipient${targetCount === 1 ? '' : 's'}`}
            </span>
          </button>
        </form>

        {/* Audience & Subscriber Directory */}
        <div className="lg:col-span-5 bg-neutral-900 border border-white/5 p-6 md:p-7 rounded-2xl space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/5 pb-4">
            <div>
              <h3 className="font-display uppercase text-lg">Audience Directory</h3>
              <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest tabular-nums">
                {totalUniqueAudience} unique contact{totalUniqueAudience === 1 ? '' : 's'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyEmails}
                disabled={filteredDirectory.length === 0}
                className="px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[10px] font-mono uppercase tracking-widest text-neutral-200 flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedList ? 'Copied' : 'Copy'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredDirectory.length === 0}
                className="px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[10px] font-mono uppercase tracking-widest text-neutral-200 flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </button>
            </div>
          </div>

          {/* Add Subscriber Manually */}
          <form onSubmit={handleAddSubscriber} className="flex gap-2">
            <input
              type="email"
              required
              value={newEmailInput}
              onChange={(e) => setNewEmailInput(e.target.value)}
              placeholder="Add email manually..."
              className="flex-1 min-w-0 bg-black border border-white/10 rounded-xl px-3.5 py-2.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
            />
            <button
              type="submit"
              disabled={addingSubscriber}
              className="px-4 py-2.5 bg-white text-black rounded-xl text-[10px] font-mono font-bold uppercase tracking-widest hover:bg-neutral-200 transition-colors disabled:opacity-50 flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              {addingSubscriber ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              <span>Add</span>
            </button>
          </form>

          {/* Directory Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-black border border-white/10 rounded-xl">
            <button
              type="button"
              onClick={() => setDirectoryTab('all')}
              className={cn(
                'py-2 px-2 rounded-lg text-[10px] font-mono uppercase tracking-wider transition-colors whitespace-nowrap tabular-nums',
                directoryTab === 'all' ? 'bg-white text-black font-bold' : 'text-neutral-400 hover:text-white'
              )}
            >
              All ({totalUniqueAudience})
            </button>
            <button
              type="button"
              onClick={() => setDirectoryTab('subscribers')}
              className={cn(
                'py-2 px-2 rounded-lg text-[10px] font-mono uppercase tracking-wider transition-colors whitespace-nowrap tabular-nums',
                directoryTab === 'subscribers' ? 'bg-white text-black font-bold' : 'text-neutral-400 hover:text-white'
              )}
            >
              Bulletin ({subscribers.length})
            </button>
            <button
              type="button"
              onClick={() => setDirectoryTab('accounts')}
              className={cn(
                'py-2 px-2 rounded-lg text-[10px] font-mono uppercase tracking-wider transition-colors whitespace-nowrap tabular-nums',
                directoryTab === 'accounts' ? 'bg-white text-black font-bold' : 'text-neutral-400 hover:text-white'
              )}
            >
              Accounts ({accounts.length})
            </button>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter emails or names..."
              className="w-full bg-black/60 border border-white/10 rounded-xl py-2.5 pl-9 pr-3.5 text-xs font-mono text-white outline-none focus:border-white transition-colors"
            />
          </div>

          {/* List */}
          <div className="space-y-2 max-h-[430px] overflow-y-auto custom-scrollbar pr-1">
            {loadingSubscribers ? (
              <div className="py-12 flex items-center justify-center gap-2 text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                <Loader2 className="w-4 h-4 animate-spin" /> Loading list...
              </div>
            ) : filteredDirectory.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-white/10 rounded-xl text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                {searchTerm ? 'No matching contacts.' : 'No contacts found yet.'}
              </div>
            ) : (
              filteredDirectory.map((entry) => {
                const sourceLabel =
                  entry.isSubscriber && entry.isAccount
                    ? 'Bulletin · Account'
                    : entry.isSubscriber
                      ? 'Bulletin'
                      : 'Account';

                return (
                  <div
                    key={entry.email}
                    className="flex items-center justify-between gap-3 p-3.5 bg-black/50 border border-white/5 rounded-xl hover:border-white/15 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-neutral-200 truncate">{entry.email}</p>
                      <p className="text-[10px] font-mono text-neutral-500 tabular-nums mt-0.5 truncate">
                        {entry.joinedDateLabel} · {sourceLabel}
                      </p>
                    </div>

                    {entry.subscriberId && (
                      confirmDeleteId === entry.subscriberId ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={deletingId === entry.subscriberId}
                            onClick={() => handleDeleteSubscriber(entry.subscriberId!)}
                            className="px-2.5 py-1.5 bg-red-500 text-white rounded-lg text-[9px] font-mono uppercase font-bold tracking-widest hover:bg-red-600 transition-colors disabled:opacity-50"
                          >
                            {deletingId === entry.subscriberId ? '...' : 'Remove'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="p-1.5 text-neutral-400 hover:text-white"
                            aria-label="Cancel delete"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.subscriberId!)}
                          className="p-2 text-neutral-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors shrink-0"
                          aria-label={`Remove ${entry.email} from Bulletin`}
                          title="Remove from Bulletin list"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-[999] max-w-sm w-full bg-neutral-900 border border-white/10 px-6 py-4 flex items-center justify-between gap-4 shadow-2xl rounded-xl backdrop-blur-xl"
          >
            <div className="flex items-center gap-3">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
              )}
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-200">
                {toast.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-neutral-500 hover:text-white"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
