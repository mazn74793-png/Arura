export interface WhatsAppContact {
  id: string;
  label: string;
  number: string;
}

/**
 * Normalizes a WhatsApp phone input to digits suitable for https://wa.me/<digits>.
 * Converts Egyptian local mobile format (e.g. 01012345678) into 201012345678.
 */
export function normalizeWhatsAppNumber(raw: string): string {
  const cleaned = raw.trim().replace(/[^0-9]/g, '');
  if (!cleaned) return '';

  // Strip international 00 prefix (e.g. 002010... -> 2010...)
  const withoutDoubleZero = cleaned.startsWith('00') ? cleaned.slice(2) : cleaned;

  // Convert local Egyptian 11-digit mobile numbers (010/011/012/015...) to 201...
  if (/^01[0125][0-9]{8}$/.test(withoutDoubleZero)) {
    return `2${withoutDoubleZero}`;
  }

  return withoutDoubleZero;
}

/**
 * Formats a WhatsApp number nicely for display in UI.
 */
export function formatWhatsAppDisplay(raw: string): string {
  const digits = normalizeWhatsAppNumber(raw);
  if (!digits) return raw.trim();
  if (digits.startsWith('20') && digits.length === 12) {
    return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  }
  return `+${digits}`;
}

export function buildWhatsAppUrl(rawNumber: string, message?: string): string {
  const digits = normalizeWhatsAppNumber(rawNumber);
  if (!digits) return '#';
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
}

export function extractValidWhatsAppContacts(
  list?: Array<Partial<WhatsAppContact>> | null,
  legacyWhatsapp?: string | null
): WhatsAppContact[] {
  const result: WhatsAppContact[] = [];
  const seenNumbers = new Set<string>();

  if (Array.isArray(list)) {
    list.forEach((item, index) => {
      const normalized = normalizeWhatsAppNumber(String(item?.number || ''));
      if (normalized.length < 7 || seenNumbers.has(normalized)) return;
      seenNumbers.add(normalized);
      result.push({
        id: String(item?.id || `wa-${index + 1}`).trim() || `wa-${index + 1}`,
        label: String(item?.label || '').trim(),
        number: normalized,
      });
    });
  }

  if (result.length === 0 && legacyWhatsapp) {
    const legacyNormalized = normalizeWhatsAppNumber(legacyWhatsapp);
    if (legacyNormalized.length >= 7) {
      result.push({
        id: 'wa-primary',
        label: 'Customer Support',
        number: legacyNormalized,
      });
    }
  }

  return result;
}
