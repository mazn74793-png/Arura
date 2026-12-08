export interface StoreCategory {
  id: string;
  label: string;
}

export const DEFAULT_CATEGORIES: StoreCategory[] = [
  { id: 'shirt', label: 'Shirts' },
  { id: 'pants', label: 'Pants' },
  { id: 'basic-tops', label: 'Basic Tops' },
  { id: 'sets', label: 'Sets' },
  { id: 'sweatshirts', label: 'Sweatshirts' },
  { id: 'hoodies', label: 'Hoodies' },
  { id: 'shorts', label: 'Shorts' },
  { id: 'accessories', label: 'Accessories' },
  { id: 'jackets', label: 'Jackets' },
];

export function normalizeCategories(raw: unknown): StoreCategory[] | null {
  if (!Array.isArray(raw)) return null;
  const result: StoreCategory[] = [];
  const seenIds = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rawId = String((item as Record<string, unknown>).id || '').trim();
    const rawLabel = String((item as Record<string, unknown>).label || '').trim();
    if (!rawId || !rawLabel) continue;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(rawId) || seenIds.has(rawId)) continue;
    seenIds.add(rawId);
    result.push({ id: rawId, label: rawLabel.slice(0, 60) });
  }

  return result;
}

export function slugifyCategoryId(label: string, existingIds: string[]): string {
  const existingSet = new Set(existingIds.map((id) => id.toLowerCase()));
  const asciiSlug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);

  const base = asciiSlug || `cat-${Date.now().toString(36)}`;
  if (!existingSet.has(base)) return base;

  let counter = 2;
  while (existingSet.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export function getCategoryLabel(categories: StoreCategory[], categoryId: string): string {
  const match = categories.find((c) => c.id === categoryId);
  if (match) return match.label;
  return categoryId.replace(/[-_]+/g, ' ');
}
