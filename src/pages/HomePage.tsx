import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Product } from '../types';
import { getProducts } from '../services/api';
import { getProductImagePublicUrl } from '../lib/supabase';
import {
  ShoppingBag,
  Star,
  Zap,
  Check,
  ArrowRight,
  Loader2,
  Heart,
  Ruler,
  UserCheck,
  GraduationCap,
  Laptop,
  Eye,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { HeroSlider } from '../components/HeroSlider';
import { QuickViewModal } from '../components/QuickViewModal';
import { getColorHex } from '../utils/color';
import {
  FitFinderModal,
  loadSavedFitProfile,
  supportsFitFinder,
  FitProfile,
} from '../components/FitFinderModal';

interface HomePageProps {
  activeBrand?: string;
}

export const HomePage: React.FC<HomePageProps> = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addToCart } = useCart();
  const querySearch = searchParams.get('search') || '';
  const categoryParam = searchParams.get('category') || 'all';

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [isFitFinderOpen, setIsFitFinderOpen] = useState(false);
  const [fitProfile, setFitProfile] = useState<FitProfile | null>(() => loadSavedFitProfile());
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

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

  const handleQuickAdd = async (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    if (product.stock == null || product.stock <= 0) return;
    await addToCart(product, product.colors[0] || 'Domyślny', product.sizes[0] || 'M');
    setQuickNotice(`Dodano "${product.title}" do koszyka!`);
    setTimeout(() => setQuickNotice(null), 2500);
  };

  const handleQuickSizeAdd = async (e: React.MouseEvent, product: Product, size: string) => {
    e.stopPropagation();
    if (product.stock == null || product.stock <= 0) return;
    await addToCart(product, product.colors[0] || 'Domyślny', size);
    setQuickNotice(`Dodano "${product.title}" (${size}) do koszyka!`);
    setTimeout(() => setQuickNotice(null), 2500);
  };

  const handleOpenQuickView = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    setQuickViewProduct(product);
  };

  const toggleWishlist = (e: React.MouseEvent, productId: string) => {
    e.stopPropagation();
    setWishlist((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  return (
    <div className="space-y-12 pb-16">
      {/* HERO BANNER SLIDER WITH OVERLAY TEXT */}
      <section className="w-[95%] mx-auto pt-6">
        <HeroSlider />
      </section>

      {/* QUICK NOTICE TOAST */}
      {quickNotice && (
        <div className="fixed bottom-6 right-6 z-50 bg-purple-600 text-white px-6 py-3 rounded-2xl shadow-2xl font-black text-xs flex items-center space-x-2 anim-wiggle">
          <Check className="w-5 h-5 text-yellow-300" />
          <span>{quickNotice}</span>
        </div>
      )}

      {/* BRAND SHOWCASE BANNERS (Techni Schools & Techni Zdalni) */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Banner 1: Techni Schools */}
        <Link
          to="/products?brand=techni-schools"
          className="group relative focus:outline-none focus-visible:ring-4 focus-visible:ring-purple-400/60 rounded-3xl overflow-hidden bg-slate-950 border border-[#E2DDD3] shadow-md hover:shadow-xl hover:shadow-purple-950/15 transition-all duration-300 cursor-pointer min-h-[200px] sm:min-h-[240px] flex items-center"
        >
          <img
            src={getProductImagePublicUrl('photo-1556905055-8f358a7a47b2.avif')}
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
            src={getProductImagePublicUrl('photo-1527719327859-c6ce80353573.avif')}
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
            {filteredProducts.slice(0, 4).map((product) => {
              const isWishlisted = wishlist.includes(product.id);

              return (
                <div
                  key={product.id}
                  onClick={() => navigate(`/product/${product.id}`)}
                  className="group bg-white rounded-3xl border border-[#E7E2D8] hover:border-purple-300 p-4 sm:p-5 flex flex-col justify-between shadow-xs hover:shadow-xl hover:shadow-purple-950/8 hover:-translate-y-1 transition-all duration-300 cursor-pointer relative"
                >
                  {/* Product Image Container (3:4 ratio) */}
                  <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#FAF7F2] border border-[#EBE6DD] mb-4">
                    <img
                      src={product.images?.[0] || product.imageUrl}
                      alt={product.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                    />

                    {/* Gender Badge */}
                    <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-10">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-purple-600 text-white shadow-xs">
                        {product.gender === 'WOMEN'
                          ? 'Damskie'
                          : product.gender === 'MEN'
                          ? 'Męskie'
                          : 'Unisex'}
                      </span>

                      {fitProfile &&
                        supportsFitFinder(product) &&
                        product.sizes.includes(fitProfile.recommendedSize) && (
                          <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-600 text-white shadow-xs flex items-center space-x-1">
                            <UserCheck className="w-2.5 h-2.5" />
                            <span>Twój rozmiar: {fitProfile.recommendedSize}</span>
                          </span>
                        )}
                    </div>

                    {/* Wishlist Heart Button */}
                    <button
                      type="button"
                      onClick={(e) => toggleWishlist(e, product.id)}
                      className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 shadow-xs cursor-pointer ${
                        isWishlisted
                          ? 'bg-rose-50 text-rose-600 scale-110'
                          : 'bg-white/90 text-slate-400 hover:text-rose-500 hover:scale-110'
                      }`}
                      title={isWishlisted ? 'Usuń z listy życzeń' : 'Dodaj do listy życzeń'}
                      aria-label={isWishlisted ? `Usuń z listy życzeń: ${product.title}` : `Dodaj do listy życzeń: ${product.title}`}
                    >
                      <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current text-rose-500' : ''}`} aria-hidden="true" />
                    </button>

                    {/* Quick View Button (Top Right under Heart) */}
                    <button
                      type="button"
                      onClick={(e) => handleOpenQuickView(e, product)}
                      className="absolute top-[46px] right-2.5 z-20 w-8 h-8 rounded-full bg-white/90 hover:bg-white text-slate-600 hover:text-purple-600 flex items-center justify-center transition-all duration-200 shadow-xs hover:scale-110 cursor-pointer"
                      title="Szybki podgląd"
                      aria-label={`Szybki podgląd: ${product.title}`}
                    >
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    </button>

                    {/* Quick View Center Button on Hover */}
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all duration-300 pointer-events-none z-20"
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => handleOpenQuickView(e, product)}
                        className="pointer-events-none group-hover:pointer-events-auto px-4 py-2 rounded-full bg-white/95 backdrop-blur-md hover:bg-purple-600 text-slate-800 hover:text-white font-black text-[11px] shadow-xl hover:shadow-purple-950/20 flex items-center space-x-1.5 transition-all transform translate-y-2 group-hover:translate-y-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>SZYBKI PODGLĄD</span>
                      </button>
                    </div>

                    {/* Brand Tag Bottom Right */}
                    <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-[#FAF7F2]/95 text-purple-900 shadow-xs border border-[#E2DDD3] z-10">
                      {product.brand === 'TECHNI_ZDALNI' ? 'Techni Zdalni' : 'Techni Schools'}
                    </span>

                    {/* Quick Size Picker on Hover */}
                    {product.stock != null && product.stock > 0 && product.sizes && product.sizes.length > 0 && (
                      <div className="absolute inset-x-2 bottom-2 z-20 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-1.5 group-hover:translate-y-0 flex items-center justify-center gap-1 bg-white/95 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 shadow-md">
                        <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider mr-0.5">
                          Rozmiar:
                        </span>
                        {product.sizes.map((sz) => (
                          <button
                            key={sz}
                            onClick={(e) => handleQuickSizeAdd(e, product, sz)}
                            className={`min-w-6 h-6 px-1.5 text-[10px] font-black rounded-md transition-all flex items-center justify-center hover:scale-105 active:scale-95 ${
                              supportsFitFinder(product) && fitProfile?.recommendedSize === sz
                                ? 'bg-emerald-600 text-white border border-emerald-700'
                                : 'bg-[#FAF7F2] hover:bg-purple-600 hover:text-white text-slate-800 border border-[#DDD8CD]'
                            }`}
                            title={`Kup rozmiar ${sz}`}
                          >
                            {sz}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Info & Rating */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-1 text-yellow-500 text-xs font-bold">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star key={s} className="w-3 h-3 fill-current" />
                        ))}
                        <span className="text-slate-400 text-[10px] font-normal ml-1">(5.0)</span>
                      </div>

                      {/* Color Swatch Dots */}
                      <div className="flex items-center space-x-1.5" title={`Kolory: ${product.colors.join(', ')}`}>
                        {product.colors.slice(0, 3).map((col) => (
                          <span
                            key={col}
                            className="w-3 h-3 rounded-full border border-slate-300 shadow-2xs inline-block"
                            style={{ backgroundColor: getColorHex(col) }}
                          />
                        ))}
                      </div>
                    </div>

                    <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-purple-700 transition-colors line-clamp-1">
                      {product.title}
                    </h3>
                    <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed font-medium">
                      {product.description}
                    </p>

                    <div className="pt-1 flex items-baseline justify-between">
                      <span className="text-lg font-black text-slate-900">
                        {product.price.toFixed(2)} <span className="text-xs font-bold">zł</span>
                      </span>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                        Darmowa od 200 zł
                      </span>
                    </div>
                  </div>

                  {/* Primary Action Button */}
                  <div className="pt-3.5">
                    <button
                      onClick={(e) => handleQuickAdd(e, product)}
                      disabled={product.stock == null || product.stock <= 0}
                      className="w-full py-2.5 px-3 rounded-xl font-black text-xs text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 shadow-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{product.stock == null ? "DOSTĘPNOŚĆ NIEPOTWIERDZONA" : product.stock <= 0 ? "BRAK W MAGAZYNIE" : "DODAJ DO KOSZYKA"}</span>
                    </button>
                  </div>
                </div>
              );
            })}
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

      <QuickViewModal
        product={quickViewProduct}
        isOpen={!!quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
};
