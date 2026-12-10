import { collection, getDocs } from 'firebase/firestore';
import { auth, db } from './firebase';
import { formatPrice } from './currency';
import type { OrderItem, OrderStatus } from '../types';

export interface EmailDispatchResult {
  ok: boolean;
  configured?: boolean;
  customerSent?: boolean;
  subscriberSent?: boolean;
  adminsSent?: boolean;
  deduped?: boolean;
  skippedSuppressed?: boolean;
  adminCount?: number;
  sentCount?: number;
  excludedCount?: number;
  error?: string;
  message?: string;
}

export interface EmailServiceStatus {
  configured: boolean;
  provider: 'gmail' | 'custom-smtp' | 'none';
  senderConfigured?: boolean;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const token = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchEmailServiceStatus(): Promise<EmailServiceStatus> {
  try {
    const res = await fetch('/api/send-email');
    if (!res.ok) return { configured: false, provider: 'none' };
    return (await res.json()) as EmailServiceStatus;
  } catch {
    return { configured: false, provider: 'none' };
  }
}

export async function sendOrderEmails(params: {
  orderId: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  items: OrderItem[];
  total: number;
  automationEmail?: string;
}): Promise<EmailDispatchResult> {
  try {
    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'order',
        orderId: params.orderId,
        customerName: params.customerName,
        email: params.email,
        phone: params.phone,
        address: params.address,
        items: params.items,
        total: params.total,
      }),
    });

    const data = (await res.json()) as EmailDispatchResult;
    if (data.ok) return data;
  } catch (err) {
    console.warn('Primary order email dispatch failed:', err);
  }

  // Optional legacy Web3Forms fallback if server SMTP is not yet configured
  const web3Key = import.meta.env.VITE_WEB3FORMS_KEY;
  if (web3Key && web3Key !== 'YOUR_ACCESS_KEY_HERE') {
    const formData = new FormData();
    formData.append('access_key', web3Key);
    formData.append('subject', `New Order from ${params.customerName} - ${formatPrice(params.total)}`);
    formData.append('from_name', 'AURORA Store');
    formData.append('Order ID', params.orderId);
    formData.append('Customer', params.customerName);
    formData.append('Email', params.email);
    formData.append('Automation Email', params.automationEmail || '');
    formData.append('Phone', params.phone);
    formData.append('Address', params.address);
    formData.append('Total', formatPrice(params.total));
    formData.append(
      'Items',
      params.items
        .map(
          (item) =>
            `${item.name} (${item.size}${item.color ? ` / ${item.color}` : ''}) x${item.quantity}`
        )
        .join('\n')
    );

    await fetch('https://api.web3forms.com/submit', {
      method: 'POST',
      body: formData,
    }).catch(console.error);
  }

  return { ok: false, configured: false };
}

export async function sendBulletinWelcomeEmail(email: string): Promise<EmailDispatchResult> {
  try {
    const res = await fetch('/api/send-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'bulletin_subscribe',
        email,
      }),
    });
    return parseApiResponse(res);
  } catch {
    return { ok: false, configured: false };
  }
}

async function parseApiResponse(res: Response): Promise<EmailDispatchResult> {
  const rawText = await res.text();
  try {
    return JSON.parse(rawText) as EmailDispatchResult;
  } catch {
    return {
      ok: false,
      configured: false,
      error:
        res.status === 404 || rawText.trim().startsWith('<')
          ? 'Email server endpoint (/api/send-email) is unavailable on this preview/host. Make sure the backend is deployed with SMTP_USER and SMTP_PASS.'
          : `Unexpected server response (${res.status}).`,
    };
  }
}

export async function sendOrderStatusEmail(params: {
  orderId: string;
  customerName: string;
  email: string;
  status: OrderStatus;
  total?: number;
}): Promise<EmailDispatchResult> {
  if (!params.email || !params.email.includes('@')) {
    return { ok: false, error: 'Customer email missing.' };
  }
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'order_status',
      ...params,
    }),
  });
  return parseApiResponse(res);
}

async function collectAdminAudienceEmails(
  includeAccounts: boolean,
  includeOrders: boolean
): Promise<string[]> {
  const tasks: Array<Promise<import('firebase/firestore').QuerySnapshot>> = [
    getDocs(collection(db, 'subscribers')),
  ];
  if (includeAccounts) tasks.push(getDocs(collection(db, 'users')));
  if (includeOrders) tasks.push(getDocs(collection(db, 'orders')));

  const [results, suppressedResult] = await Promise.all([
    Promise.allSettled(tasks),
    getDocs(collection(db, 'suppressed_emails')).catch(() => null),
  ]);

  const suppressed = new Set<string>();
  if (suppressedResult) {
    suppressedResult.docs.forEach((docSnap) => {
      const raw = docSnap.data()?.email;
      if (typeof raw === 'string') {
        const cleaned = raw.trim().toLowerCase();
        if (cleaned) suppressed.add(cleaned);
      }
    });
  }

  const emails = new Set<string>();

  for (const res of results) {
    if (res.status !== 'fulfilled') continue;
    res.value.docs.forEach((docSnap) => {
      const raw = docSnap.data()?.email;
      if (typeof raw === 'string') {
        const cleaned = raw.trim().toLowerCase();
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned) && !suppressed.has(cleaned)) {
          emails.add(cleaned);
        }
      }
    });
  }

  return Array.from(emails);
}

export async function sendNewDropEmail(product: {
  id: string;
  name: string;
  price: number;
  originalPrice?: number | null;
  category: string;
  description?: string;
  image?: string;
}): Promise<EmailDispatchResult> {
  const [headers, recipients] = await Promise.all([
    getAdminAuthHeaders(),
    collectAdminAudienceEmails(true, true),
  ]);
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'new_drop',
      product,
      recipients,
    }),
  });
  return parseApiResponse(res);
}

export async function sendBulletinBroadcastEmail(params: {
  audience: 'subscribers' | 'all';
  subject: string;
  headline: string;
  message: string;
  image?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): Promise<EmailDispatchResult> {
  const includeAccounts = params.audience === 'all';
  const [headers, recipients] = await Promise.all([
    getAdminAuthHeaders(),
    collectAdminAudienceEmails(includeAccounts, false),
  ]);
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      type: 'bulletin_broadcast',
      ...params,
      recipients,
    }),
  });
  return parseApiResponse(res);
}

export async function sendTestEmail(): Promise<EmailDispatchResult> {
  const headers = await getAdminAuthHeaders();
  const res = await fetch('/api/send-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({ type: 'test' }),
  });
  return parseApiResponse(res);
}
