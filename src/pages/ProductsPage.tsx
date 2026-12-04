import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Product } from '../types';
import { getProducts, getCategories } from '../services/api';
import { useCart } from '../context/CartContext';
import { ShoppingBag, Star, Zap, Check, Loader2, Heart, Ruler, UserCheck, Eye } from 'lucide-react';
import { QuickViewModal } from '../components/QuickViewModal';
import { getColorHex } from '../utils/color';
import {
  FitFinderModal,
  loadSavedFitProfile,
  supportsFitFinder,
  FitProfile,
} from '../components/FitFinderModal';

export const ProductsPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { addToCart } = useCart();

  const categoryParam = searchParams.get('category') || 'all';
  const brandParam = searchParams.get('brand') || 'all';
  const querySearch = searchParams.get('search') || '';
  const [sortBy] = useState<'default' | 'price-asc' | 'price-desc'>('default');
  const [quickNotice, setQuickNotice] = useState<string | null>(null);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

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

  const filteredProducts = useMemo(() => {
    let result = products.filter((p) => {
      let matchesCategory = true;
      if (categoryParam === 'kobiety') {
        matchesCategory = p.gender === 'WOMEN' || p.gender === 'UNISEX';
      } else if (categoryParam === 'mezczyzni') {
        matchesCategory = p.gender === 'MEN' || p.gender === 'UNISEX';
      } else if (categoryParam === 'akcesoria') {
        matchesCategory =
          p.title.toLowerCase().includes('plecak') ||
          p.title.toLowerCase().includes('butelka') ||
          p.title.toLowerCase().includes('czapka');
      } else if (categoryParam !== 'all') {
        matchesCategory = p.categoryId === categoryParam;
      }

      let matchesBrand = true;
      if (brandParam === 'techni-schools') {
        matchesBrand = p.brand === 'TECHNI_SCHOOLS';
      } else if (brandParam === 'techni-zdalni') {
        matchesBrand = p.brand === 'TECHNI_ZDALNI';
      }

      const matchesQuery =
        !querySearch ||
        p.title.toLowerCase().includes(querySearch.toLowerCase()) ||
        p.description.toLowerCase().includes(querySearch.toLowerCase());

      return matchesCategory && matchesBrand && matchesQuery;
    });

    if (sortBy === 'price-asc') {
      result = [...result].sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      result = [...result].sort((a, b) => b.price - a.price);
    }

    return result;
  }, [products, categoryParam, brandParam, querySearch, sortBy]);

  const handleCategorySelect = (cat: string) => {
    const next = new URLSearchParams(searchParams);
    if (cat === 'all') next.delete('category');
    else next.set('category', cat);
    setSearchParams(next);
  };

  const handleBrandSelect = (brand: string) => {
    const next = new URLSearchParams(searchParams);
    if (brand === 'all') next.delete('brand');
    else next.set('brand', brand);
    setSearchParams(next);
  };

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Toast Notice */}
      {quickNotice && (
        <div className="fixed bottom-6 right-6 z-50 bg-purple-600 text-white px-6 py-3 rounded-2xl shadow-2xl font-black text-xs flex items-center space-x-2 anim-wiggle">
          <Check className="w-5 h-5 text-yellow-300" />
          <span>{quickNotice}</span>
        </div>
      )}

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

      {!loading && !loadError && (
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="product-category" className="text-sm font-semibold text-slate-700">Kategoria</label>
          <select id="product-category" value={categoryParam}
            onChange={(event) => handleCategorySelect(event.target.value)}
            className="rounded-xl border border-[#DDD8CD] bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500">
            <option value="all">Wszystkie produkty</option>
            <option value="kobiety">Kobiety</option>
            <option value="mezczyzni">Mężczyźni</option>
            <option value="akcesoria">Akcesoria</option>
            {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <label htmlFor="product-brand" className="text-sm font-semibold text-slate-700 sm:ml-2">Kolekcja</label>
          <select id="product-brand" value={brandParam}
            onChange={(event) => handleBrandSelect(event.target.value)}
            className="rounded-xl border border-[#DDD8CD] bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-500">
            <option value="all">Wszystkie kolekcje</option>
            <option value="techni-schools">Techni Schools</option>
            <option value="techni-zdalni">Techni Zdalni</option>
          </select>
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
            onClick={() => setSearchParams({})}
            className="px-5 py-2.5 bg-purple-600 hover:bg-purple-700 active:bg-purple-800 text-white rounded-xl font-bold text-xs shadow-xs transition-colors cursor-pointer"
          >
            Pokaż wszystkie produkty
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {filteredProducts.map((product) => {
            const isWishlisted = wishlist.includes(product.id);

            return (
              <div
                key={product.id}
                onClick={() => navigate(`/product/${product.id}`)}
                className="group bg-white rounded-3xl border border-[#E7E2D8] hover:border-purple-300 p-4 sm:p-5 flex flex-col justify-between shadow-xs hover:shadow-xl hover:shadow-purple-950/8 hover:-translate-y-1 transition-all duration-300 cursor-pointer relative"
              >
                {/* Product Image Container (Modern 3:4 fashion ratio) */}
                <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#FAF7F2] border border-[#EBE6DD] mb-4">
                  <img
                    src={product.images?.[0] || product.imageUrl}
                    alt={product.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
                  />

                  {/* Badges on Image */}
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

                  {/* Quick Size Picker on Hover (Reserved / Zara / Gymshark style) */}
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
                      {product.colors.length > 3 && (
                        <span className="text-[9px] font-bold text-slate-400">+{product.colors.length - 3}</span>
                      )}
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
                    {product.stock == null ? (
                      <span className="text-xs text-slate-600">Dostępność niepotwierdzona</span>
                    ) : product.stock <= 0 ? (
                      <span className="text-[10px] font-black text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                        Wyprzedane
                      </span>
                    ) : product.stock <= 10 ? (
                      <span className="text-[10px] font-black text-amber-800 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                        Ostatnie {product.stock} szt.!
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                        Darmowa od 200 zł
                      </span>
                    )}
                  </div>
                </div>

                {/* Primary Action Button */}
                <div className="pt-3.5">
                  <button
                    onClick={(e) => handleQuickAdd(e, product)}
                    disabled={product.stock == null || product.stock <= 0}
                    className={`w-full py-2.5 px-3 rounded-xl font-black text-xs flex items-center justify-center space-x-1.5 transition-colors ${
                      (product.stock == null || product.stock <= 0)
                        ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                        : "text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 shadow-xs cursor-pointer"
                    }`}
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
export default ProductsPage;
