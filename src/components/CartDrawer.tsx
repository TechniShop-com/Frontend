import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { cartLineKey } from '../lib/cartLines';
import { PromoCodeBox } from './PromoCodeBox';
import { UnavailableCartNotice } from './UnavailableCartNotice';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  ArrowRight,
  Truck,
  Check,
  ShieldCheck,
} from 'lucide-react';
import { DELIVERY_PRICES, FREE_SHIPPING_THRESHOLD } from '../config/shipping';

export const CartDrawer: React.FC = () => {
  const {
    cart,
    subtotalPrice,
    discountAmount,
    totalPrice,
    coupon,
    isFreeShippingPromo,
    removeFromCart,
    updateQuantity,
    isCartDrawerOpen,
    closeCartDrawer,
    unavailableCount,
  } = useCart();
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // Close on Escape key (only when no layer above already handled it)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape' && isCartDrawerOpen) {
        closeCartDrawer();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCartDrawerOpen, closeCartDrawer]);

  // Focus management: focus close button on open, trap Tab, restore focus on close
  useEffect(() => {
    if (!isCartDrawerOpen) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
      } else if (event.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab);
    return () => {
      document.removeEventListener('keydown', handleTab);
      previouslyFocused?.focus();
    };
  }, [isCartDrawerOpen]);

  // Lock body scroll when drawer is open
  useEffect(() => {
    if (!isCartDrawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isCartDrawerOpen]);

  if (!isCartDrawerOpen) return null;

  const freeShippingThreshold = FREE_SHIPPING_THRESHOLD;
  const isFreeShipping = subtotalPrice >= freeShippingThreshold || isFreeShippingPromo;
  const remainingForFreeShipping = Math.max(0, freeShippingThreshold - subtotalPrice);
  const progressPercent = isFreeShippingPromo
    ? 100
    : Math.min(100, Math.round((subtotalPrice / freeShippingThreshold) * 100));
  const deliveryCost = isFreeShipping || subtotalPrice === 0 ? 0 : DELIVERY_PRICES.paczkomat;
  const totalWithShipping = totalPrice + deliveryCost;
  const originalTotalWithShipping = subtotalPrice + (subtotalPrice >= freeShippingThreshold ? 0 : DELIVERY_PRICES.paczkomat);

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden">
      {/* Dimmed backdrop */}
      <div
        onClick={closeCartDrawer}
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
          className="w-screen max-w-md bg-[#FAF8F5] border-l border-[#E3DDD2] shadow-2xl flex flex-col animate-in slide-in-from-right duration-300 ease-out"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-[#E3DDD2] bg-[#EFECE4] flex items-center justify-between">
            <div className="flex items-center space-x-2.5">
              <ShoppingBag className="w-5 h-5 text-purple-700" />
              <h2 id="cart-drawer-title" className="text-base font-black text-slate-900 tracking-tight">Twój Koszyk</h2>
              <span className="text-xs px-2.5 py-0.5 bg-white text-purple-700 font-extrabold rounded-full border border-[#DDD8CD] shadow-xs">
                {cart.reduce((sum, item) => sum + item.quantity, 0)}
              </span>
            </div>
            <button
              ref={closeButtonRef}
              onClick={closeCartDrawer}
              aria-label="Zamknij koszyk"
              className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-[#DDD8CD] text-slate-600 hover:text-slate-900 flex items-center justify-center transition-colors cursor-pointer"
              title="Zamknij"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Dynamic Free Shipping Progress Bar */}
          <div className="px-5 py-3.5 bg-[#F2EDE2] border-b border-[#E3DDD2]">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1.5">
              <span className="flex items-center gap-1.5">
                <Truck className="w-4 h-4 text-purple-600" />
                {isFreeShipping ? (
                  <span className="text-emerald-700 font-black flex items-center gap-1">
                    <Check className="w-3.5 h-3.5 text-emerald-600" />{' '}
                    {isFreeShippingPromo ? 'Kod aktywny: DARMOWA DOSTAWA!' : 'Masz DARMOWĄ dostawę!'}
                  </span>
                ) : (
                  <span>
                    Brakuje Ci <strong className="text-purple-700 font-black">{remainingForFreeShipping.toFixed(2)} zł</strong> do darmowej dostawy
                  </span>
                )}
              </span>
              <span className="text-[11px] text-slate-500 font-mono">{progressPercent}%</span>
            </div>
            <div className="w-full h-2 rounded-full bg-[#DDD8CD] overflow-hidden">
              <div
                className={`h-full transition-all duration-500 rounded-full ${
                  isFreeShipping
                    ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                    : 'bg-gradient-to-r from-purple-600 to-indigo-600'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          {/* Cart Item List */}
          <div className="flex-1 overflow-y-auto px-5 py-4 divide-y divide-[#EAE4D9]">
            <UnavailableCartNotice />
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center border border-purple-200 shadow-xs">
                  <ShoppingBag className="w-8 h-8 stroke-[1.5]" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-extrabold text-sm text-slate-800">{unavailableCount ? 'Brak dostępnych produktów w koszyku' : 'Twój koszyk jest pusty'}</h3>
                  {!unavailableCount && <p className="text-xs text-slate-500">Wybierz coś z naszej szkolnej kolekcji!</p>}
                </div>
                <button
                  onClick={() => {
                    closeCartDrawer();
                    navigate('/products');
                  }}
                  className="px-6 py-2.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-black shadow-xs transition-colors cursor-pointer"
                >
                  Przeglądaj produkty
                </button>
              </div>
            ) : (
              cart.map((item) => (
                <div key={cartLineKey(item)} className="py-3.5 first:pt-0 last:pb-0 flex items-center space-x-3.5">
                  <img
                    src={item.product.imageUrl}
                    alt={item.product.title}
                    loading="lazy"
                    decoding="async"
                    className="w-16 h-20 object-cover rounded-xl border border-[#DDD8CD] bg-white shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <span className="text-[9px] font-black uppercase tracking-wider text-purple-700">
                      {item.product.brand === 'TECHNI_ZDALNI' ? 'Techni Zdalni' : 'Techni Schools'}
                    </span>
                    <h4 className="font-extrabold text-xs text-slate-900 truncate">{item.product.title}</h4>
                    <p className="text-[11px] text-slate-500 font-medium">
                      {item.selectedColor} &bull; {item.selectedSize}
                    </p>
                    <div className="font-black text-xs text-purple-700 mt-1">
                      {(item.product.price * item.quantity).toFixed(2)} zł
                    </div>

                    {/* Quantity controls */}
                    <div className="flex items-center justify-between mt-2">
                      <div className="flex items-center border border-[#DDD8CD] rounded-lg bg-white">
                        <button
                          onClick={() => updateQuantity(cartLineKey(item), -1)}
                          className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-purple-600 font-bold text-xs"
                          title="Zmniejsz ilość"
                          aria-label={`Zmniejsz ilość: ${item.product.title}`}
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-extrabold text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          onClick={() => updateQuantity(cartLineKey(item), 1)}
                          className="w-6 h-6 flex items-center justify-center text-slate-600 hover:text-purple-600 font-bold text-xs"
                          title="Zwiększ ilość"
                          aria-label={`Zwiększ ilość: ${item.product.title}`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        onClick={() => removeFromCart(cartLineKey(item))}
                        className="text-slate-400 hover:text-red-500 p-1 transition-colors cursor-pointer"
                        title="Usuń pozycję"
                        aria-label={`Usuń pozycję: ${item.product.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Footer & Checkout Trigger */}
          {cart.length > 0 && (
            <div className="p-4 sm:p-5 bg-[#F2EDE2] border-t border-[#E3DDD2] space-y-3">
              {/* Promo code input box */}
              <PromoCodeBox />

              {/* Financial summary breakdown */}
              <div className="space-y-1.5 text-xs text-slate-600 font-medium pt-1">
                <div className="flex justify-between">
                  <span>Wartość produktów:</span>
                  <span className="font-bold text-slate-800">{subtotalPrice.toFixed(2)} zł</span>
                </div>

                {coupon && discountAmount > 0 && (
                  <div className="flex justify-between items-center text-emerald-700 font-bold">
                    <span className="flex items-center gap-1">
                      <span>Rabat ({coupon.code}):</span>
                    </span>
                    <span className="font-mono">-{discountAmount.toFixed(2)} zł</span>
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <span className="flex items-center gap-1">
                    <span>Dostawa do Paczkomatu:</span>
                  </span>
                  <span className="font-bold">
                    {isFreeShipping ? (
                      <span className="text-emerald-700 font-extrabold">0.00 zł (Darmowa)</span>
                    ) : (
                      <span>{DELIVERY_PRICES.paczkomat.toFixed(2)} zł</span>
                    )}
                  </span>
                </div>

                <div className="border-t border-[#DDD8CD] pt-2 flex justify-between items-baseline text-sm">
                  <span className="font-black text-slate-900">Do zapłaty:</span>
                  <div className="text-right">
                    {discountAmount > 0 && (
                      <span className="line-through text-xs text-slate-400 font-semibold mr-2 font-mono">
                        {originalTotalWithShipping.toFixed(2)} zł
                      </span>
                    )}
                    <span className="text-xl font-black text-purple-700 font-mono">
                      {totalWithShipping.toFixed(2)} zł
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-1">
                <button
                  onClick={() => {
                    closeCartDrawer();
                    navigate('/checkout');
                  }}
                  className="w-full py-3.5 px-4 rounded-xl font-black text-xs text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 shadow-sm flex items-center justify-center space-x-2 transition-colors cursor-pointer"
                >
                  <span>PRZEJDŹ DO KASY</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <button
                  onClick={() => {
                    closeCartDrawer();
                    navigate('/cart');
                  }}
                  className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-slate-700 hover:text-purple-700 bg-white hover:bg-slate-50 border border-[#DDD8CD] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <span>Zobacz pełny koszyk</span>
                </button>
              </div>

              {/* Polish Trust Bar */}
              <div className="pt-2 border-t border-[#E0DACD] flex items-center justify-center space-x-4 text-[10px] font-bold text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />
                  InPost Paczkomat 24/7
                </span>
                <span>&bull;</span>
                <span className="text-purple-700 font-extrabold">BLIK</span>
                <span>&bull;</span>
                <span className="flex items-center gap-0.5">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" /> Szybki zwrot 14 dni
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
