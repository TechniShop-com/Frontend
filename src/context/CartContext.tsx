import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { CartItem, Product, DiscountCoupon } from '../types';
import {
  getCart,
  addToCartApi,
  updateCartItemApi,
  removeCartItemApi,
  clearCartApi,
  validateCouponApi,
  computeCouponDiscount,
  cartSubtotal,
} from '../services/api';
import { useAuth } from './AuthContext';
import { supabase } from '../lib/supabase';

interface ApplyCouponResponse {
  success: boolean;
  message: string;
  discount?: number;
}

interface CartContextType {
  cart: CartItem[];
  addToCart: (product: Product, color: string, size: string, quantity?: number) => Promise<void>;
  removeFromCart: (index: number) => Promise<void>;
  updateQuantity: (index: number, delta: number) => Promise<void>;
  clearCart: () => Promise<void>;
  refreshCart: () => Promise<{ items: CartItem[]; unavailableIds: number[] }>;
  removeUnavailableItems: () => Promise<void>;
  unavailableCount: number;
  subtotalPrice: number;
  discountAmount: number;
  totalPrice: number;
  coupon: DiscountCoupon | null;
  // Kod potwierdzony przez serwer w tej sesji; niezweryfikowany kod nie daje rabatu.
  isCouponVerified: boolean;
  isCouponApplicable: boolean;
  applyCoupon: (code: string) => Promise<ApplyCouponResponse>;
  removeCoupon: () => void;
  isFreeShippingPromo: boolean;
  isLoading: boolean;
  isCartDrawerOpen: boolean;
  setIsCartDrawerOpen: (open: boolean) => void;
  openCartDrawer: () => void;
  closeCartDrawer: () => void;
}

const CartContext = createContext<CartContextType | undefined>(undefined);

const itemKey = (productId: string, color: string, size: string) => `${productId}|${color}|${size}`;

export const CartProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('technishop_cart');
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [coupon, setCoupon] = useState<DiscountCoupon | null>(() => {
    try {
      const saved = localStorage.getItem('technishop_coupon');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Kupon z localStorage (np. z dawnych kodów zapisanych tylko w przeglądarce) nie jest
  // zaufany, dopóki serwer go nie potwierdzi po zalogowaniu.
  const [isCouponVerified, setIsCouponVerified] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [unavailableIds, setUnavailableIds] = useState<number[]>([]);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  // Aktualny koszyk do odczytu w stabilnych callbackach
  const cartRef = useRef(cart);
  cartRef.current = cart;
  const couponCodeRef = useRef(coupon?.code);
  couponCodeRef.current = coupon?.code;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;
  const wasAuthenticated = useRef(false);
  // Kolejka zapisów do API per produkt/kolor/rozmiar (bez wyścigów przy szybkich kliknięciach)
  const addQueueRef = useRef(new Map<string, Promise<void>>());

  const openCartDrawer = useCallback(() => setIsCartDrawerOpen(true), []);
  const closeCartDrawer = useCallback(() => setIsCartDrawerOpen(false), []);

  const refreshCart = useCallback(async () => {
    const data = await getCart();
    setCart(data.items);
    setUnavailableIds(data.unavailableIds);
    return { items: data.items, unavailableIds: data.unavailableIds };
  }, []);

  const removeUnavailableItems = useCallback(async () => {
    try {
      for (const id of unavailableIds) await removeCartItemApi(id);
    } finally {
      // Reflect any partial removal even if one request failed.
      await refreshCart();
    }
  }, [unavailableIds, refreshCart]);

  // Synchronizacja z Supabase po zalogowaniu / czyszczenie po wylogowaniu.
  useEffect(() => {
    let cancelled = false;
    const syncCart = async () => {
      if (!isAuthenticated) {
        if (wasAuthenticated.current) {
          setCart([]);
          setCoupon(null);
        }
        setIsCouponVerified(false);
        setUnavailableIds([]);
        return;
      }
      try {
        setIsLoading(true);
        // Przeniesienie koszyka gościa do konta użytkownika
        const guestItems = cartRef.current.filter((item) => !item.id);
        for (const item of guestItems) {
          try {
            await addToCartApi(item.product.id, item.selectedColor, item.selectedSize, item.quantity);
          } catch (err) {
            console.warn('Nie udało się przenieść pozycji koszyka gościa:', err);
          }
        }
        if (cancelled) return;
        await refreshCart();
      } catch (err) {
        console.warn('Backend cart not reachable, using local storage cart.');
      } finally {
        setIsLoading(false);
      }
    };
    syncCart();
    wasAuthenticated.current = isAuthenticated;
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, refreshCart]);

  // Zapis koszyka do localStorage przy każdej zmianie
  useEffect(() => {
    try {
      localStorage.setItem('technishop_cart', JSON.stringify(cart));
    } catch {}
  }, [cart]);

  // Zapis kuponu do localStorage
  useEffect(() => {
    try {
      if (coupon) {
        localStorage.setItem('technishop_coupon', JSON.stringify(coupon));
      } else {
        localStorage.removeItem('technishop_coupon');
      }
    } catch {}
  }, [coupon]);

  // Weryfikacja zapisanego kuponu na serwerze (RPC validate_coupon) po zalogowaniu.
  // Kod niedostępny jest usuwany; niespełnione minimum zostawia kupon jako nieaktywny.
  useEffect(() => {
    if (!isAuthenticated) return;
    const code = couponCodeRef.current;
    if (!code) return;
    let cancelled = false;
    const subtotal = cartSubtotal(cartRef.current);
    validateCouponApi(code, subtotal)
      .then((result) => {
        if (cancelled) return;
        if (couponCodeRef.current?.toUpperCase() !== code.toUpperCase()) return;
        if (result.valid && result.coupon) {
          const verified = result.coupon;
          setCoupon((prev) => (JSON.stringify(verified) === JSON.stringify(prev) ? prev : verified));
          setIsCouponVerified(true);
        } else if (result.reason === 'COUPON_MIN_ORDER_NOT_MET') {
          // Kod istnieje; brakuje tylko kwoty — zostaje jako nieaktywny do czasu spełnienia minimum.
          setIsCouponVerified(true);
        } else if (result.reason === 'COUPON_NOT_AVAILABLE' || result.reason === 'EMPTY_CODE') {
          setCoupon(null);
          setIsCouponVerified(false);
        }
      })
      .catch((err) => console.warn('Nie udało się zweryfikować kodu rabatowego:', err));
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  const addToCart = useCallback(
    async (product: Product, color: string, size: string, quantity: number = 1) => {
      const isSameItem = (item: CartItem) =>
        item.product.id === product.id && item.selectedColor === color && item.selectedSize === size;

      // Aktualizacja optymistyczna stanu lokalnego
      setCart((prev) => {
        const existing = prev.find(isSameItem);
        if (existing) {
          return prev.map((item) =>
            item === existing ? { ...item, quantity: item.quantity + quantity } : item
          );
        }
        return [...prev, { product, selectedColor: color, selectedSize: size, quantity }];
      });

      // Automatycznie otwieramy boczny drawer koszyka dla płynnego UX
      setIsCartDrawerOpen(true);

      if (!isAuthenticatedRef.current) return;

      // Zapis koszyka przypisanego do zalogowanego użytkownika (szeregowo per pozycja).
      const key = itemKey(product.id, color, size);
      const queue = addQueueRef.current;
      const previous = queue.get(key) ?? Promise.resolve();
      const next = previous
        .catch(() => undefined)
        .then(async () => {
          const saved = await addToCartApi(product.id, color, size, quantity);
          setCart((prev) => prev.map((item) => (isSameItem(item) ? saved : item)));
        });
      queue.set(key, next);
      try {
        await next;
      } catch (err) {
        console.warn('Nie udało się zapisać do bazy backendu:', err);
        try {
          await refreshCart();
        } catch (refreshErr) {
          console.warn('Nie udało się odświeżyć koszyka:', refreshErr);
        }
      } finally {
        if (queue.get(key) === next) queue.delete(key);
      }
    },
    [refreshCart]
  );

  const updateQuantity = useCallback(async (index: number, delta: number) => {
    const current = cartRef.current[index];
    if (!current) return;
    const nextQuantity = current.quantity + delta;
    setCart((prev) =>
      prev
        .map((item, idx) => {
          if (idx === index) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter((item): item is CartItem => item !== null)
    );
    if (current.id && isAuthenticatedRef.current) {
      try { await updateCartItemApi(current.id, nextQuantity); } catch (err) { console.warn('Błąd aktualizacji koszyka:', err); }
    }
  }, []);

  const removeFromCart = useCallback(async (index: number) => {
    const itemToRemove = cartRef.current[index];

    setCart((prev) => prev.filter((_, i) => i !== index));

    if (itemToRemove && itemToRemove.id && isAuthenticatedRef.current) {
      try {
        await removeCartItemApi(itemToRemove.id);
      } catch (err) {
        console.warn('Błąd usuwania pozycji z bazy backendu:', err);
      }
    }
  }, []);

  const clearCart = useCallback(async () => {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    if (data.session) await clearCartApi();
    setCart([]);
    setUnavailableIds([]);
    setCoupon(null);
    setIsCouponVerified(false);
  }, []);

  // Obliczenia finansowe i rabatowe
  const subtotalPrice = useMemo(() => cartSubtotal(cart), [cart]);
  const isCouponApplicable =
    !!coupon && isCouponVerified && (!coupon.minOrderValue || subtotalPrice >= coupon.minOrderValue);
  const discountAmount = useMemo(
    () => (isCouponApplicable ? computeCouponDiscount(coupon, subtotalPrice) : 0),
    [coupon, isCouponApplicable, subtotalPrice]
  );
  const totalPrice = Math.max(0, subtotalPrice - discountAmount);
  const isFreeShippingPromo = isCouponApplicable && coupon?.type === 'FREE_SHIPPING';

  const applyCoupon = useCallback(
    async (code: string): Promise<ApplyCouponResponse> => {
      const result = await validateCouponApi(code, subtotalPrice);
      if (result.valid && result.coupon) {
        setCoupon(result.coupon);
        setIsCouponVerified(true);
        return {
          success: true,
          message: result.message,
          discount: result.discountAmount,
        };
      } else {
        return {
          success: false,
          message: result.message,
        };
      }
    },
    [subtotalPrice]
  );

  const removeCoupon = useCallback(() => {
    setCoupon(null);
    setIsCouponVerified(false);
  }, []);

  const value = useMemo<CartContextType>(
    () => ({
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      refreshCart,
      removeUnavailableItems,
      unavailableCount: unavailableIds.length,
      subtotalPrice,
      discountAmount,
      totalPrice,
      coupon,
      isCouponVerified,
      isCouponApplicable,
      applyCoupon,
      removeCoupon,
      isFreeShippingPromo,
      isLoading,
      isCartDrawerOpen,
      setIsCartDrawerOpen,
      openCartDrawer,
      closeCartDrawer,
    }),
    [
      cart,
      addToCart,
      removeFromCart,
      updateQuantity,
      clearCart,
      refreshCart,
      removeUnavailableItems,
      unavailableIds.length,
      subtotalPrice,
      discountAmount,
      totalPrice,
      coupon,
      isCouponVerified,
      isCouponApplicable,
      applyCoupon,
      removeCoupon,
      isFreeShippingPromo,
      isLoading,
      isCartDrawerOpen,
      openCartDrawer,
      closeCartDrawer,
    ]
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
};
