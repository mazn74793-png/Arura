import crypto from 'node:crypto';
import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';

const SUPER_ADMIN_EMAIL = 'motaem23y@gmail.com';
const DEFAULT_STORE_URL = 'https://arura-two.vercel.app';
const DEFAULT_PROJECT_ID = 'gen-lang-client-0718498234';
const DEFAULT_DATABASE_ID = 'ai-studio-9b258689-ba6a-4f1c-8b1b-874b0ddcab95';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface FirebaseIds {
  projectId: string;
  firestoreDatabaseId: string;
}

export interface OrderEmailItem {
  productId?: string;
  name: string;
  price: number;
  size: string;
  color?: string;
  quantity: number;
  image?: string;
}

export interface OrderEmailPayload {
  type: 'order';
  orderId: string;
  customerName: string;
  email: string;
  phone: string;
  address: string;
  items: OrderEmailItem[];
  total: number;
}

export interface OrderStatusPayload {
  type: 'order_status';
  orderId: string;
  customerName: string;
  email: string;
  status: 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  total?: number;
}

export interface NewDropPayload {
  type: 'new_drop';
  product: {
    id: string;
    name: string;
    price: number;
    originalPrice?: number | null;
    category: string;
    description?: string;
    image?: string;
  };
  recipients?: string[];
}

export interface TestEmailPayload {
  type: 'test';
}

export interface BulletinSubscribePayload {
  type: 'bulletin_subscribe';
  email: string;
}

export interface BulletinBroadcastPayload {
  type: 'bulletin_broadcast';
  audience?: 'subscribers' | 'all';
  subject: string;
  headline: string;
  message: string;
  image?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  recipients?: string[];
}

export type EmailRequestPayload =
  | OrderEmailPayload
  | OrderStatusPayload
  | NewDropPayload
  | TestEmailPayload
  | BulletinSubscribePayload
  | BulletinBroadcastPayload;

export interface ServiceResponse {
  status: number;
  body: Record<string, unknown>;
}

interface GlobalSettings {
  adminEmails: string[];
  automationEmail: string;
  contactEmail: string;
  whatsapp: string;
  logoUrl: string;
}

interface VercelIncomingMessage extends IncomingMessage {
  body?: unknown;
}

let cachedFirebaseIds: FirebaseIds | null = null;
let cachedCerts: { keys: Record<string, string>; expiresAt: number } | null = null;
const recentWelcomeEmails = new Map<string, number>();
const WELCOME_COOLDOWN_MS = 10 * 60 * 1000;
const recentNewDrops = new Map<string, number>();
const NEW_DROP_COOLDOWN_MS = 2 * 60 * 1000;
const recentBroadcasts = new Map<string, number>();
const BROADCAST_COOLDOWN_MS = 60 * 1000;

function getFirebaseIds(): FirebaseIds {
  if (cachedFirebaseIds) return cachedFirebaseIds;

  const candidatePaths = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    try {
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<FirebaseIds>;
        if (parsed.projectId && parsed.firestoreDatabaseId) {
          cachedFirebaseIds = {
            projectId: parsed.projectId,
            firestoreDatabaseId: parsed.firestoreDatabaseId,
          };
          return cachedFirebaseIds;
        }
      }
    } catch {
      // Fallback below
    }
  }

  cachedFirebaseIds = {
    projectId: process.env.FIREBASE_PROJECT_ID || DEFAULT_PROJECT_ID,
    firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || DEFAULT_DATABASE_ID,
  };
  return cachedFirebaseIds;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(url: unknown, fallback = ''): string {
  if (typeof url !== 'string') return fallback;
  const trimmed = url.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function isValidEmail(email: unknown): email is string {
  if (typeof email !== 'string') return false;
  const clean = email.trim();
  if (clean.length < 5 || clean.length > 160) return false;
  if (/[\r\n\s]/.test(clean)) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);
}

function deduplicateEmails(emails: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of emails) {
    if (!isValidEmail(raw)) continue;
    const lower = raw.trim().toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      result.push(lower);
    }
  }
  return result;
}

function formatEgp(amount: number): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  return `EGP ${safeAmount.toLocaleString('en-US')}`;
}

function getStoreUrl(originHeader?: string): string {
  const safeOrigin = safeHttpUrl(originHeader);
  if (safeOrigin && !safeOrigin.includes('localhost') && !safeOrigin.includes('127.0.0.1')) {
    return safeOrigin.replace(/\/$/, '');
  }
  return DEFAULT_STORE_URL;
}

function getPublicAssetBaseUrl(storeUrl: string): string {
  const lower = storeUrl.toLowerCase();
  if (
    lower.startsWith('https://') &&
    !lower.includes('localhost') &&
    !lower.includes('127.0.0.1') &&
    !lower.includes('.run.app') &&
    !lower.includes('.aistudio') &&
    !lower.includes('googleusercontent') &&
    !lower.includes('webcontainer')
  ) {
    return storeUrl.replace(/\/$/, '');
  }
  return DEFAULT_STORE_URL;
}

function resolveEmailImageUrl(rawUrl: unknown, assetBaseUrl: string, fallback = ''): string {
  if (typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/')) {
    return safeHttpUrl(`${assetBaseUrl}${trimmed}`, fallback);
  }
  return safeHttpUrl(trimmed, fallback);
}

function resolveReplyToEmail(contactEmail: string, smtpUser: string): string {
  const trimmed = contactEmail.trim().toLowerCase();
  if (isValidEmail(trimmed) && trimmed !== 'concierge@aurora.studio') {
    return trimmed;
  }
  return smtpUser;
}

function getSmtpConfig() {
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').replace(/\s+/g, '').trim();
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || '465') || 465;
  const fromName = sanitizeHeaderValue(process.env.SMTP_FROM_NAME || 'Aurora Brand');
  return { user, pass, host, port, fromName };
}

export function getEmailStatus() {
  const { user, pass, host } = getSmtpConfig();
  const configured = Boolean(user && pass);
  const provider = !configured ? 'none' : host.includes('gmail') ? 'gmail' : 'custom-smtp';
  return { configured, provider, senderConfigured: Boolean(user) };
}

function createTransporter() {
  const { user, pass, host, port } = getSmtpConfig();
  if (!user || !pass) return null;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

function extractStringField(field: Record<string, unknown> | undefined): string {
  if (!field) return '';
  return typeof field.stringValue === 'string' ? field.stringValue : '';
}

function extractStringArrayField(field: Record<string, unknown> | undefined): string[] {
  if (!field) return [];
  const arrayValue = field.arrayValue as { values?: Array<Record<string, unknown>> } | undefined;
  if (!arrayValue || !Array.isArray(arrayValue.values)) return [];
  return arrayValue.values
    .map((v) => (typeof v.stringValue === 'string' ? v.stringValue : ''))
    .filter(Boolean);
}

async function fetchGlobalSettings(): Promise<GlobalSettings> {
  const fallback: GlobalSettings = {
    adminEmails: [],
    automationEmail: '',
    contactEmail: 'concierge@aurora.studio',
    whatsapp: '',
    logoUrl: '',
  };

  try {
    const cfg = getFirebaseIds();
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/settings/global`;
    const res = await fetch(url);
    if (!res.ok) return fallback;
    const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
    const fields = doc.fields || {};
    const socialMap =
      (fields.socialLinks?.mapValue as { fields?: Record<string, Record<string, unknown>> } | undefined)
        ?.fields || {};

    const whatsappArray = (
      fields.whatsappNumbers?.arrayValue as {
        values?: Array<{ mapValue?: { fields?: Record<string, Record<string, unknown>> } }>;
      } | undefined
    )?.values;
    const firstListWhatsapp = whatsappArray?.[0]?.mapValue?.fields
      ? extractStringField(whatsappArray[0].mapValue.fields.number)
      : '';

    return {
      adminEmails: extractStringArrayField(fields.adminEmails),
      automationEmail: extractStringField(fields.automationEmail),
      contactEmail: extractStringField(fields.contactEmail) || fallback.contactEmail,
      whatsapp: extractStringField(socialMap.whatsapp) || firstListWhatsapp,
      logoUrl: extractStringField(fields.logoUrl),
    };
  } catch (err) {
    console.error('Failed to read global settings for email:', err);
    return fallback;
  }
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && cachedCerts.expiresAt > now) {
    return cachedCerts.keys;
  }

  const res = await fetch(GOOGLE_CERTS_URL);
  if (!res.ok) {
    throw new Error('Failed to load Google public certificates.');
  }
  const keys = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedCerts = { keys, expiresAt: now + maxAgeMs };
  return keys;
}

async function verifyFirebaseIdToken(idToken: string, projectId: string): Promise<{ uid: string; email: string; emailVerified: boolean } | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  try {
    header = JSON.parse(decodeBase64Url(headerB64).toString('utf8'));
    payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.exp !== 'number' ||
    payload.exp <= nowSec ||
    typeof payload.iat !== 'number' ||
    payload.iat > nowSec + 300
  ) {
    return null;
  }

  let certs = await fetchGooglePublicCerts();
  let certPem = certs[header.kid];
  if (!certPem) {
    cachedCerts = null;
    certs = await fetchGooglePublicCerts();
    certPem = certs[header.kid];
  }
  if (!certPem) return null;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureValid = verifier.verify(certPem, decodeBase64Url(sigB64));
  if (!signatureValid) return null;

  if (!payload.email) return null;
  return {
    uid: payload.sub,
    email: payload.email.trim().toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

async function verifyAdminCaller(
  authHeader: string | undefined,
  settings: GlobalSettings
): Promise<{ ok: true; email: string; idToken: string } | { ok: false; status: number; error: string }> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, status: 401, error: 'Missing authorization token.' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 4096) {
    return { ok: false, status: 401, error: 'Invalid authorization token.' };
  }

  const cfg = getFirebaseIds();
  const decoded = await verifyFirebaseIdToken(idToken, cfg.projectId);
  if (!decoded || !decoded.emailVerified) {
    return { ok: false, status: 401, error: 'Invalid or expired admin session.' };
  }

  const callerEmail = decoded.email;
  const inSettingsAdmins = settings.adminEmails.some((e) => e.trim().toLowerCase() === callerEmail);
  let isAdminRole = callerEmail === SUPER_ADMIN_EMAIL || inSettingsAdmins;

  if (!isAdminRole) {
    const userDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents/users/${encodeURIComponent(decoded.uid)}`;
    const userRes = await fetch(userDocUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (userRes.ok) {
      const userDoc = (await userRes.json()) as { fields?: Record<string, Record<string, unknown>> };
      if (extractStringField(userDoc.fields?.role) === 'admin') {
        isAdminRole = true;
      }
    }
  }

  if (!isAdminRole) {
    return { ok: false, status: 403, error: 'Admin permissions required.' };
  }

  return { ok: true, email: callerEmail, idToken };
}

async function listCollectionEmails(
  collectionName: 'subscribers' | 'users' | 'orders' | 'suppressed_emails',
  idToken: string
): Promise<string[]> {
  const cfg = getFirebaseIds();
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(cfg.projectId)}/databases/${encodeURIComponent(cfg.firestoreDatabaseId)}/documents:runQuery`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${idToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: collectionName }],
          select: { fields: [{ fieldPath: 'email' }] },
          limit: 1000,
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`Firestore runQuery failed for ${collectionName} (${res.status}):`, errText.slice(0, 300));
      return [];
    }

    const rows = (await res.json()) as Array<{
      document?: { fields?: Record<string, Record<string, unknown>> };
    }>;
    const emails: string[] = [];
    for (const row of rows) {
      const email = extractStringField(row.document?.fields?.email);
      if (isValidEmail(email)) emails.push(email);
    }
    return emails;
  } catch (err) {
    console.error(`Firestore runQuery error for ${collectionName}:`, err);
    return [];
  }
}

function wrapEmailLayout(
  title: string,
  badge: string,
  preheader: string,
  bodyHtml: string,
  storeUrl: string,
  contactEmail: string,
  logoUrl: string,
  footerNote?: string
): string {
  const safeStore = escapeHtml(storeUrl);
  const safeContact = escapeHtml(contactEmail);
  const safeLogo = escapeHtml(logoUrl);
  const safePreheader = escapeHtml(preheader);
  const extraFooter = footerNote
    ? `<p style="margin:0 0 10px 0;font-size:11px;color:#71717a;">${escapeHtml(footerNote)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f4f5;color:#18181b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${safePreheader}</div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f4f5;padding:28px 14px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden;">
            <tr>
              <td style="padding:20px 28px;background-color:#0a0a0a;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="vertical-align:middle;">
                      <a href="${safeStore}" style="text-decoration:none;color:#ffffff;display:inline-block;">
                        <table role="presentation" cellspacing="0" cellpadding="0">
                          <tr>
                            <td style="vertical-align:middle;padding-right:12px;">
                              <img src="${safeLogo}" alt="Aurora Brand Logo" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:999px;object-fit:cover;border:1px solid #3f3f46;background-color:#18181b;" />
                            </td>
                            <td style="vertical-align:middle;">
                              <div style="font-size:18px;font-weight:800;letter-spacing:0.06em;color:#ffffff;line-height:1.1;">AURORA</div>
                              <div style="font-size:10px;letter-spacing:0.18em;color:#a1a1aa;text-transform:uppercase;margin-top:2px;">Minimalist Streetwear</div>
                            </td>
                          </tr>
                        </table>
                      </a>
                    </td>
                    <td align="right" style="vertical-align:middle;font-size:11px;font-family:monospace;letter-spacing:0.12em;text-transform:uppercase;color:#d4d4d8;">${escapeHtml(badge)}</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:28px;">
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td style="padding:20px 28px;border-top:1px solid #e4e4e7;background-color:#fafafa;font-size:12px;color:#52525b;line-height:1.6;">
                ${extraFooter}
                <p style="margin:0 0 6px 0;font-weight:600;color:#18181b;">Aurora Brand</p>
                <p style="margin:0;">
                  Store: <a href="${safeStore}" style="color:#18181b;text-decoration:underline;">${safeStore}</a>
                  &nbsp;|&nbsp;
                  Support: <a href="mailto:${safeContact}" style="color:#18181b;text-decoration:underline;">${safeContact}</a>
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildItemsTableHtml(items: OrderEmailItem[], assetBaseUrl: string): string {
  return items
    .map((item) => {
      const safeName = escapeHtml(item.name);
      const safeSize = escapeHtml(item.size);
      const safeColor = item.color ? ` / ${escapeHtml(item.color)}` : '';
      const qty = Math.max(1, Number(item.quantity) || 1);
      const price = formatEgp(Number(item.price) * qty);
      const imgUrl = resolveEmailImageUrl(item.image, assetBaseUrl);
      const imgCell = imgUrl
        ? `<img src="${escapeHtml(imgUrl)}" alt="${safeName}" width="56" height="72" style="display:block;width:56px;height:72px;object-fit:cover;border-radius:8px;border:1px solid #e4e4e7;" />`
        : `<div style="width:56px;height:72px;background:#f4f4f5;border-radius:8px;border:1px solid #e4e4e7;"></div>`;

      return `<tr>
        <td style="padding:12px 0;border-bottom:1px solid #e4e4e7;width:68px;vertical-align:top;">${imgCell}</td>
        <td style="padding:12px 12px;border-bottom:1px solid #e4e4e7;vertical-align:top;">
          <div style="font-size:14px;font-weight:600;color:#18181b;">${safeName}</div>
          <div style="font-size:12px;color:#71717a;margin-top:4px;">Size ${safeSize}${safeColor} · Qty ${qty}</div>
        </td>
        <td align="right" style="padding:12px 0;border-bottom:1px solid #e4e4e7;vertical-align:top;font-family:monospace;font-size:13px;font-weight:600;color:#18181b;white-space:nowrap;">${escapeHtml(price)}</td>
      </tr>`;
    })
    .join('');
}

function buildItemsPlainText(items: OrderEmailItem[]): string {
  return items
    .map((item) => {
      const qty = Math.max(1, Number(item.quantity) || 1);
      const color = item.color ? ` / ${item.color}` : '';
      return `- ${item.name} (Size ${item.size}${color}, Qty ${qty}): ${formatEgp(Number(item.price) * qty)}`;
    })
    .join('\n');
}

function buildCustomerOrderEmail(
  payload: OrderEmailPayload,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const shortId = payload.orderId.slice(-6).toUpperCase();
  const safeName = escapeHtml(payload.customerName);
  const safePhone = escapeHtml(payload.phone);
  const safeAddress = escapeHtml(payload.address);
  const totalFormatted = escapeHtml(formatEgp(payload.total));
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const whatsappClean = settings.whatsapp.replace(/[^0-9]/g, '');
  const whatsappBtn = whatsappClean
    ? `<a href="https://wa.me/${escapeHtml(whatsappClean)}?text=${encodeURIComponent(`Hello Aurora Support, checking on my order #${shortId}`)}" style="display:inline-block;padding:12px 20px;background-color:#16a34a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;margin-right:10px;margin-bottom:8px;">WhatsApp Support</a>`
    : '';

  const bodyHtml = `
    <h1 style="margin:0 0 10px 0;font-size:22px;font-weight:700;color:#18181b;">Order #${escapeHtml(shortId)} Confirmed</h1>
    <p style="margin:0 0 8px 0;font-size:14px;color:#3f3f46;line-height:1.6;">Thank you, ${safeName}. Your Aurora order has been received and is pending confirmation.</p>
    <p style="margin:0 0 22px 0;font-size:14px;color:#52525b;direction:rtl;text-align:right;line-height:1.6;">تم استلام طلبك بنجاح (#${escapeHtml(shortId)}) وسنتواصل معك قريباً لتأكيد الشحن والتوصيل.</p>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:22px;">
      ${buildItemsTableHtml(payload.items, assetBaseUrl)}
      <tr>
        <td colspan="2" style="padding:14px 0 0 0;font-size:13px;font-weight:600;color:#52525b;">Total</td>
        <td align="right" style="padding:14px 0 0 0;font-size:17px;font-weight:700;font-family:monospace;color:#18181b;">${totalFormatted}</td>
      </tr>
    </table>

    <div style="background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:10px;padding:16px 18px;margin-bottom:22px;">
      <div style="font-size:11px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;margin-bottom:8px;">Delivery Details</div>
      <div style="font-size:13px;color:#27272a;line-height:1.6;">
        <strong>Phone:</strong> ${safePhone}<br />
        <strong>Address:</strong> ${safeAddress}
      </div>
    </div>

    <div>
      ${whatsappBtn}
      <a href="${escapeHtml(storeUrl)}/shop" style="display:inline-block;padding:12px 20px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">Visit Aurora Store</a>
    </div>
  `;

  const text = [
    `Aurora Brand - Order #${shortId} Confirmed`,
    '',
    `Thank you, ${payload.customerName}. Your order has been received and is pending confirmation.`,
    `تم استلام طلبك بنجاح (#${shortId}) وسنتواصل معك قريباً لتأكيد الشحن والتوصيل.`,
    '',
    'Order Items:',
    buildItemsPlainText(payload.items),
    `Total: ${formatEgp(payload.total)}`,
    '',
    `Phone: ${payload.phone}`,
    `Address: ${payload.address}`,
    '',
    `Store: ${storeUrl}`,
    `Support: ${replyEmail}`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue(`Order #${shortId} Confirmed — Aurora Brand`),
    html: wrapEmailLayout(
      `Order #${shortId} Confirmed`,
      `Order #${shortId}`,
      `Your Aurora order #${shortId} (${formatEgp(payload.total)}) has been received.`,
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl
    ),
    text,
  };
}

function buildAdminOrderEmail(
  payload: OrderEmailPayload,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const shortId = payload.orderId.slice(-6).toUpperCase();
  const safeName = escapeHtml(payload.customerName);
  const safeEmail = escapeHtml(payload.email);
  const safePhone = escapeHtml(payload.phone);
  const safeAddress = escapeHtml(payload.address);
  const totalFormatted = escapeHtml(formatEgp(payload.total));
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);

  const bodyHtml = `
    <h1 style="margin:0 0 8px 0;font-size:22px;font-weight:700;color:#18181b;">New Order #${escapeHtml(shortId)} · ${totalFormatted}</h1>
    <p style="margin:0 0 20px 0;font-size:14px;color:#52525b;">A customer placed a new order on Aurora Brand.</p>

    <div style="background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:10px;padding:16px 18px;margin-bottom:22px;">
      <div style="font-size:11px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;margin-bottom:8px;">Customer Information</div>
      <div style="font-size:13px;color:#27272a;line-height:1.8;">
        <strong>Name:</strong> ${safeName}<br />
        <strong>Phone:</strong> <a href="tel:${safePhone}" style="color:#18181b;">${safePhone}</a><br />
        <strong>Email:</strong> <a href="mailto:${safeEmail}" style="color:#18181b;">${safeEmail}</a><br />
        <strong>Address:</strong> ${safeAddress}
      </div>
    </div>

    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:22px;">
      ${buildItemsTableHtml(payload.items, assetBaseUrl)}
      <tr>
        <td colspan="2" style="padding:14px 0 0 0;font-size:13px;font-weight:600;color:#52525b;">Order Total</td>
        <td align="right" style="padding:14px 0 0 0;font-size:17px;font-weight:700;font-family:monospace;color:#15803d;">${totalFormatted}</td>
      </tr>
    </table>

    <a href="${escapeHtml(storeUrl)}/admin/orders" style="display:inline-block;padding:12px 22px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">Open Admin Orders</a>
  `;

  const text = [
    `New Order #${shortId} - ${formatEgp(payload.total)}`,
    '',
    `Customer: ${payload.customerName}`,
    `Phone: ${payload.phone}`,
    `Email: ${payload.email}`,
    `Address: ${payload.address}`,
    '',
    'Items:',
    buildItemsPlainText(payload.items),
    `Order Total: ${formatEgp(payload.total)}`,
    '',
    `Manage Order: ${storeUrl}/admin/orders`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue(`New Order #${shortId} (${formatEgp(payload.total)}) — ${payload.customerName}`),
    html: wrapEmailLayout(
      `New Order #${shortId}`,
      'New Order',
      `New order #${shortId} from ${payload.customerName} (${formatEgp(payload.total)}).`,
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl
    ),
    text,
  };
}

function buildOrderStatusEmail(
  payload: OrderStatusPayload,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const shortId = payload.orderId.slice(-6).toUpperCase();
  const customerName = payload.customerName || 'Valued Client';
  const safeName = escapeHtml(customerName);
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);

  const statusCopy: Record<OrderStatusPayload['status'], { label: string; title: string; en: string; ar: string }> = {
    pending: {
      label: 'Pending',
      title: 'Order Pending Review',
      en: 'Your order is currently waiting for confirmation.',
      ar: 'طلبك قيد المراجعة وسيتم تأكيده قريباً.',
    },
    confirmed: {
      label: 'Confirmed',
      title: 'Order Confirmed',
      en: 'Your Aurora order has been confirmed and is being prepared.',
      ar: 'تم تأكيد طلبك بنجاح وجاري تجهيزه للشحن.',
    },
    shipped: {
      label: 'Shipped',
      title: 'Order On The Way',
      en: 'Your Aurora package has been shipped and is heading to your address.',
      ar: 'تم شحن طلبك وهو الآن في الطريق إليك.',
    },
    delivered: {
      label: 'Delivered',
      title: 'Order Delivered',
      en: 'Your Aurora order has been marked as delivered. Enjoy your piece.',
      ar: 'تم تسليم طلبك بنجاح. نتمنى لك تجربة رائعة مع أورورا.',
    },
    cancelled: {
      label: 'Cancelled',
      title: 'Order Cancelled',
      en: 'Your order has been cancelled. Reach out to us if you need any help.',
      ar: 'تم إلغاء الطلب. لو لديك أي استفسار تواصل معنا في أي وقت.',
    },
  };

  const copy = statusCopy[payload.status];
  const whatsappClean = settings.whatsapp.replace(/[^0-9]/g, '');
  const whatsappBtn = whatsappClean
    ? `<a href="https://wa.me/${escapeHtml(whatsappClean)}?text=${encodeURIComponent(`Hello Aurora Support, question about order #${shortId}`)}" style="display:inline-block;padding:12px 20px;background-color:#16a34a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;margin-right:10px;margin-bottom:8px;">WhatsApp Support</a>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;">Status: ${escapeHtml(copy.label)}</p>
    <h1 style="margin:0 0 12px 0;font-size:22px;font-weight:700;color:#18181b;">${escapeHtml(copy.title)} · #${escapeHtml(shortId)}</h1>
    <p style="margin:0 0 8px 0;font-size:14px;color:#3f3f46;line-height:1.6;">Hello ${safeName}, ${escapeHtml(copy.en)}</p>
    <p style="margin:0 0 20px 0;font-size:14px;color:#52525b;direction:rtl;text-align:right;line-height:1.6;">${escapeHtml(copy.ar)}</p>
    ${typeof payload.total === 'number' ? `<p style="margin:0 0 22px 0;font-size:13px;font-family:monospace;color:#52525b;">Order Total: <strong style="color:#18181b;">${escapeHtml(formatEgp(payload.total))}</strong></p>` : ''}
    <div>
      ${whatsappBtn}
      <a href="${escapeHtml(storeUrl)}/profile" style="display:inline-block;padding:12px 20px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">View Order History</a>
    </div>
  `;

  const text = [
    `Aurora Brand - Order #${shortId}: ${copy.title}`,
    '',
    `Hello ${customerName}, ${copy.en}`,
    copy.ar,
    typeof payload.total === 'number' ? `Order Total: ${formatEgp(payload.total)}` : '',
    '',
    `View Order History: ${storeUrl}/profile`,
    `Support: ${replyEmail}`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    subject: sanitizeHeaderValue(`Order #${shortId} Update: ${copy.title} — Aurora Brand`),
    html: wrapEmailLayout(
      `Order #${shortId} ${copy.label}`,
      `Order #${shortId}`,
      `${copy.title} for your Aurora order #${shortId}.`,
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl
    ),
    text,
  };
}

function buildNewDropEmail(
  payload: NewDropPayload,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const { product } = payload;
  const safeName = escapeHtml(product.name);
  const safeCategory = escapeHtml(product.category);
  const desc = product.description || 'Limited architectural streetwear release now available at Aurora Brand.';
  const safeDesc = escapeHtml(desc);
  const safeProductUrl = `${escapeHtml(storeUrl)}/product/${encodeURIComponent(product.id)}`;
  const imgUrl = resolveEmailImageUrl(product.image, assetBaseUrl);
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const priceText = escapeHtml(formatEgp(product.price));
  const oldPriceHtml =
    typeof product.originalPrice === 'number' && product.originalPrice > product.price
      ? `<span style="font-size:14px;color:#71717a;text-decoration:line-through;margin-left:10px;">${escapeHtml(formatEgp(product.originalPrice))}</span>`
      : '';

  const imageBlock = imgUrl
    ? `<a href="${safeProductUrl}" style="display:block;margin-bottom:20px;border-radius:10px;overflow:hidden;border:1px solid #e4e4e7;">
        <img src="${escapeHtml(imgUrl)}" alt="${safeName}" style="display:block;width:100%;max-height:420px;object-fit:cover;" />
      </a>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;">New Arrival · ${safeCategory}</p>
    <h1 style="margin:0 0 10px 0;font-size:24px;font-weight:700;color:#18181b;">${safeName}</h1>
    <p style="margin:0 0 18px 0;font-size:14px;color:#52525b;direction:rtl;text-align:right;line-height:1.6;">قطعة جديدة متاحة الآن في متجر أورورا — اطلبها قبل نفاد الكمية.</p>
    ${imageBlock}
    <p style="margin:0 0 16px 0;font-size:14px;color:#3f3f46;line-height:1.6;">${safeDesc}</p>
    <div style="margin:0 0 22px 0;font-size:19px;font-weight:700;font-family:monospace;color:#18181b;">
      ${priceText}${oldPriceHtml}
    </div>
    <a href="${safeProductUrl}" style="display:inline-block;padding:12px 24px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">View Piece</a>
  `;

  const text = [
    `Aurora Brand - New Arrival: ${product.name}`,
    `Category: ${product.category}`,
    `Price: ${formatEgp(product.price)}`,
    '',
    desc,
    'قطعة جديدة متاحة الآن في متجر أورورا — اطلبها قبل نفاد الكمية.',
    '',
    `View Piece: ${storeUrl}/product/${encodeURIComponent(product.id)}`,
    `To unsubscribe, reply to ${replyEmail} with subject "Unsubscribe".`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue(`New Arrival: ${product.name} — Aurora Brand`),
    html: wrapEmailLayout(
      `New Arrival: ${product.name}`,
      'New Arrival',
      `${product.name} is now available at Aurora Brand for ${formatEgp(product.price)}.`,
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl,
      `You received this update because you subscribed or ordered from Aurora Brand. Reply to ${replyEmail} with "Unsubscribe" to opt out.`
    ),
    text,
  };
}

function buildTestEmail(
  recipients: string[],
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const showcaseImageUrl = resolveEmailImageUrl(
    settings.logoUrl || '/assets/aistudio/ze1ck8ohlzvjey794k7h_1c57d93f.jpg',
    assetBaseUrl,
    `${assetBaseUrl}/assets/aistudio/ze1ck8ohlzvjey794k7h_1c57d93f.jpg`
  );

  const bodyHtml = `
    <h1 style="margin:0 0 10px 0;font-size:22px;font-weight:700;color:#18181b;">Email Notifications Verified</h1>
    <p style="margin:0 0 8px 0;font-size:14px;color:#3f3f46;line-height:1.6;">Your Aurora Brand notification service is active and properly formatting brand images, order alerts, and customer updates.</p>
    <p style="margin:0 0 20px 0;font-size:14px;color:#52525b;direction:rtl;text-align:right;line-height:1.6;">خدمة إرسال الإيميلات تعمل الآن بالصور الرسمية وتنسيق المتجر.</p>

    <div style="margin-bottom:20px;border:1px solid #e4e4e7;border-radius:10px;overflow:hidden;background-color:#0a0a0a;">
      <img src="${escapeHtml(showcaseImageUrl)}" alt="Aurora Brand" style="display:block;width:100%;max-height:260px;object-fit:contain;background-color:#0a0a0a;" />
    </div>

    <div style="background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:10px;padding:14px 16px;font-size:12px;font-family:monospace;color:#3f3f46;">
      Admin notification list (${recipients.length}): ${escapeHtml(recipients.join(', '))}
    </div>
  `;

  const text = [
    'Aurora Brand - Email Notifications Verified',
    '',
    'Your Aurora Brand notification service is active and properly formatting brand images, order alerts, and customer updates.',
    'خدمة إرسال الإيميلات تعمل الآن بالصور الرسمية وتنسيق المتجر.',
    '',
    `Admin recipients (${recipients.length}): ${recipients.join(', ')}`,
    `Store: ${storeUrl}`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue('Aurora Brand — Email Notifications Verified'),
    html: wrapEmailLayout(
      'Email Notifications Verified',
      'Verified',
      'Your Aurora Brand email notifications and brand logo preview are active.',
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl
    ),
    text,
  };
}

function resolveStoreActionUrl(rawUrl: unknown, storeUrl: string): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return `${storeUrl}/shop`;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return safeHttpUrl(`${storeUrl}${trimmed}`, `${storeUrl}/shop`);
  }
  return safeHttpUrl(trimmed, `${storeUrl}/shop`);
}

function buildBulletinWelcomeEmail(
  subscriberEmail: string,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const safeShopUrl = escapeHtml(`${storeUrl}/shop`);

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-family:monospace;text-transform:uppercase;letter-spacing:0.14em;color:#71717a;">Priority Access Confirmed</p>
    <h1 style="margin:0 0 12px 0;font-size:24px;font-weight:700;color:#18181b;">Welcome to The Aurora Bulletin</h1>
    <p style="margin:0 0 10px 0;font-size:14px;color:#3f3f46;line-height:1.65;">
      You are officially on the Aurora Brand priority list (<strong>${escapeHtml(subscriberEmail)}</strong>). You will be among the first to know before upcoming drops, restocks, and limited architectural releases go live.
    </p>
    <p style="margin:0 0 22px 0;font-size:14px;color:#52525b;direction:rtl;text-align:right;line-height:1.7;">
      تم تسجيلك بنجاح في نشرة أورورا — سيصلك إشعار مبكر عند نزول أي كولكشن جديد أو إصدارات محدودة قبل الجميع.
    </p>

    <div style="background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:10px;padding:16px 18px;margin-bottom:22px;">
      <div style="font-size:11px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;margin-bottom:6px;">Member Benefits</div>
      <div style="font-size:13px;color:#27272a;line-height:1.7;">
        • Early notice on limited drops &amp; restocks<br />
        • Direct release links sent straight to your inbox<br />
        • Seasonal archive &amp; private collection previews
      </div>
    </div>

    <a href="${safeShopUrl}" style="display:inline-block;padding:12px 24px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">Explore Collection</a>
  `;

  const text = [
    'Aurora Brand - Welcome to The Aurora Bulletin',
    '',
    `Your email (${subscriberEmail}) is now confirmed for priority access to upcoming drops and limited releases.`,
    'تم تسجيلك بنجاح في نشرة أورورا — سيصلك إشعار مبكر عند نزول أي كولكشن جديد أو إصدارات محدودة.',
    '',
    `Explore Collection: ${storeUrl}/shop`,
    `To unsubscribe, reply to ${replyEmail} with subject "Unsubscribe".`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue('Welcome to The Aurora Bulletin — Aurora Brand'),
    html: wrapEmailLayout(
      'Welcome to The Aurora Bulletin',
      'Bulletin',
      'Priority access to upcoming Aurora Brand drops and limited releases is now active.',
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl,
      `You received this confirmation because you joined The Aurora Bulletin on Aurora Brand. Reply to ${replyEmail} with "Unsubscribe" anytime.`
    ),
    text,
  };
}

function buildAdminBulletinAlertEmail(
  subscriberEmail: string,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const safeEmail = escapeHtml(subscriberEmail);
  const safeAdminUrl = escapeHtml(`${storeUrl}/admin/bulletin`);

  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;">The Aurora Bulletin</p>
    <h1 style="margin:0 0 10px 0;font-size:22px;font-weight:700;color:#18181b;">New Bulletin Subscriber</h1>
    <p style="margin:0 0 18px 0;font-size:14px;color:#3f3f46;line-height:1.6;">
      A visitor just joined <strong>The Aurora Bulletin</strong> list for upcoming drop notifications.
    </p>
    <div style="background-color:#f4f4f5;border:1px solid #e4e4e7;border-radius:10px;padding:14px 16px;margin-bottom:22px;font-family:monospace;font-size:13px;color:#18181b;">
      ${safeEmail}
    </div>
    <a href="${safeAdminUrl}" style="display:inline-block;padding:12px 22px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">Open Admin Bulletin</a>
  `;

  const text = [
    'Aurora Brand - New Bulletin Subscriber',
    '',
    `Email: ${subscriberEmail}`,
    `Manage Subscribers & Broadcasts: ${storeUrl}/admin/bulletin`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue(`New Bulletin Subscriber: ${subscriberEmail} — Aurora Brand`),
    html: wrapEmailLayout(
      'New Bulletin Subscriber',
      'Subscriber',
      `${subscriberEmail} subscribed to The Aurora Bulletin.`,
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl
    ),
    text,
  };
}

function buildBulletinBroadcastEmail(
  payload: BulletinBroadcastPayload,
  settings: GlobalSettings,
  storeUrl: string,
  assetBaseUrl: string,
  replyEmail: string
): { subject: string; html: string; text: string } {
  const logoUrl = resolveEmailImageUrl(settings.logoUrl, assetBaseUrl, `${assetBaseUrl}/favicon-round.png`);
  const safeHeadline = escapeHtml(payload.headline.trim());
  const ctaLabel = escapeHtml((payload.ctaLabel || 'Explore Collection').trim());
  const ctaUrl = resolveStoreActionUrl(payload.ctaUrl, storeUrl);
  const safeCtaUrl = escapeHtml(ctaUrl);
  const imgUrl = resolveEmailImageUrl(payload.image, assetBaseUrl);

  const paragraphs = payload.message
    .trim()
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const hasArabic = /[\u0600-\u06FF]/.test(block);
      const dirAttr = hasArabic ? 'direction:rtl;text-align:right;' : '';
      const formatted = escapeHtml(block).replace(/\n/g, '<br />');
      return `<p style="margin:0 0 14px 0;font-size:14px;color:#3f3f46;line-height:1.7;${dirAttr}">${formatted}</p>`;
    })
    .join('');

  const imageBlock = imgUrl
    ? `<a href="${safeCtaUrl}" style="display:block;margin-bottom:20px;border-radius:10px;overflow:hidden;border:1px solid #e4e4e7;">
        <img src="${escapeHtml(imgUrl)}" alt="${safeHeadline}" style="display:block;width:100%;max-height:420px;object-fit:cover;" />
      </a>`
    : '';

  const headlineHasArabic = /[\u0600-\u06FF]/.test(payload.headline);
  const bodyHtml = `
    <p style="margin:0 0 8px 0;font-size:12px;font-family:monospace;text-transform:uppercase;letter-spacing:0.12em;color:#71717a;">The Aurora Bulletin</p>
    <h1 style="margin:0 0 16px 0;font-size:24px;font-weight:700;color:#18181b;${headlineHasArabic ? 'direction:rtl;text-align:right;' : ''}">${safeHeadline}</h1>
    ${imageBlock}
    ${paragraphs}
    <div style="margin-top:22px;">
      <a href="${safeCtaUrl}" style="display:inline-block;padding:12px 24px;background-color:#0a0a0a;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:8px;">${ctaLabel}</a>
    </div>
  `;

  const text = [
    `Aurora Brand - ${payload.headline.trim()}`,
    '',
    payload.message.trim(),
    '',
    `${(payload.ctaLabel || 'Explore Collection').trim()}: ${ctaUrl}`,
    `To unsubscribe, reply to ${replyEmail} with subject "Unsubscribe".`,
  ].join('\n');

  return {
    subject: sanitizeHeaderValue(payload.subject.trim()),
    html: wrapEmailLayout(
      payload.headline.trim(),
      'Bulletin',
      payload.message.trim().slice(0, 140),
      bodyHtml,
      storeUrl,
      replyEmail,
      logoUrl,
      `You received this email because you subscribed to The Aurora Bulletin or ordered from Aurora Brand. Reply to ${replyEmail} with "Unsubscribe" to opt out.`
    ),
    text,
  };
}

export async function handleSendEmailRequest(
  rawBody: unknown,
  authHeader: string | undefined,
  originHeader: string | undefined
): Promise<ServiceResponse> {
  if (!rawBody || typeof rawBody !== 'object') {
    return { status: 400, body: { ok: false, error: 'Invalid request body.' } };
  }

  const body = rawBody as Partial<EmailRequestPayload>;
  const settings = await fetchGlobalSettings();
  const storeUrl = getStoreUrl(originHeader);
  const assetBaseUrl = getPublicAssetBaseUrl(storeUrl);
  const smtp = getSmtpConfig();
  const replyEmail = resolveReplyToEmail(settings.contactEmail, smtp.user);
  const transporter = createTransporter();

  const allAdminRecipients = deduplicateEmails([
    SUPER_ADMIN_EMAIL,
    ...settings.adminEmails,
    settings.automationEmail,
  ]);

  if (body.type === 'order') {
    if (
      typeof body.orderId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(body.orderId) ||
      typeof body.customerName !== 'string' ||
      !body.customerName.trim() ||
      !isValidEmail(body.email) ||
      typeof body.phone !== 'string' ||
      body.phone.trim().length < 8 ||
      typeof body.address !== 'string' ||
      !body.address.trim() ||
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > 50 ||
      typeof body.total !== 'number' ||
      !Number.isFinite(body.total) ||
      body.total < 0
    ) {
      return { status: 400, body: { ok: false, error: 'Invalid order email payload.' } };
    }

    if (!transporter) {
      return {
        status: 200,
        body: {
          ok: false,
          configured: false,
          error: 'SMTP credentials (SMTP_USER / SMTP_PASS) are not configured on the server.',
        },
      };
    }

    const payload = body as OrderEmailPayload;
    const fromHeader = `"${smtp.fromName}" <${smtp.user}>`;
    const customerMail = buildCustomerOrderEmail(payload, settings, storeUrl, assetBaseUrl, replyEmail);
    const adminMail = buildAdminOrderEmail(payload, settings, storeUrl, assetBaseUrl, replyEmail);

    const results = await Promise.allSettled([
      transporter.sendMail({
        from: fromHeader,
        to: payload.email.trim().toLowerCase(),
        replyTo: replyEmail,
        subject: customerMail.subject,
        text: customerMail.text,
        html: customerMail.html,
      }),
      allAdminRecipients.length > 0
        ? transporter.sendMail({
            from: fromHeader,
            to: allAdminRecipients,
            replyTo: payload.email.trim().toLowerCase(),
            subject: adminMail.subject,
            text: adminMail.text,
            html: adminMail.html,
          })
        : Promise.resolve(null),
    ]);

    const customerResult = results[0];
    const adminsResult = results[1];
    const customerSent = customerResult.status === 'fulfilled';
    const adminsSent = adminsResult.status === 'fulfilled';

    if (customerResult.status === 'rejected') {
      console.error('Customer order email failed:', customerResult.reason);
    }
    if (adminsResult.status === 'rejected') {
      console.error('Admin order email failed:', adminsResult.reason);
    }

    return {
      status: 200,
      body: {
        ok: customerSent || adminsSent,
        configured: true,
        customerSent,
        adminsSent,
        adminCount: allAdminRecipients.length,
      },
    };
  }

  if (body.type === 'bulletin_subscribe') {
    if (!isValidEmail(body.email)) {
      return { status: 400, body: { ok: false, error: 'Please enter a valid email address.' } };
    }

    const subscriberEmail = body.email.trim().toLowerCase();
    if (!transporter) {
      return {
        status: 200,
        body: {
          ok: false,
          configured: false,
          error: 'SMTP credentials (SMTP_USER / SMTP_PASS) are not configured on the server.',
        },
      };
    }

    const now = Date.now();
    const lastSentAt = recentWelcomeEmails.get(subscriberEmail);
    if (lastSentAt && now - lastSentAt < WELCOME_COOLDOWN_MS) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          subscriberSent: false,
          adminsSent: false,
          deduped: true,
        },
      };
    }
    if (recentWelcomeEmails.size > 500) {
      recentWelcomeEmails.clear();
    }
    recentWelcomeEmails.set(subscriberEmail, now);

    const fromHeader = `"${smtp.fromName}" <${smtp.user}>`;
    const welcomeMail = buildBulletinWelcomeEmail(subscriberEmail, settings, storeUrl, assetBaseUrl, replyEmail);
    const adminAlertMail = buildAdminBulletinAlertEmail(subscriberEmail, settings, storeUrl, assetBaseUrl, replyEmail);

    const results = await Promise.allSettled([
      transporter.sendMail({
        from: fromHeader,
        to: subscriberEmail,
        replyTo: replyEmail,
        subject: welcomeMail.subject,
        text: welcomeMail.text,
        html: welcomeMail.html,
        headers: {
          'List-Unsubscribe': `<mailto:${replyEmail}?subject=Unsubscribe>`,
        },
      }),
      allAdminRecipients.length > 0
        ? transporter.sendMail({
            from: fromHeader,
            to: allAdminRecipients,
            replyTo: subscriberEmail,
            subject: adminAlertMail.subject,
            text: adminAlertMail.text,
            html: adminAlertMail.html,
          })
        : Promise.resolve(null),
    ]);

    const subscriberSent = results[0].status === 'fulfilled';
    const adminsSent = results[1].status === 'fulfilled';
    if (results[0].status === 'rejected') {
      recentWelcomeEmails.delete(subscriberEmail);
      console.error('Bulletin welcome email failed:', results[0].reason);
    }
    if (results[1].status === 'rejected') {
      console.error('Admin bulletin alert failed:', results[1].reason);
    }

    return {
      status: 200,
      body: {
        ok: subscriberSent || adminsSent,
        configured: true,
        subscriberSent,
        adminsSent,
      },
    };
  }

  const authCheck = await verifyAdminCaller(authHeader, settings);
  if (authCheck.ok === false) {
    return { status: authCheck.status, body: { ok: false, error: authCheck.error } };
  }

  if (!transporter) {
    return {
      status: 400,
      body: {
        ok: false,
        configured: false,
        error: 'Email service is not configured yet. Add SMTP_USER and SMTP_PASS environment variables.',
      },
    };
  }

  const fromHeader = `"${smtp.fromName}" <${smtp.user}>`;

  if (body.type === 'test') {
    const recipients = deduplicateEmails([authCheck.email, ...allAdminRecipients]);
    const testMail = buildTestEmail(recipients, settings, storeUrl, assetBaseUrl, replyEmail);
    try {
      await transporter.sendMail({
        from: fromHeader,
        to: recipients,
        replyTo: replyEmail,
        subject: testMail.subject,
        text: testMail.text,
        html: testMail.html,
      });

      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount: recipients.length,
          recipients,
        },
      };
    } catch (mailError) {
      const msg = mailError instanceof Error ? mailError.message : 'SMTP send failed.';
      console.error('Test email failed:', mailError);
      return {
        status: 502,
        body: {
          ok: false,
          configured: true,
          error:
            msg.includes('Invalid login') || msg.includes('535')
              ? 'Gmail rejected login. Verify SMTP_USER and your 16-character App Password in SMTP_PASS.'
              : `Email delivery failed: ${msg}`,
        },
      };
    }
  }

  if (body.type === 'order_status') {
    const allowedStatuses = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled'];
    if (
      typeof body.orderId !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(body.orderId) ||
      !isValidEmail(body.email) ||
      typeof body.status !== 'string' ||
      !allowedStatuses.includes(body.status)
    ) {
      return { status: 400, body: { ok: false, error: 'Invalid order status payload.' } };
    }

    const targetEmail = body.email.trim().toLowerCase();
    const suppressedEmails = await listCollectionEmails('suppressed_emails', authCheck.idToken);
    const suppressedSet = new Set(suppressedEmails.map((e) => e.trim().toLowerCase()));
    if (suppressedSet.has(targetEmail)) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          excludedCount: 1,
          skippedSuppressed: true,
          message: 'Recipient email is in the excluded list; skipped sending.',
        },
      };
    }

    const statusMail = buildOrderStatusEmail(body as OrderStatusPayload, settings, storeUrl, assetBaseUrl, replyEmail);
    try {
      await transporter.sendMail({
        from: fromHeader,
        to: targetEmail,
        replyTo: replyEmail,
        subject: statusMail.subject,
        text: statusMail.text,
        html: statusMail.html,
      });

      return { status: 200, body: { ok: true, configured: true } };
    } catch (mailError) {
      const msg = mailError instanceof Error ? mailError.message : 'SMTP send failed.';
      console.error('Order status email failed:', mailError);
      return { status: 502, body: { ok: false, configured: true, error: msg } };
    }
  }

  if (body.type === 'new_drop') {
    const product = body.product;
    if (
      !product ||
      typeof product.id !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(product.id) ||
      typeof product.name !== 'string' ||
      !product.name.trim() ||
      typeof product.price !== 'number' ||
      !Number.isFinite(product.price)
    ) {
      return { status: 400, body: { ok: false, error: 'Invalid product payload for drop notification.' } };
    }

    const now = Date.now();
    const lastDropAt = recentNewDrops.get(product.id);
    if (lastDropAt && now - lastDropAt < NEW_DROP_COOLDOWN_MS) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount: 0,
          deduped: true,
          message: 'Drop notification already sent recently for this product.',
        },
      };
    }

    const [subscriberEmails, userEmails, orderEmails, suppressedEmails] = await Promise.all([
      listCollectionEmails('subscribers', authCheck.idToken),
      listCollectionEmails('users', authCheck.idToken),
      listCollectionEmails('orders', authCheck.idToken),
      listCollectionEmails('suppressed_emails', authCheck.idToken),
    ]);

    const suppressedSet = new Set(suppressedEmails.map((e) => e.trim().toLowerCase()));
    const extraRecipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 500) : [];
    const rawAudience = deduplicateEmails([
      ...subscriberEmails,
      ...userEmails,
      ...orderEmails,
      ...extraRecipients,
    ]);
    const audience = rawAudience.filter((email) => !suppressedSet.has(email));
    const excludedCount = rawAudience.length - audience.length;

    if (audience.length === 0) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount: 0,
          excludedCount,
          message:
            excludedCount > 0
              ? 'All matching contacts are currently in the excluded list.'
              : 'No subscribers or customer emails found yet.',
        },
      };
    }

    if (recentNewDrops.size > 200) {
      recentNewDrops.clear();
    }
    recentNewDrops.set(product.id, now);

    const dropMail = buildNewDropEmail(body as NewDropPayload, settings, storeUrl, assetBaseUrl, replyEmail);
    const batchSize = 45;
    let sentCount = 0;

    try {
      for (let i = 0; i < audience.length; i += batchSize) {
        const batch = audience.slice(i, i + batchSize);
        await transporter.sendMail({
          from: fromHeader,
          to: smtp.user,
          bcc: batch,
          replyTo: replyEmail,
          subject: dropMail.subject,
          text: dropMail.text,
          html: dropMail.html,
          headers: {
            'List-Unsubscribe': `<mailto:${replyEmail}?subject=Unsubscribe>`,
          },
        });
        sentCount += batch.length;
      }

      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount,
          excludedCount,
        },
      };
    } catch (mailError) {
      if (sentCount === 0) {
        recentNewDrops.delete(product.id);
      }
      const msg = mailError instanceof Error ? mailError.message : 'SMTP send failed.';
      console.error('New drop broadcast failed:', mailError);
      return { status: 502, body: { ok: false, configured: true, sentCount, excludedCount, error: msg } };
    }
  }

  if (body.type === 'bulletin_broadcast') {
    const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
    const headline = typeof body.headline === 'string' ? body.headline.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const audienceMode = body.audience === 'subscribers' ? 'subscribers' : 'all';

    if (
      !subject ||
      subject.length > 160 ||
      !headline ||
      headline.length > 160 ||
      !message ||
      message.length > 4000
    ) {
      return { status: 400, body: { ok: false, error: 'Please complete subject, headline, and message.' } };
    }

    const broadcastKey = `${audienceMode}|${subject.toLowerCase()}|${headline.toLowerCase()}`;
    const now = Date.now();
    const lastBroadcastAt = recentBroadcasts.get(broadcastKey);
    if (lastBroadcastAt && now - lastBroadcastAt < BROADCAST_COOLDOWN_MS) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount: 0,
          deduped: true,
          message: 'This Bulletin update was already sent moments ago.',
        },
      };
    }

    const [subscriberEmails, userEmails, suppressedEmails] = await Promise.all([
      listCollectionEmails('subscribers', authCheck.idToken),
      audienceMode === 'all' ? listCollectionEmails('users', authCheck.idToken) : Promise.resolve([]),
      listCollectionEmails('suppressed_emails', authCheck.idToken),
    ]);
    const suppressedSet = new Set(suppressedEmails.map((e) => e.trim().toLowerCase()));
    const extraRecipients = Array.isArray(body.recipients) ? body.recipients.slice(0, 500) : [];

    const rawRecipients = deduplicateEmails([...subscriberEmails, ...userEmails, ...extraRecipients]);
    const recipients = rawRecipients.filter((email) => !suppressedSet.has(email));
    const excludedCount = rawRecipients.length - recipients.length;

    if (recipients.length === 0) {
      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount: 0,
          excludedCount,
          message:
            excludedCount > 0
              ? 'All matching contacts are currently in the excluded list.'
              : 'No subscriber emails found yet.',
        },
      };
    }

    if (recentBroadcasts.size > 200) {
      recentBroadcasts.clear();
    }
    recentBroadcasts.set(broadcastKey, now);

    const broadcastMail = buildBulletinBroadcastEmail(
      {
        type: 'bulletin_broadcast',
        audience: audienceMode,
        subject,
        headline,
        message,
        image: typeof body.image === 'string' ? body.image : undefined,
        ctaLabel: typeof body.ctaLabel === 'string' ? body.ctaLabel : undefined,
        ctaUrl: typeof body.ctaUrl === 'string' ? body.ctaUrl : undefined,
      },
      settings,
      storeUrl,
      assetBaseUrl,
      replyEmail
    );

    const batchSize = 45;
    let sentCount = 0;

    try {
      for (let i = 0; i < recipients.length; i += batchSize) {
        const batch = recipients.slice(i, i + batchSize);
        await transporter.sendMail({
          from: fromHeader,
          to: smtp.user,
          bcc: batch,
          replyTo: replyEmail,
          subject: broadcastMail.subject,
          text: broadcastMail.text,
          html: broadcastMail.html,
          headers: {
            'List-Unsubscribe': `<mailto:${replyEmail}?subject=Unsubscribe>`,
          },
        });
        sentCount += batch.length;
      }

      return {
        status: 200,
        body: {
          ok: true,
          configured: true,
          sentCount,
          excludedCount,
        },
      };
    } catch (mailError) {
      if (sentCount === 0) {
        recentBroadcasts.delete(broadcastKey);
      }
      const msg = mailError instanceof Error ? mailError.message : 'SMTP send failed.';
      console.error('Bulletin broadcast failed:', mailError);
      return { status: 502, body: { ok: false, configured: true, sentCount, excludedCount, error: msg } };
    }
  }

  return { status: 400, body: { ok: false, error: 'Unsupported email type.' } };
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readRequestBody(req: VercelIncomingMessage): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? JSON.parse(req.body) : {};
    }
    return req.body;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export default async function handler(req: VercelIncomingMessage, res: ServerResponse) {
  try {
    if (req.method === 'GET') {
      sendJson(res, 200, getEmailStatus());
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed.' });
      return;
    }

    const parsedBody = await readRequestBody(req);
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
    const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;

    const result = await handleSendEmailRequest(parsedBody, authHeader, originHeader);
    sendJson(res, result.status, result.body);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Internal server error.';
    console.error('Vercel email handler error:', error);
    sendJson(res, 500, { ok: false, error: `Email endpoint error: ${msg}` });
  }
}
