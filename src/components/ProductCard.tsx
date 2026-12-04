import React from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingBag, Star, UserCheck } from 'lucide-react';
import { Product } from '../types';
import { useCart } from '../context/CartContext';
import { useWishlist } from '../context/WishlistContext';
import { FREE_SHIPPING_THRESHOLD } from '../config/shipping';
import { FitProfile, supportsFitFinder } from './FitFinderModal';
import { getColorHex } from '../utils/color';
import { normalizeVariant } from '../lib/variant';
import type { ReviewSummary } from '../hooks/useReviewSummaries';

interface ProductCardProps {
  product: Product;
  fitProfile?: FitProfile | null;
  rating?: ReviewSummary;
  /** Krótki komunikat dla użytkownika (np. toast po dodaniu do koszyka). */
  onNotice?: (message: string) => void;
}

const genderLabel = (gender: Product['gender']) =>
  gender === 'WOMEN' ? 'Damskie' : gender === 'MEN' ? 'Męskie' : 'Unisex';

export const ProductCard: React.FC<ProductCardProps> = ({ product, fitProfile, rating, onNotice }) => {
  const { addToCart } = useCart();
  const { isWishlisted, toggleWishlist } = useWishlist();
  const wishlisted = isWishlisted(product.id);
  const inStock = product.stock != null && product.stock > 0;
  const recommendedSize =
    fitProfile && supportsFitFinder(product) && product.sizes.includes(fitProfile.recommendedSize)
      ? fitProfile.recommendedSize
      : null;

  const handleAdd = async (size?: string) => {
    if (!inStock) return;
    const variant = normalizeVariant(product, { size: size ?? recommendedSize ?? undefined });
    await addToCart(product, variant.color, variant.size);
    onNotice?.(size ? `Dodano "${product.title}" (${size}) do koszyka!` : `Dodano "${product.title}" do koszyka!`);
  };

  const handleWishlist = () => {
    const added = toggleWishlist(product.id);
    onNotice?.(added ? `Dodano "${product.title}" do ulubionych` : `Usunięto "${product.title}" z ulubionych`);
  };

  return (
    <div className="group bg-white rounded-3xl border border-[#E7E2D8] hover:border-purple-300 p-4 sm:p-5 flex flex-col justify-between shadow-xs hover:shadow-xl hover:shadow-purple-950/8 hover:-translate-y-1 transition-all duration-300 cursor-pointer relative">
      {/* Zdjęcie produktu (proporcje 3:4) */}
      <div className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-[#FAF7F2] border border-[#EBE6DD] mb-4">
        <img
          src={product.images?.[0] || product.imageUrl}
          alt={product.title}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 ease-out"
        />

        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1 z-10">
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black bg-purple-600 text-white shadow-xs">
            {genderLabel(product.gender)}
          </span>
          {recommendedSize && (
            <span className="px-2.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-600 text-white shadow-xs flex items-center space-x-1">
              <UserCheck className="w-2.5 h-2.5" />
              <span>Twój rozmiar: {recommendedSize}</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleWishlist}
          className={`absolute top-2.5 right-2.5 z-20 w-8 h-8 rounded-full flex items-center justify-center transition-all duration-200 shadow-xs cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400 ${
            wishlisted
              ? 'bg-rose-50 text-rose-600 scale-110'
              : 'bg-white/90 text-slate-400 hover:text-rose-500 hover:scale-110'
          }`}
          title={wishlisted ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
          aria-label={wishlisted ? `Usuń z ulubionych: ${product.title}` : `Dodaj do ulubionych: ${product.title}`}
          aria-pressed={wishlisted}
        >
          <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current text-rose-500' : ''}`} />
        </button>

        <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold bg-[#FAF7F2]/95 text-purple-900 shadow-xs border border-[#E2DDD3] z-10">
          {product.brand === 'TECHNI_ZDALNI' ? 'Techni Zdalni' : 'Techni Schools'}
        </span>

        {/* Szybki wybór rozmiaru po najechaniu lub fokusie */}
        {inStock && product.sizes.length > 0 && (
          <div className="absolute inset-x-2 bottom-2 z-20 opacity-0 group-hover:opacity-100 pointer-events-none group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto group-focus-within:translate-y-0 transition-all duration-300 translate-y-1.5 group-hover:translate-y-0 flex items-center justify-center gap-1 bg-white/95 backdrop-blur-md p-1.5 rounded-xl border border-slate-200 shadow-md">
            <span className="text-[9px] font-black text-slate-500 uppercase tracking-wider mr-0.5">Rozmiar:</span>
            {product.sizes.map((size) => (
              <button
                type="button"
                key={size}
                onClick={() => void handleAdd(size)}
                className={`min-w-6 h-6 px-1.5 text-[10px] font-black rounded-md transition-all flex items-center justify-center hover:scale-105 active:scale-95 ${
                  recommendedSize === size
                    ? 'bg-emerald-600 text-white border border-emerald-700'
                    : 'bg-[#FAF7F2] hover:bg-purple-600 hover:text-white text-slate-800 border border-[#DDD8CD]'
                }`}
                title={`Kup rozmiar ${size}`}
                aria-label={`Dodaj do koszyka: ${product.title}, rozmiar ${size}`}
              >
                {size}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between min-h-3">
          {rating && rating.count > 0 ? (
            <div
              className="flex items-center space-x-1 text-yellow-500 text-xs font-bold"
              aria-label={`Ocena ${rating.average.toFixed(1)} na 5, opinie: ${rating.count}`}
            >
              {[1, 2, 3, 4, 5].map((s) => (
                <Star
                  key={s}
                  aria-hidden="true"
                  className={`w-3 h-3 ${s <= Math.round(rating.average) ? 'fill-current' : 'text-slate-300'}`}
                />
              ))}
              <span className="text-slate-500 text-[10px] font-normal ml-1">
                {rating.average.toFixed(1)} ({rating.count})
              </span>
            </div>
          ) : (
            <span className="text-[10px] font-medium text-slate-400">Brak opinii</span>
          )}

          <div className="flex items-center space-x-1.5" title={`Kolory: ${product.colors.join(', ')}`}>
            {product.colors.slice(0, 3).map((color) => (
              <span
                key={color}
                className="w-3 h-3 rounded-full border border-slate-300 shadow-2xs inline-block"
                style={{ backgroundColor: getColorHex(color) }}
              />
            ))}
            {product.colors.length > 3 && (
              <span className="text-[9px] font-bold text-slate-400">+{product.colors.length - 3}</span>
            )}
          </div>
        </div>

        <h3 className="font-extrabold text-sm text-slate-900 group-hover:text-purple-700 transition-colors line-clamp-1">
          <Link
            to={`/product/${product.id}`}
            className="after:absolute after:inset-0 after:z-[15] after:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded"
          >
            {product.title}
          </Link>
        </h3>
        <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed font-medium">{product.description}</p>

        <div className="pt-1 flex items-baseline justify-between gap-2">
          <span className="text-lg font-black text-slate-900">
            {product.price.toFixed(2)} <span className="text-xs font-bold">zł</span>
          </span>
          {product.stock == null ? (
            <span className="text-[10px] text-slate-600">Dostępność niepotwierdzona</span>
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
              Darmowa od {FREE_SHIPPING_THRESHOLD} zł
            </span>
          )}
        </div>
      </div>

      <div className="pt-3.5 relative z-20">
        <button
          type="button"
          onClick={() => void handleAdd()}
          disabled={!inStock}
          className="w-full py-2.5 px-3 rounded-xl font-black text-xs text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 shadow-xs flex items-center justify-center space-x-1.5 transition-colors cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>
            {product.stock == null ? 'DOSTĘPNOŚĆ NIEPOTWIERDZONA' : !inStock ? 'BRAK W MAGAZYNIE' : 'DODAJ DO KOSZYKA'}
          </span>
        </button>
      </div>
    </div>
  );
};

export default ProductCard;
