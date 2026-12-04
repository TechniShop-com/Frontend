import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Product } from '../types';
import { getProducts, getCategories } from '../services/api';
import { Zap, Loader2, Ruler, Search, X } from 'lucide-react';
import {
  FitFinderModal,
  loadSavedFitProfile,
  FitProfile,
} from '../components/FitFinderModal';
import { ProductCard } from '../components/ProductCard';
import { NoticeToast } from '../components/NoticeToast';
import { useNotice } from '../hooks/useNotice';
import { useReviewSummaries } from '../hooks/useReviewSummaries';
import { searchProductsFuzzy } from '../utils/fuzzySearch';
import { formatProductCount } from '../utils/plural';

const SORT_OPTIONS = [
  { value: 'default', label: 'Polecane' },
  { value: 'price-asc', label: 'Cena: od najniższej' },
  { value: 'price-desc', label: 'Cena: od najwyższej' },
  { value: 'name', label: 'Nazwa: A–Z' },
] as const;

type SortOption = (typeof SORT_OPTIONS)[number]['value'];

const isSortOption = (value: string | null): value is SortOption =>
  SORT_OPTIONS.some((option) => option.value === value);

const sortProducts = (items: Product[], sortBy: SortOption): Product[] => {
  if (sortBy === 'price-asc') return [...items].sort((a, b) => a.price - b.price);
  if (sortBy === 'price-desc') return [...items].sort((a, b) => b.price - a.price);
  if (sortBy === 'name') return [...items].sort((a, b) => a.title.localeCompare(b.title, 'pl'));
  return items;
};

const matchesCategory = (product: Product, category: string): boolean => {
  if (category === 'kobiety') return product.gender === 'WOMEN' || product.gender === 'UNISEX';
  if (category === 'mezczyzni') return product.gender === 'MEN' || product.gender === 'UNISEX';
  if (category === 'akcesoria') {
    const title = product.title.toLowerCase();
    return title.includes('plecak') || title.includes('butelka') || title.includes('czapka');
  }
  if (category !== 'all') return product.categoryId === category;
  return true;
};

const matchesBrand = (product: Product, brand: string): boolean => {
  if (brand === 'techni-schools') return product.brand === 'TECHNI_SCHOOLS';
  if (brand === 'techni-zdalni') return product.brand === 'TECHNI_ZDALNI';
  return true;
};

const selectClassName =
  'flex-1 sm:flex-none min-w-0 rounded-xl border border-[#DDD8CD] bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500';
const labelClassName = 'w-20 sm:w-auto shrink-0 text-sm font-semibold text-slate-700';

export const ProductsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryParam = searchParams.get('category') || 'all';
  const brandParam = searchParams.get('brand') || 'all';
  const querySearch = (searchParams.get('search') || '').trim();
  const rawSort = searchParams.get('sort');
  const sortBy: SortOption = isSortOption(rawSort) ? rawSort : 'default';
  const onlyAvailable = searchParams.get('available') === '1';

  const [notice, showNotice] = useNotice();
  const reviewSummaries = useReviewSummaries();

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [categories, setCategories] = useState<Awaited<ReturnType<typeof getCategories>>>([]);
  const [isFitFinderOpen, setIsFitFinderOpen] = useState(false);
  const [fitProfile, setFitProfile] = useState<FitProfile | null>(() => loadSavedFitProfile());

  useEffect(() => {
    const syncProfile = () => setFitProfile(loadSavedFitProfile());
    window.addEventListener('fitProfileUpdated', syncProfile);
    return () => window.removeEventListener('fitProfileUpdated', syncProfile);
  }, []);

  useEffect(() => {
    let isMounted = true;
    const loadProducts = async () => {
      try {
        setLoading(true);
        const [data, categoryData] = await Promise.all([getProducts(), getCategories()]);
        if (isMounted) {
          setProducts(data);
          setCategories(categoryData);
          setLoadError(false);
        }
      } catch (err) {
        console.error('Nie udało się pobrać katalogu:', err);
        if (isMounted) setLoadError(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    void loadProducts();
    return () => { isMounted = false; };
  }, []);

  // To samo wyszukiwanie z tolerancją literówek co w wyszukiwarce (Ctrl+K),
  // dzięki czemu „Zobacz wszystkie wyniki” pokazuje te same produkty.
  const search = useMemo(
    () => (querySearch ? searchProductsFuzzy(products, querySearch) : null),
    [products, querySearch]
  );

  const filteredProducts = useMemo(() => {
    const base = search ? search.results : products;
    const result = base.filter(
      (p) =>
        matchesCategory(p, categoryParam) &&
        matchesBrand(p, brandParam) &&
        (!onlyAvailable || (p.stock != null && p.stock > 0))
    );
    return sortProducts(result, sortBy);
  }, [products, search, categoryParam, brandParam, onlyAvailable, sortBy]);

  const updateParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  const suggestion =
    search?.hasFuzzyMatch &&
    search.suggestedCorrection &&
    search.suggestedCorrection.toLowerCase() !== querySearch.toLowerCase()
      ? search.suggestedCorrection
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <NoticeToast message={notice} />

      {categoryParam !== 'akcesoria' && (
        <div className="bg-white rounded-3xl p-4 sm:p-5 text-slate-900 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm border border-[#EBE6DD]">
          <div className="flex items-center space-x-3.5">
            <div className="w-10 h-10 rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center shrink-0">
              <Ruler className="w-5 h-5 text-purple-700" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black tracking-tight flex items-center space-x-2">
                <span>Nie wiesz jaki rozmiar wybrać?</span>
                {fitProfile && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Twój rozmiar FitFinder: {fitProfile.recommendedSize}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 font-medium">
                Podaj wzrost, wagę oraz preferowany krój, a kalkulator FitFinder dobierze odpowiedni rozmiar odzieży.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setIsFitFinderOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-purple-600 text-white hover:bg-purple-700 font-black text-xs shrink-0 flex items-center space-x-1.5 shadow-sm transition-all cursor-pointer"
          >
            <span>{fitProfile ? 'Zmień profil rozmiaru' : 'Uruchom Asystenta Rozmiaru'}</span>
          </button>
        </div>
      )}

      {querySearch && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h1 className="text-lg sm:text-xl font-black text-slate-900 tracking-tight flex items-center gap-2">
            <Search className="w-5 h-5 text-purple-600" aria-hidden="true" />
            <span>Wyniki dla „{querySearch}”</span>
          </h1>
          <button
            type="button"
            onClick={() => updateParam('search', null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-slate-600 bg-white border border-[#DDD8CD] hover:text-purple-700 hover:border-purple-300 transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Wyczyść wyszukiwanie</span>
          </button>
          {suggestion && (
            <p className="w-full text-xs text-slate-600">
              Uwzględniono podobne słowa. Szukasz:{' '}
              <button
                type="button"
                onClick={() => updateParam('search', suggestion)}
                className="font-black text-purple-700 hover:underline cursor-pointer"
              >
                {suggestion}
              </button>
              ?
            </p>
          )}
        </div>
      )}

      {!loading && !loadError && (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 sm:gap-x-5">
          <div className="flex items-center gap-2">
            <label htmlFor="product-category" className={labelClassName}>Kategoria</label>
            <select
              id="product-category"
              value={categoryParam}
              onChange={(event) => updateParam('category', event.target.value === 'all' ? null : event.target.value)}
              className={selectClassName}
            >
              <option value="all">Wszystkie produkty</option>
              <option value="kobiety">Kobiety</option>
              <option value="mezczyzni">Mężczyźni</option>
              <option value="akcesoria">Akcesoria</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="product-brand" className={labelClassName}>Kolekcja</label>
            <select
              id="product-brand"
              value={brandParam}
              onChange={(event) => updateParam('brand', event.target.value === 'all' ? null : event.target.value)}
              className={selectClassName}
            >
              <option value="all">Wszystkie kolekcje</option>
              <option value="techni-schools">Techni Schools</option>
              <option value="techni-zdalni">Techni Zdalni</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="product-sort" className={labelClassName}>Sortuj</label>
            <select
              id="product-sort"
              value={sortBy}
              onChange={(event) => updateParam('sort', event.target.value === 'default' ? null : event.target.value)}
              className={selectClassName}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 sm:contents">
            <label className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyAvailable}
                onChange={(event) => updateParam('available', event.target.checked ? '1' : null)}
                className="w-4 h-4 rounded border-[#DDD8CD] accent-purple-600"
              />
              <span>Tylko dostępne</span>
            </label>

            <p className="sm:ml-auto text-xs font-semibold text-slate-500" aria-live="polite">
              {formatProductCount(filteredProducts.length)}
            </p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center items-center py-24">
          <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
          <span className="ml-3 font-bold text-sm text-slate-600">Ładowanie produktów z bazy danych...</span>
        </div>
      ) : loadError ? (
        <p role="alert" className="py-12 text-center text-sm text-red-700">Nie udało się wczytać produktów. Odśwież stronę i spróbuj ponownie.</p>
      ) : filteredProducts.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#EBE6DD] p-12 text-center space-y-4 shadow-xs">
          <Zap className="w-12 h-12 mx-auto text-purple-400" />
          <h3 className="text-lg font-black text-slate-900">Brak produktów spełniających kryteria</h3>
          <p className="text-xs text-slate-500">Spróbuj zmienić kategorię lub wyczyścić wyszukiwanie.</p>
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer"
          >
            Pokaż wszystkie produkty
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.map((product) => (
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

      <FitFinderModal
        isOpen={isFitFinderOpen}
        onClose={() => setIsFitFinderOpen(false)}
      />
    </div>
  );
};

export default ProductsPage;
