import React, { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Product } from '../types';
import { getProducts } from '../services/api';
import {
  Zap,
  ArrowRight,
  Loader2,
  Ruler,
  GraduationCap,
  Laptop,
} from 'lucide-react';
import { HeroSlider } from '../components/HeroSlider';
import {
  FitFinderModal,
  loadSavedFitProfile,
  FitProfile,
} from '../components/FitFinderModal';
import { ProductCard } from '../components/ProductCard';
import { NoticeToast } from '../components/NoticeToast';
import { useNotice } from '../hooks/useNotice';
import { useReviewSummaries } from '../hooks/useReviewSummaries';

interface HomePageProps {
  activeBrand?: string;
}

export const HomePage: React.FC<HomePageProps> = () => {
  const [searchParams] = useSearchParams();
  const querySearch = searchParams.get('search') || '';
  const categoryParam = searchParams.get('category') || 'all';

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [notice, showNotice] = useNotice();
  const reviewSummaries = useReviewSummaries();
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
        const data = await getProducts();
        if (isMounted) {
          setProducts(data);
          setLoadError(false);
        }
      } catch (err) {
        console.error('Nie udało się pobrać produktów:', err);
        if (isMounted) setLoadError(true);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    loadProducts();
    return () => {
      isMounted = false;
    };
  }, []);

  const filteredProducts = products.filter((p) => {
    let matchesCategory = true;
    if (categoryParam === 'kobiety') {
      matchesCategory = p.gender === 'WOMEN' || p.gender === 'UNISEX';
    } else if (categoryParam === 'mezczyzni') {
      matchesCategory = p.gender === 'MEN' || p.gender === 'UNISEX';
    }
    const matchesQuery =
      !querySearch ||
      p.title.toLowerCase().includes(querySearch.toLowerCase()) ||
      p.description.toLowerCase().includes(querySearch.toLowerCase());
    return matchesCategory && matchesQuery;
  });

  return (
    <div className="space-y-12 pb-16">
      {/* HERO BANNER SLIDER WITH OVERLAY TEXT */}
      <section className="w-[95%] mx-auto pt-6">
        <HeroSlider />
      </section>

      {/* QUICK NOTICE TOAST */}
      <NoticeToast message={notice} />

      {/* BRAND SHOWCASE BANNERS (Techni Schools & Techni Zdalni) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Banner 1: Techni Schools */}
        <Link
          to="/products?brand=techni-schools"
          className="group relative focus:outline-none focus-visible:ring-4 focus-visible:ring-purple-400/60 rounded-3xl overflow-hidden bg-slate-950 border border-[#E2DDD3] shadow-md hover:shadow-xl hover:shadow-purple-950/15 transition-all duration-300 cursor-pointer min-h-[200px] sm:min-h-[240px] flex items-center"
        >
          <img
            src="https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=1600&q=80"
            alt=""
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40 group-hover:scale-105 group-hover:opacity-50 transition-all duration-700 ease-out"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-950/80 sm:via-slate-950/60 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent" />

          <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl space-y-3">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-purple-600/30 border border-purple-400/30 text-purple-200 text-[11px] font-black uppercase tracking-wider backdrop-blur-md">
              <GraduationCap className="w-3.5 h-3.5 text-purple-300" />
              <span>Kolekcja Stacjonarna</span>
            </div>
            <h3 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
              Sekcja <span className="text-purple-300">Techni Schools</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 font-medium leading-relaxed max-w-xl">
              Klasyczna linia szkolna: bluzy hoodie z haftem, polo premium i akcesoria stworzone z myślą o uczniach szkół stacjonarnych.
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-purple-600 group-hover:bg-purple-700 text-white font-black text-xs shadow-md transition-all group-hover:translate-x-1">
                <span>Przeglądaj Techni Schools</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </div>
        </Link>

        {/* Banner 2: Techni Zdalni */}
        <Link
          to="/products?brand=techni-zdalni"
          className="group relative focus:outline-none focus-visible:ring-4 focus-visible:ring-purple-400/60 rounded-3xl overflow-hidden bg-slate-950 border border-[#E2DDD3] shadow-md hover:shadow-xl hover:shadow-indigo-950/15 transition-all duration-300 cursor-pointer min-h-[200px] sm:min-h-[240px] flex items-center"
        >
          <img
            src="https://images.unsplash.com/photo-1527719327859-c6ce80353573?auto=format&fit=crop&w=1600&q=80"
            alt=""
            className="absolute inset-0 w-full h-full object-cover object-center opacity-40 group-hover:scale-105 group-hover:opacity-50 transition-all duration-700 ease-out"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#060e1e] via-[#060e1e]/85 sm:via-[#060e1e]/65 to-transparent" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#060e1e]/80 via-transparent to-transparent" />

          <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl space-y-3">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full bg-indigo-600/30 border border-indigo-400/30 text-indigo-200 text-[11px] font-black uppercase tracking-wider backdrop-blur-md">
              <Laptop className="w-3.5 h-3.5 text-indigo-300" />
              <span>Tech & Remote Edition</span>
            </div>
            <h3 className="text-2xl sm:text-4xl font-black text-white tracking-tight leading-tight">
              Sekcja <span className="text-indigo-300">Techni Zdalni</span>
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 font-medium leading-relaxed max-w-xl">
              Modne kroje oversize, przewiewne t-shirty dev oraz plecaki na laptopa 24L przygotowane dla uczniów platformy zdalnej.
            </p>
            <div className="pt-1">
              <span className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-indigo-600 group-hover:bg-indigo-700 text-white font-black text-xs shadow-md transition-all group-hover:translate-x-1">
                <span>Przeglądaj Techni Zdalni</span>
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </div>
        </Link>
      </section>

      {/* FEATURED PRODUCTS SECTION */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2D8] pb-4">
          <div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center space-x-2">
              <Zap className="w-5 h-5 text-purple-600" />
              <span>Bestsellery i Nowości</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1 font-medium">
              Oficjalna linia odzieży Techni Schools i Techni Zdalni.
            </p>
          </div>

          <div className="flex items-center space-x-4">
            <button
              type="button"
              onClick={() => setIsFitFinderOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-black text-xs flex items-center space-x-1.5 shadow-xs transition-all cursor-pointer"
            >
              <Ruler className="w-3.5 h-3.5 text-yellow-300" />
              <span>
                {fitProfile
                  ? `Twój rozmiar FitFinder: ${fitProfile.recommendedSize}`
                  : 'Dobierz rozmiar FitFinder'}
              </span>
            </button>

            <Link
              to="/products"
              className="text-xs font-black text-purple-700 hover:text-purple-900 flex items-center space-x-1 hover:underline"
            >
              <span>Zobacz wszystko</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Loading Spinner / Product Grid */}
        {loading && products.length === 0 ? (
          <div className="flex justify-center items-center py-16">
            <Loader2 className="w-8 h-8 animate-spin text-purple-600" />
            <span className="ml-3 font-bold text-sm text-slate-600">Ładowanie produktów z bazy...</span>
          </div>
        ) : loadError ? (
          <p role="alert" className="py-12 text-center text-sm text-red-700">Nie udało się wczytać produktów. Odśwież stronę i spróbuj ponownie.</p>
        ) : filteredProducts.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-600">Brak produktów do wyświetlenia.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filteredProducts.slice(0, 4).map((product) => (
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

        {/* Bottom CTA to full products page */}
        <div className="text-center pt-4">
          <Link
            to="/products"
            className="inline-flex items-center space-x-2 px-8 py-3.5 bg-white border border-[#DDD8CD] text-purple-700 hover:bg-[#F0ECE4] rounded-2xl font-black text-xs shadow-xs hover:scale-105 transition-all"
          >
            <span>ZOBACZ WSZYSTKIE PRODUKTY</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </section>

      <FitFinderModal
        isOpen={isFitFinderOpen}
        onClose={() => setIsFitFinderOpen(false)}
      />
    </div>
  );
};
