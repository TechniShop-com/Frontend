import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Loader2, ArrowRight, Trash2 } from 'lucide-react';
import { Product } from '../types';
import { getProducts } from '../services/api';
import { useWishlist } from '../context/WishlistContext';
import { ProductCard } from '../components/ProductCard';
import { NoticeToast } from '../components/NoticeToast';
import { loadSavedFitProfile, FitProfile } from '../components/FitFinderModal';
import { useNotice } from '../hooks/useNotice';
import { useReviewSummaries } from '../hooks/useReviewSummaries';
import { formatProductCount, pluralPl } from '../utils/plural';

export const WishlistPage: React.FC = () => {
  const { ids, removeFromWishlist, clearWishlist } = useWishlist();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, showNotice] = useNotice();
  const reviewSummaries = useReviewSummaries();
  const [fitProfile, setFitProfile] = useState<FitProfile | null>(() => loadSavedFitProfile());
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const syncProfile = () => setFitProfile(loadSavedFitProfile());
    window.addEventListener('fitProfileUpdated', syncProfile);
    return () => window.removeEventListener('fitProfileUpdated', syncProfile);
  }, []);

  useEffect(() => {
    let active = true;
    getProducts()
      .then((data) => {
        if (active) setProducts(data);
      })
      .catch((error) => {
        console.error('Nie udało się pobrać produktów:', error);
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // Kolejność jak na liście (ostatnio dodane najpierw). Produkty wycofane ze sklepu
  // nie są już zwracane przez katalog — pokazujemy ich liczbę i pozwalamy je usunąć.
  const { items, missingIds } = useMemo(() => {
    if (!products) return { items: [] as Product[], missingIds: [] as string[] };
    const byId = new Map(products.map((p) => [p.id, p]));
    const found: Product[] = [];
    const missing: string[] = [];
    for (const id of ids) {
      const product = byId.get(id);
      if (product) found.push(product);
      else missing.push(id);
    }
    return { items: found, missingIds: missing };
  }, [products, ids]);

  // Potwierdzenie czyszczenia ma sens tylko, gdy jest co czyścić.
  useEffect(() => {
    if (items.length === 0) setConfirmClear(false);
  }, [items.length]);

  const total = items.reduce((sum, p) => sum + p.price, 0);
  const availableCount = items.filter((p) => p.stock != null && p.stock > 0).length;

  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <NoticeToast message={notice} />

      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E8E2D8] pb-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Heart className="w-6 h-6 text-rose-500 fill-current" aria-hidden="true" />
            <span>Ulubione</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1 font-medium">
            Lista jest zapisana w tej przeglądarce — wróć do niej w dowolnym momencie.
          </p>
        </div>

        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-slate-600">
              {formatProductCount(items.length)} · dostępne: {availableCount} · razem{' '}
              <span className="font-black text-slate-900">{total.toFixed(2)} zł</span>
            </span>
            {confirmClear ? (
              <span className="inline-flex items-center gap-2">
                <span className="font-bold text-slate-700">Na pewno?</span>
                <button
                  type="button"
                  onClick={() => {
                    clearWishlist();
                    setConfirmClear(false);
                    showNotice('Wyczyszczono listę ulubionych');
                  }}
                  className="px-3 py-1.5 rounded-lg font-bold text-white bg-red-600 hover:bg-red-700 cursor-pointer"
                >
                  Tak, wyczyść
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-3 py-1.5 rounded-lg font-bold text-slate-700 bg-white border border-[#DDD8CD] hover:bg-[#F0ECE4] cursor-pointer"
                >
                  Anuluj
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold text-slate-600 bg-white border border-[#DDD8CD] hover:text-red-700 hover:border-red-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Wyczyść listę</span>
              </button>
            )}
          </div>
        )}
      </div>

      {missingIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>
            {missingIds.length}{' '}
            {pluralPl(
              missingIds.length,
              'zapisany produkt nie jest już dostępny',
              'zapisane produkty nie są już dostępne',
              'zapisanych produktów nie jest już dostępnych'
            )}{' '}
            w sklepie.
          </span>
          <button
            type="button"
            onClick={() => missingIds.forEach(removeFromWishlist)}
            className="font-black underline hover:no-underline cursor-pointer"
          >
            Usuń z listy
          </button>
        </div>
      )}

      {loadError ? (
        <p role="alert" className="py-12 text-center text-sm text-red-700">
          Nie udało się wczytać produktów. Odśwież stronę i spróbuj ponownie.
        </p>
      ) : products === null && ids.length > 0 ? (
        <div className="flex justify-center items-center py-24" role="status">
          <Loader2 className="w-8 h-8 animate-spin text-purple-600" aria-hidden="true" />
          <span className="ml-3 font-bold text-sm text-slate-600">Ładowanie ulubionych...</span>
        </div>
      ) : items.length === 0 && missingIds.length > 0 ? null : items.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#EBE6DD] p-12 text-center space-y-4 shadow-xs">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center">
            <Heart className="w-7 h-7 text-rose-400" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-black text-slate-900">Nie masz jeszcze ulubionych produktów</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Kliknij serduszko na karcie produktu, aby zapisać go na później.
          </p>
          <Link
            to="/products"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl font-bold text-xs shadow-xs transition-colors"
          >
            <span>Przeglądaj produkty</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {items.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              fitProfile={fitProfile}
              rating={reviewSummaries.get(product.id)}
              onNotice={showNotice}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default WishlistPage;
