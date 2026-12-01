import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowLeft, PackageSearch, ShoppingBag } from 'lucide-react';
import { getProducts } from '../services/api';
import { searchProductsFuzzy } from '../utils/fuzzySearch';
import { Product } from '../types';

// Zamienia ścieżkę typu "/bluza-czarna_meska" na zapytanie "bluza czarna meska"
const pathToQuery = (pathname: string): string => {
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // niepoprawne kodowanie — używamy surowej ścieżki
  }
  return decoded
    .split('/')
    .filter((segment) => segment && !/^\d+$/.test(segment))
    .join(' ')
    .replace(/[-_+.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

export const NotFoundPage: React.FC = () => {
  const { pathname } = useLocation();
  const query = useMemo(() => pathToQuery(pathname), [pathname]);
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [wobble, setWobble] = useState(false);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Nie znaleziono strony · TechniShop';
    return () => {
      document.title = previousTitle;
    };
  }, []);

  useEffect(() => {
    if (query.length < 3) {
      setSuggestions([]);
      return;
    }
    let active = true;
    getProducts()
      .then((products) => {
        if (!active) return;
        const visible = products.filter((p) => p.isActive !== false);
        setSuggestions(searchProductsFuzzy(visible, query).results.slice(0, 3));
      })
      .catch(() => {
        if (active) setSuggestions([]);
      });
    return () => {
      active = false;
    };
  }, [query]);

  const shake = () => {
    setWobble(false);
    // restart animacji w następnej klatce
    requestAnimationFrame(() => setWobble(true));
  };

  return (
    <div className="max-w-3xl mx-auto w-full px-4 py-16 sm:py-24 text-center">
      <style>{`
        @keyframes ts-box-wobble {
          0%, 100% { transform: rotate(0deg); }
          20% { transform: rotate(-9deg) translateY(-4px); }
          40% { transform: rotate(7deg); }
          60% { transform: rotate(-4deg) translateY(-2px); }
          80% { transform: rotate(2deg); }
        }
        @keyframes ts-box-float {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-6px); }
        }
        @media (prefers-reduced-motion: reduce) {
          .ts-box, .ts-box-inner { animation: none !important; }
        }
      `}</style>

      <button
        type="button"
        onClick={shake}
        aria-label="Potrząśnij paczką"
        className="ts-box mx-auto mb-8 block focus:outline-none focus-visible:ring-4 focus-visible:ring-purple-300 rounded-3xl"
        style={{ animation: 'ts-box-float 3.5s ease-in-out infinite' }}
      >
        <div
          className="ts-box-inner relative w-32 h-32 sm:w-36 sm:h-36 rounded-3xl bg-white border border-[#EBE6DD] shadow-sm flex items-center justify-center"
          style={wobble ? { animation: 'ts-box-wobble 0.6s ease-in-out' } : undefined}
          onAnimationEnd={() => setWobble(false)}
        >
          <PackageSearch size={56} className="text-purple-600" strokeWidth={1.6} />
          <span className="absolute -top-3 -right-3 rounded-full bg-purple-600 text-white text-xs font-black px-2.5 py-1 shadow">
            404
          </span>
        </div>
      </button>

      <p className="text-[11px] font-bold uppercase tracking-wider text-purple-600">Błąd 404</p>
      <h1 className="mt-2 text-3xl sm:text-4xl font-black tracking-tight">Ta paczka zgubiła się w magazynie</h1>
      <p className="mt-3 text-sm text-slate-500 max-w-md mx-auto">
        Strona <code className="rounded-md bg-[#EFECE4] px-1.5 py-0.5 text-slate-700 break-all">{pathname}</code> nie
        istnieje albo została przeniesiona. Przeszukaliśmy wszystkie półki — bez skutku.
      </p>

      <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
        <Link
          to="/products"
          className="inline-flex items-center gap-2 rounded-full bg-purple-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-purple-700 transition-colors"
        >
          <ShoppingBag size={16} /> Przeglądaj produkty
        </Link>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-full border border-[#E2DDD3] bg-white px-5 py-2.5 text-sm font-bold text-slate-700 hover:border-purple-300 hover:text-purple-700 transition-colors"
        >
          <ArrowLeft size={16} /> Strona główna
        </Link>
      </div>

      {suggestions.length > 0 && (
        <section className="mt-14 text-left" aria-labelledby="not-found-suggestions">
          <h2 id="not-found-suggestions" className="text-center text-sm font-bold text-slate-600">
            Może szukasz czegoś z tego?
          </h2>
          <ul className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {suggestions.map((product) => (
              <li key={product.id}>
                <Link
                  to={`/product/${product.id}`}
                  className="group block h-full rounded-3xl border border-[#EBE6DD] bg-white p-3 hover:border-purple-300 transition-colors"
                >
                  <div className="aspect-square overflow-hidden rounded-2xl bg-[#F5F2EB]">
                    {product.imageUrl && (
                      <img
                        src={product.imageUrl}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    )}
                  </div>
                  <p className="mt-3 text-sm font-bold text-slate-800 line-clamp-2">{product.title}</p>
                  <p className="mt-1 text-sm font-semibold text-purple-700">{Number(product.price).toFixed(2)} zł</p>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default NotFoundPage;
