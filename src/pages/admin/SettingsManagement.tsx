import { useState, useEffect } from 'react';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Save, Video, Upload, CheckCircle2, AlertCircle, Loader2, Globe, X, Trash2, Monitor, Smartphone, Mail, Send, Plus, MessageCircle, ExternalLink, ArrowUp } from 'lucide-react';
import { uploadToCloudinary } from '../../lib/cloudinary';
import { motion, AnimatePresence } from 'motion/react';
import { fetchEmailServiceStatus, sendTestEmail, type EmailServiceStatus } from '../../lib/email';
import { useStore } from '../../context/StoreContext';
import { buildWhatsAppUrl, extractValidWhatsAppContacts, normalizeWhatsAppNumber, WhatsAppContact } from '../../lib/whatsapp';

export default function SettingsManagement() {
  const { refreshSettings } = useStore();
  const [videoUrl, setVideoUrl] = useState('');
  const [mobileVideoUrl, setMobileVideoUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [socialLinks, setSocialLinks] = useState({
    instagram: '',
    facebook: '',
    twitter: '',
    whatsapp: ''
  });
  const [whatsappNumbers, setWhatsappNumbers] = useState<WhatsAppContact[]>([]);
  const [contactEmail, setContactEmail] = useState('');
  const [automationEmail, setAutomationEmail] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'video' | 'mobileVideo' | 'logo' | null>(null);
  const [emailStatus, setEmailStatus] = useState<EmailServiceStatus | null>(null);
  const [testingEmail, setTestingEmail] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  useEffect(() => {
    async function fetchSettings() {
      try {
        const docRef = doc(db, 'settings', 'global');
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data();
          setVideoUrl(data.landingVideoUrl || '');
          setMobileVideoUrl(data.mobileLandingVideoUrl || '');
          setLogoUrl(data.logoUrl || '');
          if (data.socialLinks) {
            setSocialLinks(prev => ({ ...prev, ...data.socialLinks }));
          }
          setWhatsappNumbers(extractValidWhatsAppContacts(data.whatsappNumbers, data.socialLinks?.whatsapp));
          setContactEmail(data.contactEmail || '');
          setAutomationEmail(data.automationEmail || '');
        }
      } catch (error) {
        console.error(error);
        showToast('Failed to load settings.', 'error');
      } finally {
        setLoading(false);
      }
    }
    fetchSettings();
    fetchEmailServiceStatus().then(setEmailStatus);
  }, []);

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await sendTestEmail();
      if (res.ok) {
        showToast(`Test email sent to ${res.sentCount || 1} admin inbox(es).`, 'success');
      } else {
        showToast(res.error || 'Email service needs SMTP_USER and SMTP_PASS.', 'error');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send test email.';
      showToast(msg, 'error');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'video' | 'mobileVideo' | 'logo') => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingTarget(target);
    try {
      const url = await uploadToCloudinary(file, target === 'logo' ? 'image' : 'video');
      if (target === 'video') setVideoUrl(url);
      else if (target === 'mobileVideo') setMobileVideoUrl(url);
      else setLogoUrl(url);
      showToast(`${target === 'logo' ? 'Logo' : target === 'mobileVideo' ? 'Mobile portrait video' : 'Desktop video'} uploaded. Click Save Changes to publish.`);
    } catch (error) {
      console.error(error);
      showToast('Upload failed. Please try again.', 'error');
    } finally {
      setUploadingTarget(null);
      e.target.value = '';
    }
  };

  const addWhatsappRow = () => {
    if (whatsappNumbers.length >= 10) {
      showToast('Maximum of 10 WhatsApp numbers allowed.', 'error');
      return;
    }
    setWhatsappNumbers((prev) => [
      ...prev,
      {
        id: `wa-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label: prev.length === 0 ? 'Customer Support' : '',
        number: '',
      },
    ]);
  };

  const updateWhatsappRow = (id: string, field: 'label' | 'number', value: string) => {
    setWhatsappNumbers((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const removeWhatsappRow = (id: string) => {
    setWhatsappNumbers((prev) => prev.filter((item) => item.id !== id));
  };

  const makePrimaryWhatsapp = (id: string) => {
    setWhatsappNumbers((prev) => {
      const target = prev.find((item) => item.id === id);
      if (!target) return prev;
      return [target, ...prev.filter((item) => item.id !== id)];
    });
  };

  const handleSave = async () => {
    const nonEmptyRows = whatsappNumbers.filter((item) => item.number.trim() !== '' || item.label.trim() !== '');
    const invalidRow = nonEmptyRows.find((item) => normalizeWhatsAppNumber(item.number).length < 7);
    if (invalidRow) {
      showToast('Please enter a valid WhatsApp phone number (at least 7 digits) or remove empty rows.', 'error');
      return;
    }

    const cleanedWhatsappList = extractValidWhatsAppContacts(nonEmptyRows);
    const syncedSocialLinks = {
      ...socialLinks,
      instagram: socialLinks.instagram.trim(),
      facebook: socialLinks.facebook.trim(),
      twitter: socialLinks.twitter.trim(),
      whatsapp: cleanedWhatsappList[0]?.number || '',
    };

    setSaving(true);
    try {
      await setDoc(doc(db, 'settings', 'global'), {
        landingVideoUrl: videoUrl.trim(),
        mobileLandingVideoUrl: mobileVideoUrl.trim(),
        logoUrl: logoUrl.trim(),
        whatsappNumbers: cleanedWhatsappList,
        socialLinks: syncedSocialLinks,
        contactEmail: contactEmail.trim(),
        automationEmail: automationEmail.trim(),
        updatedAt: serverTimestamp()
      }, { merge: true });
      setWhatsappNumbers(cleanedWhatsappList);
      setSocialLinks(syncedSocialLinks);
      await refreshSettings();
      showToast('Settings updated successfully.', 'success');
    } catch (error) {
      console.error(error);
      showToast('Failed to update settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="py-24 flex items-center justify-center gap-3 font-mono text-xs uppercase tracking-widest text-neutral-400">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Loading settings...</span>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 md:space-y-10 pb-20 md:pb-8">
      <header className="space-y-2 px-1">
        <h2 className="text-2xl md:text-3xl font-display uppercase tracking-tight">System Settings</h2>
        <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest leading-relaxed max-w-lg">
          Configure global brand assets, desktop & mobile intro videos, and contact channels.
        </p>
      </header>

      <div className="bg-neutral-900 border border-white/5 p-6 md:p-8 rounded-2xl md:rounded-3xl space-y-10">
        {/* Logo Section */}
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/5 border border-white/10 rounded-xl">
              <Upload className="w-5 h-5 text-neutral-300" />
            </div>
            <div>
              <h3 className="font-display uppercase">Brand Identity</h3>
              <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">Global Logo Configuration</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 bg-black/60 border border-white/5 rounded-2xl flex flex-col items-center justify-center text-center">
              <div className="relative w-full md:w-auto">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFileUpload(e, 'logo')}
                  className="absolute inset-0 opacity-0 cursor-pointer z-10"
                  disabled={uploadingTarget !== null}
                />
                <button
                  type="button"
                  disabled={uploadingTarget !== null}
                  className="w-full md:w-auto px-8 py-3 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-[10px] uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-3 disabled:opacity-50"
                >
                  {uploadingTarget === 'logo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  {uploadingTarget === 'logo' ? 'Uploading...' : 'Browse Logo'}
                </button>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">Logo Image URL</label>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl('')}
                    className="text-[9px] font-mono uppercase tracking-widest text-red-400 hover:text-red-300 flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" /> Clear
                  </button>
                )}
              </div>
              <input
                value={logoUrl}
                onChange={(e) => setLogoUrl(e.target.value)}
                placeholder="https://..."
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 focus:border-white transition-colors outline-none font-mono text-xs"
              />
            </div>
          </div>

          {logoUrl && (
            <div className="h-44 w-full bg-black border border-white/5 rounded-2xl flex items-center justify-center p-6 relative">
              <img src={logoUrl} alt="Logo Preview" className="max-h-full object-contain" />
            </div>
          )}
        </div>

        <hr className="border-white/5" />

        {/* Intro Videos Section (Desktop Landscape + Mobile Portrait) */}
        <div className="space-y-8">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/5 border border-white/10 rounded-xl">
              <Video className="w-5 h-5 text-neutral-300" />
            </div>
            <div>
              <h3 className="font-display uppercase">Landing Intro Videos</h3>
              <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">
                Automatically plays the widescreen video on desktop and the vertical video on mobile phones
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Desktop / Landscape Video */}
            <div className="bg-black/40 border border-white/10 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Monitor className="w-4 h-4 text-neutral-300" />
                    <div>
                      <h4 className="text-xs font-mono uppercase tracking-widest text-white font-bold">Desktop (Landscape)</h4>
                      <p className="text-[9px] font-mono text-neutral-500 uppercase tracking-widest">16:9 Wide Screens</p>
                    </div>
                  </div>
                  {videoUrl && (
                    <button
                      type="button"
                      onClick={() => setVideoUrl('')}
                      className="text-[9px] font-mono uppercase tracking-widest text-red-400 hover:text-red-300 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => handleFileUpload(e, 'video')}
                    className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    disabled={uploadingTarget !== null}
                  />
                  <button
                    type="button"
                    disabled={uploadingTarget !== null}
                    className="w-full px-5 py-3 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-[10px] uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-2.5 disabled:opacity-50"
                  >
                    {uploadingTarget === 'video' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploadingTarget === 'video' ? 'Uploading Desktop Video...' : 'Upload Desktop Video'}
                  </button>
                </div>

                <div className="relative">
                  <input
                    value={videoUrl}
                    onChange={(e) => setVideoUrl(e.target.value)}
                    placeholder="Desktop video URL (https://...)"
                    className="w-full bg-black border border-white/10 rounded-xl p-3 focus:border-white transition-colors outline-none font-mono text-[11px] pr-9"
                  />
                  {videoUrl && <CheckCircle2 className="w-4 h-4 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2" />}
                </div>
              </div>

              {videoUrl ? (
                <div className="aspect-video w-full bg-black border border-white/10 rounded-xl overflow-hidden">
                  <video
                    src={videoUrl}
                    className="w-full h-full object-cover"
                    autoPlay
                    muted
                    loop
                    playsInline
                  />
                </div>
              ) : (
                <div className="aspect-video w-full bg-black/50 border border-dashed border-white/10 rounded-xl flex items-center justify-center text-[10px] font-mono uppercase tracking-widest text-neutral-600">
                  No Desktop Video Set
                </div>
              )}
            </div>

            {/* Mobile / Portrait Video */}
            <div className="bg-black/40 border border-white/10 rounded-2xl p-5 space-y-4 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Smartphone className="w-4 h-4 text-neutral-300" />
                    <div>
                      <h4 className="text-xs font-mono uppercase tracking-widest text-white font-bold">Mobile (Portrait)</h4>
                      <p className="text-[9px] font-mono text-neutral-500 uppercase tracking-widest">9:16 Vertical Phones</p>
                    </div>
                  </div>
                  {mobileVideoUrl && (
                    <button
                      type="button"
                      onClick={() => setMobileVideoUrl('')}
                      className="text-[9px] font-mono uppercase tracking-widest text-red-400 hover:text-red-300 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>

                <div className="relative">
                  <input
                    type="file"
                    accept="video/*"
                    onChange={(e) => handleFileUpload(e, 'mobileVideo')}
                    className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    disabled={uploadingTarget !== null}
                  />
                  <button
                    type="button"
                    disabled={uploadingTarget !== null}
                    className="w-full px-5 py-3 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-[10px] uppercase tracking-widest rounded-xl transition-all flex items-center justify-center gap-2.5 disabled:opacity-50"
                  >
                    {uploadingTarget === 'mobileVideo' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    {uploadingTarget === 'mobileVideo' ? 'Uploading Mobile Video...' : 'Upload Portrait Mobile Video'}
                  </button>
                </div>

                <div className="relative">
                  <input
                    value={mobileVideoUrl}
                    onChange={(e) => setMobileVideoUrl(e.target.value)}
                    placeholder="Mobile portrait video URL (https://...)"
                    className="w-full bg-black border border-white/10 rounded-xl p-3 focus:border-white transition-colors outline-none font-mono text-[11px] pr-9"
                  />
                  {mobileVideoUrl && <CheckCircle2 className="w-4 h-4 text-emerald-400 absolute right-3 top-1/2 -translate-y-1/2" />}
                </div>
              </div>

              {mobileVideoUrl ? (
                <div className="aspect-[9/16] max-h-64 mx-auto bg-black border border-white/10 rounded-xl overflow-hidden">
                  <video
                    src={mobileVideoUrl}
                    className="w-full h-full object-cover"
                    autoPlay
                    muted
                    loop
                    playsInline
                  />
                </div>
              ) : (
                <div className="aspect-[9/16] max-h-64 w-36 mx-auto bg-black/50 border border-dashed border-white/10 rounded-xl flex items-center justify-center text-center px-3 text-[9px] font-mono uppercase tracking-widest text-neutral-600">
                  No Portrait Video Set
                </div>
              )}
            </div>
          </div>
        </div>

        <hr className="border-white/5" />

        {/* Social & Contact Section */}
        <div className="space-y-6">
          <div className="flex items-center gap-4">
            <div className="p-3 bg-white/5 border border-white/10 rounded-xl">
              <Globe className="w-5 h-5 text-neutral-300" />
            </div>
            <div>
              <h3 className="font-display uppercase">Network & Support</h3>
              <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">Social links and contact info</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">Instagram URL</label>
              <input
                value={socialLinks.instagram}
                onChange={(e) => setSocialLinks({ ...socialLinks, instagram: e.target.value })}
                placeholder="https://instagram.com/..."
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 focus:border-white transition-colors outline-none font-mono text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">Facebook URL</label>
              <input
                value={socialLinks.facebook}
                onChange={(e) => setSocialLinks({ ...socialLinks, facebook: e.target.value })}
                placeholder="https://facebook.com/..."
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 focus:border-white transition-colors outline-none font-mono text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-neutral-400">Contact Email</label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="concierge@domain.com"
                className="w-full bg-black border border-white/10 rounded-xl p-3.5 focus:border-white transition-colors outline-none font-mono text-xs"
              />
            </div>
            <div className="space-y-2">
              <label className="text-[10px] font-mono uppercase tracking-widest text-blue-400">Extra Order Notification Email (Optional)</label>
              <input
                type="email"
                value={automationEmail}
                onChange={(e) => setAutomationEmail(e.target.value)}
                placeholder="orders@aurora.suite"
                className="w-full bg-black border border-blue-500/20 rounded-xl p-3.5 focus:border-blue-400 transition-colors outline-none font-mono text-xs"
              />
            </div>
          </div>

          {/* WhatsApp Contact Numbers Manager */}
          <div className="p-5 bg-black/50 border border-white/10 rounded-2xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 bg-[#25D366]/10 border border-[#25D366]/25 rounded-xl shrink-0">
                  <MessageCircle className="w-4 h-4 text-[#25D366]" />
                </div>
                <div className="space-y-1">
                  <h4 className="text-xs font-mono uppercase tracking-widest text-white font-bold">
                    WhatsApp Contact Numbers
                  </h4>
                  <p className="text-[10px] font-mono text-neutral-400 leading-relaxed">
                    Add, edit, reorder, or remove any WhatsApp numbers shown to customers across the storefront, footer, and checkout.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={addWhatsappRow}
                className="px-4 py-2.5 bg-white text-black hover:bg-neutral-200 rounded-xl font-mono text-[10px] uppercase tracking-widest font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Number</span>
              </button>
            </div>

            {whatsappNumbers.length === 0 ? (
              <div className="p-6 border border-dashed border-white/10 rounded-xl text-center space-y-2">
                <p className="text-[11px] font-mono text-neutral-400 uppercase tracking-widest">
                  No WhatsApp numbers configured
                </p>
                <p className="text-[10px] font-mono text-neutral-500">
                  Click &ldquo;Add Number&rdquo; to publish one or more WhatsApp numbers (e.g. 01012345678 or +201012345678).
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {whatsappNumbers.map((item, idx) => {
                  const normalized = normalizeWhatsAppNumber(item.number);
                  const isValid = normalized.length >= 7;
                  return (
                    <div
                      key={item.id}
                      className="p-4 bg-black/70 border border-white/10 rounded-xl space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-widest">
                        <div className="flex items-center gap-2 text-neutral-400 tabular-nums">
                          <span>#{idx + 1}</span>
                          {idx === 0 && (
                            <>
                              <span aria-hidden="true">/</span>
                              <span className="text-[#25D366] font-bold">Primary Contact</span>
                            </>
                          )}
                          {isValid && (
                            <>
                              <span aria-hidden="true">/</span>
                              <span className="text-neutral-500 lowercase">wa.me/{normalized}</span>
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => makePrimaryWhatsapp(item.id)}
                              className="text-neutral-400 hover:text-white transition-colors flex items-center gap-1 whitespace-nowrap"
                              title="Set as Primary Contact"
                            >
                              <ArrowUp className="w-3 h-3" />
                              <span>Set Primary</span>
                            </button>
                          )}
                          {isValid && (
                            <a
                              href={buildWhatsAppUrl(item.number)}
                              target="_blank"
                              rel="noreferrer"
                              className="text-[#25D366] hover:underline flex items-center gap-1 whitespace-nowrap"
                            >
                              <span>Test</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => removeWhatsappRow(item.id)}
                            className="text-red-400 hover:text-red-300 transition-colors flex items-center gap-1 whitespace-nowrap"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[9px] font-mono uppercase tracking-widest text-neutral-500">
                            Label / Department (Optional)
                          </label>
                          <input
                            value={item.label}
                            onChange={(e) => updateWhatsappRow(item.id, 'label', e.target.value)}
                            placeholder="e.g. Customer Support, Orders, Sales"
                            className="w-full bg-neutral-950 border border-white/10 rounded-lg px-3 py-2.5 focus:border-white transition-colors outline-none font-mono text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[9px] font-mono uppercase tracking-widest text-neutral-500">
                            WhatsApp Number
                          </label>
                          <input
                            type="tel"
                            value={item.number}
                            onChange={(e) => updateWhatsappRow(item.id, 'number', e.target.value)}
                            placeholder="01012345678 or +201012345678"
                            className="w-full bg-neutral-950 border border-white/10 rounded-lg px-3 py-2.5 focus:border-white transition-colors outline-none font-mono text-xs tabular-nums"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-5 bg-black/50 border border-white/10 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="p-2.5 bg-white/5 border border-white/10 rounded-xl shrink-0">
                <Mail className="w-4 h-4 text-neutral-300" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-mono uppercase tracking-widest text-white font-bold">
                    Email Automation
                  </span>
                  <span
                    className={`text-[9px] font-mono uppercase tracking-widest px-2 py-0.5 rounded-full border ${
                      emailStatus?.configured
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                    }`}
                  >
                    {emailStatus?.configured ? 'Ready' : 'Setup Needed (SMTP_USER / SMTP_PASS)'}
                  </span>
                </div>
                <p className="text-[10px] font-mono text-neutral-400 leading-relaxed">
                  Sends customer order confirmations, status updates, all-admin order alerts, and New Drop announcements.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleTestEmail}
              disabled={testingEmail}
              className="px-5 py-2.5 bg-white/10 hover:bg-white hover:text-black border border-white/15 rounded-xl font-mono text-[10px] uppercase tracking-widest font-bold transition-all flex items-center justify-center gap-2 shrink-0 disabled:opacity-50"
            >
              {testingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>{testingEmail ? 'Sending...' : 'Send Test Email'}</span>
            </button>
          </div>
        </div>

        <div className="pt-6 border-t border-white/10">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || uploadingTarget !== null}
            className="w-full md:w-auto px-10 py-3.5 bg-white text-black font-mono text-[10px] uppercase font-bold tracking-widest rounded-xl hover:bg-neutral-200 transition-colors flex items-center justify-center gap-3 disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{saving ? 'Saving...' : 'Save Changes'}</span>
          </button>
        </div>
      </div>

      {/* Toast Notification */}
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
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-200">{toast.message}</p>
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
