import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  X,
  ArrowRight,
  CornerDownLeft,
  ShoppingBag,
  Clock,
  Layers,
} from 'lucide-react';
import { Product } from '../types';
import { getProducts } from '../services/api';
import { searchProductsFuzzy } from '../utils/fuzzySearch';
import { useLayer } from '../hooks/useLayer';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const POPULAR_TAGS = [
  'Bluza Hoodie',
  'Koszulka Polo',
  'Plecak 24L',
  'Techni Zdalni',
  'Techni Schools',
  'Oversize',
  'Butelka',
];

export const SearchModal: React.FC<SearchModalProps> = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [products, setProducts] = useState<Product[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  // Każda zmiana zapytania (wpisanie, tag, podpowiedź, wyczyszczenie) zaczyna wybór od
  // pierwszego wyniku — inaczej indeks mógł wskazywać poza krótszą listę wyników.
  const changeQuery = (value: string) => {
    setQuery(value);
    setSelectedIndex(0);
  };
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Load only products currently published in the catalogue.
  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    const fetchProducts = async () => {
      setCatalogLoading(true);
      setCatalogError(false);
      try {
        const data = await getProducts();
        if (isMounted) setProducts(data);
      } catch {
        if (isMounted) { setProducts([]); setCatalogError(true); }
      } finally {
        if (isMounted) setCatalogLoading(false);
      }
    };
    fetchProducts();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Autofocus przy otwarciu
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      setSelectedIndex(0);
    } else {
      changeQuery('');
    }
  }, [isOpen]);

  // Blokada przewijania tła — wspólna dla wszystkich warstw (zob. lib/layerStack)
  const isTopLayer = useLayer(isOpen);

  // Filtrowanie produktów na żywo z tolerancją literówek (Fuzzy Search)
  const deferredQuery = useDeferredValue(query);
  const searchResult = useMemo(() => {
    return searchProductsFuzzy(products, deferredQuery);
  }, [products, deferredQuery]);

  const filteredProducts = searchResult.results;
  // Wyniki mogą się zmienić także bez zmiany zapytania (np. doczytany katalog), więc
  // czytamy indeks zawsze przycięty do długości listy.
  const activeIndex = filteredProducts.length ? Math.min(selectedIndex, filteredProducts.length - 1) : -1;
  const suggestedCorrection = searchResult.suggestedCorrection;
  const hasFuzzyMatch = searchResult.hasFuzzyMatch;

  // Esc zamyka tylko wyszukiwarkę (faza capture, aby niższe warstwy, np. koszyk, nie zamknęły się razem z nią)
  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || !isTopLayer()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', handleEscape, true);
    return () => window.removeEventListener('keydown', handleEscape, true);
  }, [isOpen, onClose, isTopLayer]);

  // Obsługa nawigacji klawiaturą (góra / dół / enter) — tylko gdy fokus jest w polu wyszukiwania
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;
      if (e.target !== inputRef.current) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filteredProducts.length > 0) {
          setSelectedIndex((activeIndex + 1) % filteredProducts.length);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filteredProducts.length > 0) {
          setSelectedIndex((activeIndex - 1 + filteredProducts.length) % filteredProducts.length);
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (activeIndex >= 0) {
          handleSelectProduct(filteredProducts[activeIndex].id);
        } else if (query.trim()) {
          handleViewAll();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filteredProducts, activeIndex, query]);

  // Scroll do wybranego elementu na klawiaturze
  useEffect(() => {
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeIndex]);

  const handleSelectProduct = (productId: string) => {
    onClose();
    navigate(`/product/${productId}`);
  };

  const handleViewAll = () => {
    if (query.trim()) {
      onClose();
      navigate(`/products?search=${encodeURIComponent(query.trim())}`);
    }
  };

  const highlightMatch = (text: string, term: string, suggestion?: string) => {
    const rawTarget = term.trim();
    if (!rawTarget && !suggestion) return text;
    const target =
      suggestion && text.toLowerCase().includes(suggestion.toLowerCase()) ? suggestion : rawTarget;
    if (!target) return text;

    try {
      const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
      return (
        <>
          {parts.map((part, i) =>
            part.toLowerCase() === target.toLowerCase() ? (
              <mark key={i} className="bg-purple-200 text-purple-950 font-black rounded-xs px-0.5">
                {part}
              </mark>
            ) : (
              part
            )
          )}
        </>
      );
    } catch {
      return text;
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[150] overflow-y-auto">
      {/* Tło z efektem rozmycia */}
      <div
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity duration-200 animate-in fade-in"
      />

      <div className="min-h-full flex items-start justify-center p-4 sm:p-6 lg:p-10">
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Wyszukiwarka produktów"
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full max-w-2xl bg-[#FAF8F5] border border-[#E3DDD2] rounded-3xl shadow-2xl overflow-hidden mt-6 sm:mt-12 animate-in zoom-in-95 fade-in duration-200"
        >
          {/* Pasek Wyszukiwania */}
          <div className="relative border-b border-[#E3DDD2] bg-white px-5 py-4 flex items-center space-x-3">
            <Search className="w-5 h-5 text-purple-600 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              aria-label="Szukaj produktów"
              aria-controls="search-results-listbox"
              aria-activedescendant={query.trim() && activeIndex >= 0 ? `search-option-${activeIndex}` : undefined}
              value={query}
              onChange={(e) => {
                changeQuery(e.target.value);
              }}
              placeholder="Szukaj produktów, np. bluza, polo, plecak..."
              className="w-full text-base sm:text-lg font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
            />
            {query && (
              <button
                onClick={() => {
                  changeQuery('');
                  inputRef.current?.focus();
                }}
                className="w-7 h-7 rounded-full bg-[#EFECE4] hover:bg-[#E3DDD2] text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
                title="Wyczyść"
                aria-label="Wyczyść wyszukiwanie"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={onClose}
              className="px-2.5 py-1 text-[11px] font-black uppercase text-slate-500 bg-[#FAF7F2] hover:bg-[#EFECE4] rounded-lg border border-[#DDD8CD] transition-colors cursor-pointer hidden sm:block"
            >
              ESC
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Zamknij wyszukiwarkę"
              className="w-7 h-7 shrink-0 text-slate-500 bg-[#FAF7F2] hover:bg-[#EFECE4] rounded-lg border border-[#DDD8CD] transition-colors cursor-pointer flex items-center justify-center sm:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Treść okna wyszukiwania */}
          <div className="max-h-[60vh] overflow-y-auto p-4 sm:p-5">
            {/* Widok początkowy: brak zapytania */}
            {catalogLoading ? (
              <p role="status" className="py-8 text-center text-sm text-slate-600">Wczytywanie produktów…</p>
            ) : catalogError ? (
              <p role="alert" className="py-8 text-center text-sm text-red-700">Nie udało się wczytać produktów. Zamknij wyszukiwarkę i spróbuj ponownie.</p>
            ) : !query.trim() ? (
              <div className="space-y-6 py-2">
                {/* Popularne wyszukiwania */}
                <div>
                  <div className="flex items-center space-x-2 text-xs font-black text-purple-700 uppercase tracking-wider mb-3">
                    <span>Popularne wyszukiwania</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {POPULAR_TAGS.map((tag) => (
                      <button
                        key={tag}
                        onClick={() => {
                          changeQuery(tag);
                          inputRef.current?.focus();
                        }}
                        className="px-3.5 py-1.5 rounded-full text-xs font-extrabold bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700 border border-[#DDD8CD] hover:border-purple-300 transition-all hover:scale-105 active:scale-95 shadow-2xs cursor-pointer flex items-center space-x-1.5"
                      >
                        <Search className="w-3 h-3 text-slate-400" />
                        <span>{tag}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Polecane produkty / Bestsellery */}
                <div className="pt-2 border-t border-[#EAE4D9]">
                  <div className="flex items-center space-x-2 text-xs font-black text-slate-700 uppercase tracking-wider mb-3">
                    <span>Polecane Bestsellery Techni</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {products.slice(0, 2).map((item) => (
                      <div
                        key={item.id}
                        onClick={() => handleSelectProduct(item.id)}
                        className="group flex items-center space-x-3 p-2.5 rounded-2xl bg-white hover:bg-purple-50/50 border border-[#E3DDD2] hover:border-purple-300 transition-all cursor-pointer shadow-2xs hover:shadow-xs"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          loading="lazy"
                          decoding="async"
                          className="w-14 h-14 rounded-xl object-cover border border-[#EBE6DD] group-hover:scale-105 transition-transform shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-black text-slate-900 group-hover:text-purple-700 truncate transition-colors">
                            {item.title}
                          </h4>
                          <span className="text-[10px] font-bold text-slate-400 block">
                            {item.brand === 'TECHNI_ZDALNI' ? 'Techni Zdalni' : 'Techni Schools'}
                          </span>
                          <span className="text-xs font-black text-purple-700 mt-0.5 inline-block">
                            {item.price.toFixed(2)} zł
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : filteredProducts.length === 0 ? (
              /* Brak wyników */
              <div className="text-center py-12 px-4 space-y-3">
                <div className="w-14 h-14 rounded-full bg-purple-50 text-purple-600 border border-purple-200 flex items-center justify-center mx-auto shadow-2xs">
                  <ShoppingBag className="w-6 h-6 text-purple-400" />
                </div>
                <h3 className="text-base font-black text-slate-900">
                  Brak wyników dla „{query}”
                </h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto font-medium">
                  Sprawdź, czy nie ma literówki lub spróbuj wpisać bardziej ogólne hasło (np. <em>bluza</em>, <em>polo</em>, <em>plecak</em>).
                </p>
                <div className="pt-2">
                  <button
                    onClick={() => {
                      changeQuery('');
                      inputRef.current?.focus();
                    }}
                    className="text-xs font-bold text-purple-700 hover:underline cursor-pointer"
                  >
                    Wyczyść wyszukiwanie
                  </button>
                </div>
              </div>
            ) : (
              /* Lista znalezionych produktów na żywo */
              <div>
                {/* Inteligentny baner autokorekty przy wykryciu literówki lub synonimu */}
                {suggestedCorrection &&
                  query.trim().toLowerCase() !== suggestedCorrection.toLowerCase() && (
                    <div className="mb-3.5 p-3 sm:p-3.5 rounded-2xl bg-gradient-to-r from-purple-50 via-indigo-50 to-purple-50 border border-purple-200/90 flex items-center justify-between shadow-2xs animate-in fade-in duration-200">
                      <div className="flex items-center space-x-2.5 text-xs text-purple-950">
                        <span className="text-base select-none shrink-0">💡</span>
                        <span>
                          Czy chodziło Ci o:{' '}
                          <button
                            type="button"
                            onClick={() => {
                              changeQuery(suggestedCorrection);
                              inputRef.current?.focus();
                            }}
                            className="font-black text-purple-700 underline hover:text-purple-900 cursor-pointer text-xs"
                          >
                            {suggestedCorrection}
                          </button>
                          ?
                        </span>
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-purple-700 bg-white px-2.5 py-0.5 rounded-full border border-purple-200 shadow-2xs shrink-0">
                        Wykryto literówkę
                      </span>
                    </div>
                  )}

                <div className="space-y-2" ref={listRef}>
                  <div className="px-2 pb-1 text-[11px] font-black uppercase tracking-wider text-slate-400 flex items-center justify-between">
                    <span>Produkty ({filteredProducts.length})</span>
                    <span className="text-[10px] lowercase font-normal text-slate-400">
                      Użyj ↑↓ i Enter
                    </span>
                  </div>

                  <div id="search-results-listbox" role="listbox" aria-label="Wyniki wyszukiwania" className="space-y-2">
                  {filteredProducts.map((item, idx) => {
                    const isSelected = idx === activeIndex;
                    return (
                      <div
                        key={item.id}
                        id={`search-option-${idx}`}
                        data-index={idx}
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => handleSelectProduct(item.id)}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        className={`group flex items-center justify-between p-3 rounded-2xl transition-all cursor-pointer border ${
                          isSelected
                            ? 'bg-purple-600 text-white border-purple-600 shadow-md translate-x-1'
                            : 'bg-white hover:bg-purple-50/50 text-slate-900 border-[#E5E0D6]'
                        }`}
                      >
                        <div className="flex items-center space-x-3.5 min-w-0">
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            loading="lazy"
                            decoding="async"
                            className="w-12 h-12 rounded-xl object-cover shrink-0 border border-[#E3DDD2] bg-[#FAF7F2]"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center space-x-2">
                              <span
                                className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-purple-100 text-purple-700'
                                }`}
                              >
                                {item.gender === 'WOMEN'
                                  ? 'Damskie'
                                  : item.gender === 'MEN'
                                  ? 'Męskie'
                                  : 'Unisex'}
                              </span>
                              <span
                                className={`text-[10px] font-bold ${
                                  isSelected ? 'text-purple-200' : 'text-slate-400'
                                }`}
                              >
                                {item.brand === 'TECHNI_ZDALNI' ? 'Techni Zdalni' : 'Techni Schools'}
                              </span>
                            </div>

                            <h4
                              className={`text-xs sm:text-sm font-extrabold truncate mt-0.5 ${
                                isSelected ? 'text-white' : 'text-slate-900'
                              }`}
                            >
                              {highlightMatch(item.title, query, suggestedCorrection)}
                            </h4>
                          </div>
                        </div>

                      <div className="flex items-center space-x-3 shrink-0 pl-3">
                        <span
                          className={`text-xs sm:text-sm font-black ${
                            isSelected ? 'text-yellow-300' : 'text-slate-900'
                          }`}
                        >
                          {item.price.toFixed(2)} zł
                        </span>
                        <div
                          className={`w-7 h-7 rounded-xl flex items-center justify-center transition-transform ${
                            isSelected
                              ? 'bg-white/20 text-white translate-x-0.5'
                              : 'text-slate-400 group-hover:text-purple-600'
                          }`}
                        >
                          <ArrowRight className="w-4 h-4" />
                        </div>
                      </div>
                    </div>
                  );
                })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Dolny pasek podsumowujący */}
          {query.trim() && filteredProducts.length > 0 && (
            <div className="border-t border-[#E3DDD2] bg-[#EFECE4] px-5 py-3 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-600">
                Liczba trafień: <strong className="text-purple-700">{filteredProducts.length}</strong>
              </span>
              <button
                onClick={handleViewAll}
                className="inline-flex items-center space-x-1.5 font-black text-purple-700 hover:text-purple-900 hover:underline cursor-pointer"
              >
                <span>Zobacz wszystkie w katalogu</span>
                <CornerDownLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
