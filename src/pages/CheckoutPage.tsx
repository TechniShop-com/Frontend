import React, { useEffect, useRef, useState } from 'react';
import { useCart } from '../context/CartContext';
import { cartLineKey } from '../lib/cartLines';
import { PromoCodeBox } from '../components/PromoCodeBox';
import { UnavailableCartNotice } from '../components/UnavailableCartNotice';
import {
  ArrowRight,
  CheckCircle2,
  Loader2,
  Truck,
  ShieldCheck,
  CreditCard,
  Building2,
  Clock,
  Tag,
} from 'lucide-react';
import { createOrderApi, OrderError, type CheckoutPaymentMethod, type CreateOrderResult } from '../services/api';
import { DELIVERY_PRICES, FREE_SHIPPING_THRESHOLD, computeDeliveryCost, type DeliveryMethod } from '../config/shipping';

type PaymentMethod = CheckoutPaymentMethod;

/** Dane pokazywane po złożeniu zamówienia — zapamiętane w chwili wysłania, nie czytane z formularza. */
interface OrderSummary {
  name: string;
  deliveryLabel: string;
  paymentMethod: PaymentMethod;
}

/**
 * Przebieg składania zamówienia:
 *   editing ──submit──▶ submitting ──▶ ordered          (formularz zablokowany w trakcie)
 *                             └──────▶ editing(error)
 * `ordered` przechowuje wynik z serwera i migawkę danych z formularza.
 */
type CheckoutPhase =
  | { phase: 'editing'; error: string | null }
  | { phase: 'submitting' }
  | { phase: 'ordered'; result: CreateOrderResult; summary: OrderSummary; cartError: string | null };

const deliveryLabelFor = (method: DeliveryMethod, paczkomatCode: string, address: string) =>
  method === 'paczkomat'
    ? `Paczkomat InPost (${paczkomatCode})`
    : method === 'kurier'
    ? `Kurier na adres: ${address}`
    : 'Odbiór osobisty w szkole Techni';

export const CheckoutPage: React.FC = () => {
  const {
    cart,
    subtotalPrice,
    discountAmount,
    totalPrice,
    coupon,
    isCouponApplicable,
    isFreeShippingPromo,
    removeCoupon,
    refreshCart,
    unavailableCount,
  } = useCart();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [paczkomatCode, setPaczkomatCode] = useState('LBN01M (Lublin ul. Spokojna 1)');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>('paczkomat');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('blik');
  const [blikCode, setBlikCode] = useState('');
  const [checkout, setCheckout] = useState<CheckoutPhase>({ phase: 'editing', error: null });
  const isSubmitting = checkout.phase === 'submitting';
  const orderError = checkout.phase === 'editing' ? checkout.error : null;
  const orderErrorRef = useRef<HTMLParagraphElement>(null);

  const isFreeShipping = subtotalPrice >= FREE_SHIPPING_THRESHOLD || isFreeShippingPromo;
  const deliveryCost = computeDeliveryCost(subtotalPrice, deliveryMethod, isFreeShippingPromo);
  const finalTotal = totalPrice + deliveryCost;
  const originalFinalTotal = subtotalPrice + computeDeliveryCost(subtotalPrice, deliveryMethod);

  // Błąd zamówienia pojawia się na górze formularza — przewijamy do niego
  useEffect(() => {
    if (orderError) orderErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [orderError]);


  if (checkout.phase === 'ordered') {
    const { result, summary, cartError } = checkout;
    const setCartError = (message: string | null) =>
      setCheckout((prev) => (prev.phase === 'ordered' ? { ...prev, cartError: message } : prev));
    return (
      <div className="max-w-xl mx-auto p-8 sm:p-12 text-center bg-white border border-[#E7E2D8] rounded-3xl space-y-5 my-12 shadow-sm text-slate-900 animate-in zoom-in-95 duration-200">
        <div className="w-20 h-20 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-200 shadow-xs">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-black text-slate-900 tracking-tight">Zamówienie Złożone Pomyślnie!</h2>
        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed font-medium">
          Dziękujemy, <strong className="text-slate-900">{summary.name}</strong>! Twoje zamówienie na kwotę{' '}
          <strong className="text-purple-700 font-mono text-base">{result.totalPrice.toFixed(2)} zł</strong> zostało
          zapisane w systemie TechniShop.
        </p>

        <div className="p-4 bg-[#FAF8F5] border border-[#E3DDD2] rounded-2xl text-left text-xs space-y-2 text-slate-700 font-medium">
          <div className="flex justify-between gap-3">
            <span>Metoda dostawy:</span>
            <span className="font-bold text-right">{summary.deliveryLabel}</span>
          </div>
          <div className="flex justify-between">
            <span>Płatność:</span>
            <span className="font-bold uppercase text-purple-700">{summary.paymentMethod}</span>
          </div>
          <div className="flex justify-between">
            <span>Dostawa:</span>
            <span className="font-bold font-mono">{result.deliveryCost.toFixed(2)} zł</span>
          </div>
          {result.couponCode && (
            <div className="flex justify-between items-center bg-emerald-50/80 p-2 rounded-xl border border-emerald-200 text-emerald-900 font-bold">
              <span className="flex items-center gap-1.5">
                <span>Kod rabatowy ({result.couponCode}):</span>
              </span>
              <span className="font-mono text-emerald-700">
                {result.discountAmount > 0
                  ? `-${result.discountAmount.toFixed(2)} zł`
                  : result.freeShipping
                  ? 'Darmowa dostawa'
                  : '0.00 zł'}
              </span>
            </div>
          )}
        </div>

        {cartError && (
          <div role="alert" className="text-sm text-red-700">
            <p>{cartError}</p>
            <button
              type="button"
              className="font-bold underline mt-2"
              onClick={() =>
                void refreshCart()
                  .then(() => setCartError(null))
                  .catch(() => setCartError('Nie udało się odświeżyć koszyka. Spróbuj ponownie.'))
              }
            >
              Spróbuj ponownie
            </button>
          </div>
        )}
        <button
          onClick={() => { window.location.href = '/'; }}
          className="px-8 py-3.5 text-xs font-black text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 rounded-xl shadow-xs transition-colors cursor-pointer"
        >
          Wróć do sklepu głównego
        </button>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-xl mx-auto p-8 text-center bg-white border border-[#E7E2D8] rounded-3xl my-12 text-slate-900 shadow-xs">
        <UnavailableCartNotice />
        {orderError && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{orderError}</p>}
        <p className="mt-4 text-sm font-bold text-slate-600">{unavailableCount ? 'Brak dostępnych produktów w koszyku.' : 'Twój koszyk jest pusty.'}</p>
        <a
          href="/products"
          className="mt-4 inline-block px-5 py-2.5 bg-purple-600 text-white rounded-xl text-xs font-bold"
        >
          Przeglądaj produkty
        </a>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (checkout.phase !== 'editing') return;
    // Migawka danych z chwili wysłania: zmiany w formularzu w trakcie wysyłki są niemożliwe
    // (fieldset jest zablokowany), a ekran potwierdzenia pokazuje to, co trafiło do serwera.
    const summary: OrderSummary = {
      name,
      deliveryLabel: deliveryLabelFor(deliveryMethod, paczkomatCode, address),
      paymentMethod,
    };
    const fail = (error: string) => setCheckout({ phase: 'editing', error });
    setCheckout({ phase: 'submitting' });
    try {
      // Re-read the saved cart so the customer confirms the prices the server will
      // charge. Stock, variants, prices and the coupon are enforced by create_order.
      let fresh: Awaited<ReturnType<typeof refreshCart>>;
      try { fresh = await refreshCart(); }
      catch {
        fail('Nie udało się odświeżyć koszyka i sprawdzić dostępności produktów. Sprawdź połączenie oraz zalogowanie, a następnie spróbuj ponownie.');
        return;
      }
      if (fresh.unavailableIds.length) {
        fail('Część produktów jest niedostępna. Usuń je z koszyka, aby kontynuować.');
        return;
      }
      const signature = (items: typeof cart) => items.map(item => [item.id, item.product.id, item.selectedColor, item.selectedSize, item.quantity, Number(item.product.price)].join('|')).sort().join('\n');
      if (!fresh.items.length || signature(fresh.items) !== signature(cart)) {
        fail('Koszyk lub ceny zmieniły się. Sprawdź aktualne podsumowanie przed złożeniem zamówienia.');
        return;
      }
      // Stany magazynowe, warianty, ceny i kupon weryfikuje serwer (create_order) atomowo.
      const appliedCoupon = coupon && isCouponApplicable ? coupon : null;
      const result = await createOrderApi({
        name,
        email,
        phone,
        address:
          deliveryMethod === 'paczkomat'
            ? `Paczkomat: ${paczkomatCode}`
            : deliveryMethod === 'kurier'
            ? address
            : 'Odbiór osobisty w szkole Techni',
        paymentMethod,
        deliveryMethod,
        couponCode: appliedCoupon?.code ?? null,
        items: fresh.items,
      });
      setCheckout({ phase: 'ordered', result, summary, cartError: null });
      // Kod został zużyty przez to zamówienie — tylko wtedy usuwamy go z koszyka.
      if (result.couponCode) removeCoupon();
      // Serwer usunął z koszyka zamówione pozycje (dodane w międzyczasie zostają) — odświeżamy stan lokalny.
      try { await refreshCart(); } catch {
        setCheckout((prev) => prev.phase === 'ordered'
          ? { ...prev, cartError: 'Zamówienie zostało zapisane, ale nie udało się odświeżyć koszyka.' }
          : prev);
      }
    } catch (err) {
      console.error('Nie udało się zapisać zamówienia:', err);
      fail(err instanceof OrderError ? err.message : 'Nie udało się zapisać zamówienia. Sprawdź połączenie i spróbuj ponownie.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">Kasa & Dostawa</h1>
        <p className="text-xs text-slate-500 font-medium mt-1">
          Dokończ zakupy w kilku prostych krokach z bezpieczną płatnością BLIK lub kartą.
        </p>
      </div>

      <form onSubmit={handleSubmit} aria-busy={isSubmitting}>
        <fieldset disabled={isSubmitting} className="contents">
        <UnavailableCartNotice />
        {orderError && <p ref={orderErrorRef} role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{orderError}</p>}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT COLUMN: Customer info, Delivery, Payment (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Dane Odbiorcy */}
            <div className="bg-white border border-[#E7E2D8] rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center space-x-2.5 pb-2 border-b border-[#EAE4D9]">
                <div className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">
                  1
                </div>
                <h3 className="font-extrabold text-sm text-slate-900">Dane Odbiorcy</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label htmlFor="checkout-name" className="block font-bold text-slate-700 mb-1.5 uppercase tracking-wider text-[10px]">
                    Imię i Nazwisko *
                  </label>
                  <input
                    id="checkout-name"
                    autoComplete="name"
                    type="text"
                    required
                    placeholder="np. Jan Kowalski"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full p-3 bg-[#FAF8F5] border border-[#DDD8CD] rounded-xl text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white font-medium transition-all"
                  />
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block font-bold text-slate-700 mb-1.5 uppercase tracking-wider text-[10px]">
                    Adres Email *
                  </label>
                  <input
                    id="checkout-email"
                    autoComplete="email"
                    type="email"
                    required
                    placeholder="jan@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full p-3 bg-[#FAF8F5] border border-[#DDD8CD] rounded-xl text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white font-medium transition-all"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="checkout-phone" className="block font-bold text-slate-700 mb-1.5 uppercase tracking-wider text-[10px]">
                    Numer Telefonu (powiadomienia SMS o paczce) *
                  </label>
                  <input
                    id="checkout-phone"
                    autoComplete="tel"
                    type="tel"
                    required
                    placeholder="+48 500 000 000"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full p-3 bg-[#FAF8F5] border border-[#DDD8CD] rounded-xl text-slate-900 focus:outline-none focus:border-purple-600 focus:bg-white font-medium transition-all"
                  />
                </div>
              </div>
            </div>

            {/* Step 2: Sposób Dostawy (InPost, Kurier, Odbiór) */}
            <div className="bg-white border border-[#E7E2D8] rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center space-x-2.5 pb-2 border-b border-[#EAE4D9]">
                <div className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">
                  2
                </div>
                <h3 className="font-extrabold text-sm text-slate-900">Sposób Dostawy</h3>
              </div>

              <div className="space-y-3" role="radiogroup" aria-label="Sposób dostawy">
                {/* InPost Paczkomat 24/7 Option */}
                <div
                  role="radio"
                  aria-checked={deliveryMethod === 'paczkomat'}
                  tabIndex={0}
                  onClick={() => setDeliveryMethod('paczkomat')}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDeliveryMethod('paczkomat');
                    }
                  }}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    deliveryMethod === 'paczkomat'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-4 h-4 rounded-full border-2 flex items-center justify-center border-purple-600">
                        {deliveryMethod === 'paczkomat' && (
                          <div className="w-2 h-2 rounded-full bg-purple-600" />
                        )}
                      </div>
                      <div>
                        <div className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-400 inline-block" />
                          <span>Paczkomaty InPost 24/7</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium">Odbiór w wybranym Paczkomacie w 24h</p>
                      </div>
                    </div>
                    <span className="font-black text-xs text-slate-900">
                      {isFreeShipping ? <span className="text-emerald-600 font-bold">0.00 zł</span> : `${DELIVERY_PRICES.paczkomat.toFixed(2)} zł`}
                    </span>
                  </div>

                  {deliveryMethod === 'paczkomat' && (
                    <div className="mt-3 pt-3 border-t border-purple-100">
                      <label htmlFor="checkout-paczkomat" className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                        Wybrany Paczkomat lub miasto:
                      </label>
                      <input
                        id="checkout-paczkomat"
                        type="text"
                        required
                        value={paczkomatCode}
                        onChange={(e) => setPaczkomatCode(e.target.value)}
                        placeholder="np. WAW22M lub ulica"
                        className="w-full p-2.5 bg-white border border-purple-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>
                  )}
                </div>

                {/* Kurier Option */}
                <div
                  role="radio"
                  aria-checked={deliveryMethod === 'kurier'}
                  tabIndex={0}
                  onClick={() => setDeliveryMethod('kurier')}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDeliveryMethod('kurier');
                    }
                  }}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    deliveryMethod === 'kurier'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-4 h-4 rounded-full border-2 flex items-center justify-center border-purple-600">
                        {deliveryMethod === 'kurier' && (
                          <div className="w-2 h-2 rounded-full bg-purple-600" />
                        )}
                      </div>
                      <div>
                        <div className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-purple-600" />
                          <span>Kurier DPD / InPost pod adres</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium">Dostawa bezpośrednio do rąk własnych</p>
                      </div>
                    </div>
                    <span className="font-black text-xs text-slate-900">
                      {isFreeShipping ? <span className="text-emerald-600 font-bold">0.00 zł</span> : `${DELIVERY_PRICES.kurier.toFixed(2)} zł`}
                    </span>
                  </div>

                  {deliveryMethod === 'kurier' && (
                    <div className="mt-3 pt-3 border-t border-purple-100">
                      <label htmlFor="checkout-address" className="block text-[10px] font-black uppercase tracking-wider text-slate-600 mb-1">
                        Adres do doręczenia:
                      </label>
                      <input
                        id="checkout-address"
                        autoComplete="street-address"
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="ul. Szkolna 10/2, 00-001 Warszawa"
                        className="w-full p-2.5 bg-white border border-purple-300 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500/20"
                      />
                    </div>
                  )}
                </div>

                {/* Odbiór w szkole */}
                <div
                  role="radio"
                  aria-checked={deliveryMethod === 'szkola'}
                  tabIndex={0}
                  onClick={() => setDeliveryMethod('szkola')}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setDeliveryMethod('szkola');
                    }
                  }}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    deliveryMethod === 'szkola'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-3">
                      <div className="w-4 h-4 rounded-full border-2 flex items-center justify-center border-purple-600">
                        {deliveryMethod === 'szkola' && (
                          <div className="w-2 h-2 rounded-full bg-purple-600" />
                        )}
                      </div>
                      <div>
                        <div className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 text-purple-600" />
                          <span>Odbiór osobisty w szkole Techni</span>
                        </div>
                        <p className="text-[11px] text-slate-500 font-medium">Odbierz bezpłatnie w sekretariacie szkoły</p>
                      </div>
                    </div>
                    <span className="font-black text-xs text-emerald-600 font-bold">0.00 zł</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 3: Płatność (BLIK, Karta, PayPo) */}
            <div className="bg-white border border-[#E7E2D8] rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex items-center space-x-2.5 pb-2 border-b border-[#EAE4D9]">
                <div className="w-6 h-6 rounded-full bg-purple-600 text-white text-xs font-black flex items-center justify-center">
                  3
                </div>
                <h3 className="font-extrabold text-sm text-slate-900">Metoda Płatności</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3" role="radiogroup" aria-label="Metoda płatności">
                {/* BLIK Card */}
                <div
                  role="radio"
                  aria-checked={paymentMethod === 'blik'}
                  tabIndex={0}
                  onClick={() => setPaymentMethod('blik')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPaymentMethod('blik');
                    }
                  }}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    paymentMethod === 'blik'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs ring-1 ring-purple-600/20'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-sm text-purple-700 bg-white px-2 py-0.5 rounded-md border border-purple-200">
                      BLIK
                    </span>
                    <span className="text-[9px] font-black text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                      Polecane
                    </span>
                  </div>
                  <div>
                    <div className="font-black text-xs text-slate-900">Płatność BLIK</div>
                    <div className="text-[10px] text-slate-500 font-medium">Szybki kod 6 cyfr</div>
                  </div>
                </div>

                {/* Karta / Szybki Przelew Card */}
                <div
                  role="radio"
                  aria-checked={paymentMethod === 'karta'}
                  tabIndex={0}
                  onClick={() => setPaymentMethod('karta')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPaymentMethod('karta');
                    }
                  }}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    paymentMethod === 'karta'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs ring-1 ring-purple-600/20'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <CreditCard className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <div className="font-black text-xs text-slate-900">Karta / Przelew</div>
                    <div className="text-[10px] text-slate-500 font-medium">Visa, Mastercard, PayU</div>
                  </div>
                </div>

                {/* PayPo Card */}
                <div
                  role="radio"
                  aria-checked={paymentMethod === 'paypo'}
                  tabIndex={0}
                  onClick={() => setPaymentMethod('paypo')}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPaymentMethod('paypo');
                    }
                  }}
                  className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between outline-none focus-visible:ring-2 focus-visible:ring-purple-500 ${
                    paymentMethod === 'paypo'
                      ? 'border-purple-600 bg-purple-50/40 shadow-xs ring-1 ring-purple-600/20'
                      : 'border-[#DDD8CD] bg-[#FAF8F5] hover:border-purple-300'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-black text-xs text-slate-900">PayPo</span>
                    <span className="text-[9px] font-bold text-purple-700">30 dni</span>
                  </div>
                  <div>
                    <div className="font-black text-xs text-slate-900">Kup teraz, zapłać później</div>
                    <div className="text-[10px] text-slate-500 font-medium">Zapłać za 30 dni</div>
                  </div>
                </div>
              </div>

              {/* BLIK Code Input if BLIK selected */}
              {paymentMethod === 'blik' && (
                <div className="mt-3 p-3.5 rounded-2xl bg-[#FAF8F5] border border-purple-200 space-y-2">
                  <label htmlFor="checkout-blik" className="block text-[11px] font-black uppercase tracking-wider text-slate-700">
                    Podaj 6-cyfrowy kod BLIK z aplikacji banku:
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="checkout-blik"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      type="text"
                      maxLength={6}
                      value={blikCode}
                      onChange={(e) => setBlikCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="000 000"
                      className="w-44 p-2.5 text-center tracking-widest font-mono text-base font-black bg-white border border-[#DDD8CD] rounded-xl focus:border-purple-600 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-500 flex items-center font-medium">
                      Zatwierdź płatność w aplikacji banku po kliknięciu
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* RIGHT COLUMN: Sticky Order Summary (5 cols) */}
          <div className="lg:col-span-5 sticky top-24 space-y-4">
            {/* Promo Code Box */}
            <PromoCodeBox />

            <div className="bg-white border border-[#E7E2D8] rounded-3xl p-5 sm:p-6 space-y-4 shadow-xs">
              <h3 className="font-black text-sm text-slate-900 pb-2 border-b border-[#EAE4D9] flex items-center justify-between">
                <span>Podsumowanie Zamówienia</span>
                <span className="text-xs px-2.5 py-0.5 bg-[#FAF8F5] text-purple-700 font-extrabold rounded-full border border-[#DDD8CD]">
                  {cart.reduce((sum, item) => sum + item.quantity, 0)} szt.
                </span>
              </h3>

              {/* Item thumbnails */}
              <div className="space-y-3 max-h-64 overflow-y-auto pr-1 divide-y divide-[#EAE4D9]">
                {cart.map((item) => (
                  <div key={cartLineKey(item)} className="pt-2.5 first:pt-0 flex items-center space-x-3 text-xs">
                    <img
                      src={item.product.imageUrl}
                      alt={item.product.title}
                      className="w-12 h-14 object-cover rounded-xl border border-[#E3DDD2] bg-white shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="font-extrabold text-slate-900 truncate">{item.product.title}</div>
                      <div className="text-[10px] text-slate-500 font-medium">
                        {item.selectedColor} &bull; {item.selectedSize} &bull; {item.quantity} szt.
                      </div>
                    </div>
                    <div className="font-black text-slate-900 shrink-0">
                      {(item.product.price * item.quantity).toFixed(2)} zł
                    </div>
                  </div>
                ))}
              </div>

              {/* Price Breakdown */}
              <div className="space-y-2 pt-3 border-t border-[#EAE4D9] text-xs font-medium text-slate-600">
                <div className="flex justify-between">
                  <span>Wartość koszyka:</span>
                  <span className="font-bold text-slate-900">{subtotalPrice.toFixed(2)} zł</span>
                </div>

                {coupon && discountAmount > 0 && (
                  <div className="flex justify-between items-center text-emerald-700 font-bold">
                    <span className="flex items-center gap-1">
                      <span>Rabat ({coupon.code}):</span>
                    </span>
                    <span className="font-mono">-{discountAmount.toFixed(2)} zł</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>Dostawa:</span>
                  <span className="font-bold">
                    {deliveryCost === 0 ? (
                      <span className="text-emerald-600 font-bold">
                        0.00 zł (Darmowa{isFreeShippingPromo ? ' - kod' : ''})
                      </span>
                    ) : (
                      `${deliveryCost.toFixed(2)} zł`
                    )}
                  </span>
                </div>

                <div className="border-t border-[#DDD8CD] pt-3 flex justify-between items-baseline text-sm">
                  <span className="font-black text-slate-900">Razem do zapłaty:</span>
                  <div className="text-right">
                    {discountAmount > 0 && (
                      <span className="line-through text-xs text-slate-400 font-semibold mr-2 font-mono">
                        {originalFinalTotal.toFixed(2)} zł
                      </span>
                    )}
                    <span className="text-2xl font-black text-purple-700 font-mono">
                      {finalTotal.toFixed(2)} zł
                    </span>
                  </div>
                </div>
              </div>


              {/* Submit CTA */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting || unavailableCount > 0}
                  className="w-full py-4 px-6 text-sm font-black text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 rounded-2xl shadow-md flex items-center justify-center space-x-2 transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Przetwarzanie płatności...</span>
                    </>
                  ) : (
                    <>
                      <span>ZAMAWIAM I PŁACĘ</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>

              {/* Polish Trust Bar */}
              <div className="pt-3 border-t border-[#EAE4D9] space-y-2 text-[10px] text-slate-500 font-medium">
                <div className="flex items-center space-x-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Szyfrowanie SSL 256-bit &bull; 100% bezpieczne zakupy</span>
                </div>
                <div className="flex items-center space-x-1.5">
                  <Clock className="w-4 h-4 text-purple-600 shrink-0" />
                  <span>Darmowy zwrot w ciągu 14 dni bez podawania przyczyny</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        </fieldset>
      </form>
    </div>
  );
};
export default CheckoutPage;
