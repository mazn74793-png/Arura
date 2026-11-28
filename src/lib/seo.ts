export interface SEOOptions {
  title: string;
  description: string;
  image?: string;
  url?: string;
  jsonLd?: Record<string, unknown> | null;
}

const DEFAULT_IMAGE = '/assets/aistudio/ze1ck8ohlzvjey794k7h_1c57d93f.jpg';

function setMetaTag(selector: string, attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.querySelector(selector) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string) {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

export function resolveAbsoluteUrl(pathOrUrl?: string): string {
  const origin = window.location.origin;
  if (!pathOrUrl) return `${origin}${DEFAULT_IMAGE}`;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${origin}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
}

export function updatePageSEO({ title, description, image, url, jsonLd }: SEOOptions) {
  const pageUrl = url || `${window.location.origin}${window.location.pathname}`;
  const absoluteImage = resolveAbsoluteUrl(image);

  document.title = title;
  setCanonical(pageUrl);

  setMetaTag('meta[name="description"]', 'name', 'description', description);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', title);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', description);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', absoluteImage);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', pageUrl);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', title);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', description);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', absoluteImage);

  const scriptId = 'aurora-dynamic-jsonld';
  let scriptEl = document.getElementById(scriptId) as HTMLScriptElement | null;

  if (jsonLd) {
    if (!scriptEl) {
      scriptEl = document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.type = 'application/ld+json';
      document.head.appendChild(scriptEl);
    }
    scriptEl.textContent = JSON.stringify(jsonLd);
  } else if (scriptEl) {
    scriptEl.remove();
  }
}
