import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// Lista ulubionych jest przechowywana lokalnie w przeglądarce (także dla gości)
// i synchronizowana między otwartymi kartami przez zdarzenie `storage`.
const STORAGE_KEY = 'technishop_wishlist';
const MAX_ITEMS = 100;

interface WishlistContextType {
  /** Identyfikatory produktów, od ostatnio dodanego. */
  ids: string[];
  count: number;
  isWishlisted: (productId: string) => boolean;
  /** Przełącza produkt; zwraca `true`, jeśli produkt jest teraz na liście. */
  toggleWishlist: (productId: string) => boolean;
  removeFromWishlist: (productId: string) => void;
  clearWishlist: () => void;
}

const WishlistContext = createContext<WishlistContextType | undefined>(undefined);

const sanitize = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item === 'string' && item.length > 0 && item.length <= 200) seen.add(item);
    if (seen.size >= MAX_ITEMS) break;
  }
  return Array.from(seen);
};

const readStored = (): string[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitize(JSON.parse(raw)) : [];
  } catch {
    return [];
  }
};

export const WishlistProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [ids, setIds] = useState<string[]>(readStored);

  useEffect(() => {
    try {
      if (ids.length > 0) localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Brak dostępu do localStorage (np. tryb prywatny) — lista działa tylko w tej sesji.
    }
  }, [ids]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) setIds(readStored());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const idSet = useMemo(() => new Set(ids), [ids]);

  const isWishlisted = useCallback((productId: string) => idSet.has(productId), [idSet]);

  const toggleWishlist = useCallback(
    (productId: string) => {
      const willAdd = !idSet.has(productId);
      setIds((prev) =>
        prev.includes(productId)
          ? prev.filter((id) => id !== productId)
          : [productId, ...prev].slice(0, MAX_ITEMS)
      );
      return willAdd;
    },
    [idSet]
  );

  const removeFromWishlist = useCallback((productId: string) => {
    setIds((prev) => prev.filter((id) => id !== productId));
  }, []);

  const clearWishlist = useCallback(() => setIds([]), []);

  const value = useMemo(
    () => ({ ids, count: ids.length, isWishlisted, toggleWishlist, removeFromWishlist, clearWishlist }),
    [ids, isWishlisted, toggleWishlist, removeFromWishlist, clearWishlist]
  );

  return <WishlistContext.Provider value={value}>{children}</WishlistContext.Provider>;
};

export const useWishlist = (): WishlistContextType => {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used within a WishlistProvider');
  return context;
};
