import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { collection, doc, getDoc, getDocs, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Product } from '../types';
import { extractValidWhatsAppContacts, WhatsAppContact } from '../lib/whatsapp';
import { DEFAULT_CATEGORIES, normalizeCategories, StoreCategory } from '../lib/categories';

export interface GlobalStoreSettings {
  landingVideoUrl: string;
  mobileLandingVideoUrl: string;
  logoUrl: string;
  contactEmail: string;
  automationEmail: string;
  adminEmails: string[];
  whatsappNumbers: WhatsAppContact[];
  categories: StoreCategory[];
  socialLinks: {
    instagram?: string;
    facebook?: string;
    twitter?: string;
    whatsapp?: string;
  };
}

interface StoreContextType {
  settings: GlobalStoreSettings;
  products: Product[];
  settingsReady: boolean;
  productsLoading: boolean;
  refreshSettings: () => Promise<void>;
  refreshProducts: () => Promise<void>;
  getCachedProduct: (id: string) => Product | undefined;
}

const DEFAULT_VIDEO = 'https://storage.googleapis.com/cortex-blobs/6baf5333-e18e-4a87-b99b-fe3e2f5b82ac';
const SETTINGS_CACHE_KEY = 'aurora_store_settings_v1';
const PRODUCTS_CACHE_KEY = 'aurora_store_products_v1';

const DEFAULT_SETTINGS: GlobalStoreSettings = {
  landingVideoUrl: DEFAULT_VIDEO,
  mobileLandingVideoUrl: '',
  logoUrl: '',
  contactEmail: 'CONCIERGE@AURORA.STUDIO',
  automationEmail: '',
  adminEmails: [],
  whatsappNumbers: [],
  categories: DEFAULT_CATEGORIES,
  socialLinks: {},
};

function readCachedSettings(): { settings: GlobalStoreSettings; hasCache: boolean } {
  if (typeof window === 'undefined') return { settings: DEFAULT_SETTINGS, hasCache: false };
  try {
    const raw = window.localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return { settings: DEFAULT_SETTINGS, hasCache: false };
    const parsed = JSON.parse(raw) as Partial<GlobalStoreSettings>;
    const whatsappNumbers = extractValidWhatsAppContacts(parsed.whatsappNumbers, parsed.socialLinks?.whatsapp);
    const parsedCategories = normalizeCategories(parsed.categories);
    return {
      hasCache: true,
      settings: {
        landingVideoUrl: parsed.landingVideoUrl || DEFAULT_VIDEO,
        mobileLandingVideoUrl: parsed.mobileLandingVideoUrl || '',
        logoUrl: parsed.logoUrl || '',
        contactEmail: parsed.contactEmail || DEFAULT_SETTINGS.contactEmail,
        automationEmail: parsed.automationEmail || '',
        adminEmails: Array.isArray(parsed.adminEmails) ? parsed.adminEmails : [],
        whatsappNumbers,
        categories: parsedCategories ?? DEFAULT_CATEGORIES,
        socialLinks: parsed.socialLinks || {},
      },
    };
  } catch {
    return { settings: DEFAULT_SETTINGS, hasCache: false };
  }
}

function readCachedProducts(): { products: Product[]; hasCache: boolean } {
  if (typeof window === 'undefined') return { products: [], hasCache: false };
  try {
    const raw = window.localStorage.getItem(PRODUCTS_CACHE_KEY);
    if (!raw) return { products: [], hasCache: false };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { products: [], hasCache: false };
    return { products: parsed as Product[], hasCache: true };
  } catch {
    return { products: [], hasCache: false };
  }
}

function writeCacheSafe(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initialSettings = useRef(readCachedSettings());
  const initialProducts = useRef(readCachedProducts());

  const [settings, setSettings] = useState<GlobalStoreSettings>(initialSettings.current.settings);
  const [products, setProducts] = useState<Product[]>(initialProducts.current.products);
  const [settingsReady, setSettingsReady] = useState<boolean>(initialSettings.current.hasCache);
  const [productsLoading, setProductsLoading] = useState<boolean>(!initialProducts.current.hasCache);

  const refreshSettings = useCallback(async () => {
    try {
      const docSnap = await getDoc(doc(db, 'settings', 'global'));
      if (docSnap.exists()) {
        const data = docSnap.data();
        const whatsappNumbers = extractValidWhatsAppContacts(data.whatsappNumbers, data.socialLinks?.whatsapp);
        const remoteCategories = normalizeCategories(data.categories);
        const next: GlobalStoreSettings = {
          landingVideoUrl: data.landingVideoUrl || DEFAULT_VIDEO,
          mobileLandingVideoUrl: data.mobileLandingVideoUrl || '',
          logoUrl: data.logoUrl || '',
          contactEmail: data.contactEmail || DEFAULT_SETTINGS.contactEmail,
          automationEmail: data.automationEmail || '',
          adminEmails: Array.isArray(data.adminEmails)
            ? data.adminEmails.map((e: string) => String(e).trim().toLowerCase()).filter(Boolean)
            : [],
          whatsappNumbers,
          categories: remoteCategories ?? DEFAULT_CATEGORIES,
          socialLinks: data.socialLinks || {},
        };
        setSettings(next);
        writeCacheSafe(SETTINGS_CACHE_KEY, next);
      }
    } catch (error) {
      console.error('Error fetching global settings:', error);
    } finally {
      setSettingsReady(true);
    }
  }, []);

  const refreshProducts = useCallback(async () => {
    try {
      const q = query(collection(db, 'products'), orderBy('createdAt', 'desc'));
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          ...data,
          id: d.id,
          createdAt: data.createdAt?.seconds ? { seconds: data.createdAt.seconds } : undefined,
        } as Product;
      });
      setProducts(list);
      writeCacheSafe(PRODUCTS_CACHE_KEY, list.slice(0, 60));
    } catch (error) {
      console.error('Error fetching products:', error);
    } finally {
      setProductsLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.all([refreshSettings(), refreshProducts()]);
  }, [refreshSettings, refreshProducts]);

  const getCachedProduct = useCallback(
    (id: string) => products.find((p) => p.id === id),
    [products]
  );

  return (
    <StoreContext.Provider
      value={{
        settings,
        products,
        settingsReady,
        productsLoading,
        refreshSettings,
        refreshProducts,
        getCachedProduct,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within a StoreProvider');
  return ctx;
};
