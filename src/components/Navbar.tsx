import React, { useState, useRef, useEffect } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useWishlist } from '../context/WishlistContext';
import {
  ShoppingBag,
  Search,
  ChevronDown,
  Check,
  User,
  LogOut,
  Heart,
  Zap,
  ArrowRight,
  Package,
  Settings,
  ShieldCheck,
  GraduationCap,
  Laptop,
} from 'lucide-react';
import { Logo } from './Logo';
import { SearchModal } from './SearchModal';
import { supabase } from '../lib/supabase';

interface NavbarProps {
  activeBrand?: string;
  setActiveBrand?: (brand: string) => void;
}

export const Navbar: React.FC<NavbarProps> = () => {
  const { cart, openCartDrawer } = useCart();
  const { user, logout } = useAuth();
  const { count: wishlistCount } = useWishlist();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [isSearchOpen, setIsSearchOpenState] = useState(false);
  // Naraz otwarte może być co najwyżej jedno menu; otwarcie wyszukiwarki zamyka menu.
  const [openMenu, setOpenMenu] = useState<'none' | 'products' | 'user'>('none');
  const isDropdownOpen = openMenu === 'products';
  const isUserMenuOpen = openMenu === 'user';
  // Menu „Produkty” otwarte najechaniem nie zamyka się od razu po kliknięciu przycisku.
  const productsOpenedByHoverRef = useRef(false);
  const setIsDropdownOpen = (open: boolean) =>
    setOpenMenu((menu) => (open ? 'products' : menu === 'products' ? 'none' : menu));
  const setIsUserMenuOpen = (open: boolean) =>
    setOpenMenu((menu) => (open ? 'user' : menu === 'user' ? 'none' : menu));
  const setIsSearchOpen = (update: boolean | ((open: boolean) => boolean)) => {
    setIsSearchOpenState(update);
    setOpenMenu('none');
  };
  const [hasPanelAccess, setHasPanelAccess] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const dropdownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setHasPanelAccess(false);
    if (user?.id && isUserMenuOpen) {
      void supabase.from('admin_users').select('user_id').eq('user_id', user.id).maybeSingle()
        .then(({ data, error }) => {
          if (active) setHasPanelAccess(!error && Boolean(data));
        });
    }
    return () => { active = false; };
  }, [user?.id, isUserMenuOpen]);

  // Globalny skrót klawiszowy: Ctrl+K / Cmd+K otwiera wyszukiwarkę z dowolnego miejsca
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const activeCategory = searchParams.get('category') || 'all';
  const totalCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleDropdownOpen = () => {
    if (dropdownTimeoutRef.current) {
      clearTimeout(dropdownTimeoutRef.current);
      dropdownTimeoutRef.current = null;
    }
    productsOpenedByHoverRef.current = openMenu !== 'products';
    setIsDropdownOpen(true);
  };

  const handleDropdownClose = () => {
    if (dropdownTimeoutRef.current) {
      clearTimeout(dropdownTimeoutRef.current);
    }
    dropdownTimeoutRef.current = setTimeout(() => {
      setIsDropdownOpen(false);
    }, 250);
  };

  useEffect(() => {
    return () => {
      if (dropdownTimeoutRef.current) {
        clearTimeout(dropdownTimeoutRef.current);
      }
    };
  }, []);

  // Scroll detection: become 50% translucent when leaving starting position
  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 0);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        if (dropdownTimeoutRef.current) clearTimeout(dropdownTimeoutRef.current);
        setIsDropdownOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);


  const handleCategorySelect = (category: string) => {
    if (dropdownTimeoutRef.current) {
      clearTimeout(dropdownTimeoutRef.current);
    }
    setIsDropdownOpen(false);
    if (category === 'all') {
      navigate('/products');
    } else {
      navigate(`/products?category=${category}`);
    }
  };

  return (
    <>
      <header
        className={`sticky top-0 z-50 border-b transition-all duration-300 ${
        isScrolled
          ? 'bg-[#EFECE4]/85 backdrop-blur-md border-[#E2DDD3]/60 shadow-xs'
          : 'bg-[#EFECE4] border-[#E2DDD3]'
      }`}
    >
      <div className="relative w-full px-4 sm:px-8 lg:px-12 py-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
        {/* Brand Logo */}
        <Link to="/" className="justify-self-start shrink-0 [&_svg]:h-6 [&_svg]:w-6 [&_span]:text-sm sm:[&_svg]:h-9 sm:[&_svg]:w-9 sm:[&_span]:text-xl">
          <Logo size="md" />
        </Link>


        {/* Center Navigation Links & Produkty Dropdown */}
        <div className="hidden lg:flex items-center gap-4 xl:gap-6 text-sm font-extrabold whitespace-nowrap">
          {/* Techni Schools - Lewa strona grupy */}
          <Link
            to="/products?brand=techni-schools"
            className={`transition-all duration-200 hover:scale-105 flex items-center gap-1.5 ${
              searchParams.get('brand') === 'techni-schools'
                ? 'text-purple-700 font-black'
                : 'text-slate-700 hover:text-purple-600'
            }`}
          >
            <GraduationCap className="hidden xl:block w-4 h-4 text-purple-600" />
            <span>Techni Schools</span>
          </Link>

          {/* Strona Główna */}
          <Link
            to="/"
            className={`transition-all duration-200 hover:scale-105 ${
              location.pathname === '/' && activeCategory === 'all' && !searchParams.get('search') && !searchParams.get('brand')
                ? 'text-purple-700 font-black'
                : 'text-slate-700 hover:text-purple-600'
            }`}
          >
            Strona Główna
          </Link>

          {/* PRODUKTY DROPDOWN (Nowy, luksusowy Mega-Dropdown) */}
          <div
            className="relative"
            ref={dropdownRef}
            onMouseEnter={handleDropdownOpen}
            onMouseLeave={handleDropdownClose}
          >
            <button
              onClick={() => {
                if (isDropdownOpen && productsOpenedByHoverRef.current) {
                  productsOpenedByHoverRef.current = false;
                  return;
                }
                setIsDropdownOpen(!isDropdownOpen);
              }}
              onMouseEnter={handleDropdownOpen}
              className={`flex items-center space-x-1.5 py-1.5 px-3 rounded-xl text-sm font-extrabold transition-all duration-200 cursor-pointer ${
                isDropdownOpen
                  ? 'bg-[#E4DFD5] text-purple-700 shadow-xs'
                  : location.pathname.startsWith('/product') ||
                    activeCategory === 'kobiety' ||
                    activeCategory === 'mezczyzni' ||
                    activeCategory === 'akcesoria'
                  ? 'text-purple-700 font-black'
                  : 'text-slate-700 hover:text-purple-600 hover:bg-[#E4DFD5]/50'
              }`}
            >
              <span>Produkty</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isDropdownOpen ? 'rotate-180 text-purple-600' : 'text-slate-500'
                }`}
              />
            </button>

            {/* Rich Mega-Dropdown Menu Popup with Safe Invisible Padding Bridge */}
            {isDropdownOpen && (
              <div
                className="absolute top-full -left-10 lg:-left-20 pt-2 w-[540px] sm:w-[590px] z-50 animate-in fade-in-0 zoom-in-95 duration-200"
                onMouseEnter={handleDropdownOpen}
                onMouseLeave={handleDropdownClose}
              >
                <div className="bg-[#FAF8F5] border border-[#E3DDD2] rounded-3xl shadow-2xl shadow-purple-950/15 overflow-hidden">
                  <div className="grid grid-cols-12 divide-x divide-[#EAE4D9]">
                  {/* Left Column: Categories List */}
                  <div className="col-span-7 p-4 space-y-1.5">
                    <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b border-[#EAE4D9]">
                      <span className="text-[10px] font-black uppercase tracking-wider text-purple-700">Kolekcje & Asortyment</span>
                      <span className="text-[10px] font-bold text-slate-500 bg-[#EFECE4] px-2 py-0.5 rounded-full">Techni 2026</span>
                    </div>

                    {/* Szybki podział na sekcje */}
                    <div className="grid grid-cols-2 gap-1.5 pb-2 mb-1 border-b border-[#EAE4D9]">
                      <button
                        onClick={() => {
                          setIsDropdownOpen(false);
                          navigate('/products?brand=techni-schools');
                        }}
                        className={`flex items-center space-x-2 p-2 rounded-xl text-left font-extrabold text-xs transition-colors cursor-pointer ${
                          searchParams.get('brand') === 'techni-schools'
                            ? 'bg-purple-100 text-purple-700 ring-1 ring-purple-400/30'
                            : 'bg-white hover:bg-purple-50 text-slate-700 hover:text-purple-700'
                        }`}
                      >
                        <GraduationCap className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                        <span className="truncate text-[11px]">Techni Schools</span>
                      </button>
                      <button
                        onClick={() => {
                          setIsDropdownOpen(false);
                          navigate('/products?brand=techni-zdalni');
                        }}
                        className={`flex items-center space-x-2 p-2 rounded-xl text-left font-extrabold text-xs transition-colors cursor-pointer ${
                          searchParams.get('brand') === 'techni-zdalni'
                            ? 'bg-indigo-100 text-indigo-700 ring-1 ring-indigo-400/30'
                            : 'bg-white hover:bg-indigo-50 text-slate-700 hover:text-indigo-700'
                        }`}
                      >
                        <Laptop className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate text-[11px]">Techni Zdalni</span>
                      </button>
                    </div>

                    {/* Wszystkie produkty */}
                    <button
                      onClick={() => handleCategorySelect('all')}
                      className={`w-full flex items-center justify-between p-2.5 rounded-2xl transition-all duration-200 text-left group cursor-pointer ${
                        activeCategory === 'all' && location.pathname === '/products'
                          ? 'bg-white shadow-xs ring-1 ring-purple-500/20'
                          : 'hover:bg-white hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 group-hover:bg-purple-600 group-hover:text-white transition-all duration-200">
                          <Package className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-extrabold text-xs text-slate-800 group-hover:text-purple-700 transition-colors">
                            Wszystkie Produkty
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">Pełny katalog i nowości</div>
                        </div>
                      </div>
                      {activeCategory === 'all' && location.pathname === '/products' ? (
                        <Check className="w-4 h-4 text-purple-600 shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all shrink-0 opacity-0 group-hover:opacity-100" />
                      )}
                    </button>

                    {/* Dla Kobiet */}
                    <button
                      onClick={() => handleCategorySelect('kobiety')}
                      className={`w-full flex items-center justify-between p-2.5 rounded-2xl transition-all duration-200 text-left group cursor-pointer ${
                        activeCategory === 'kobiety'
                          ? 'bg-white shadow-xs ring-1 ring-purple-500/20'
                          : 'hover:bg-white hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 group-hover:bg-rose-500 group-hover:text-white transition-all duration-200">
                          <Heart className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-extrabold text-xs text-slate-800 group-hover:text-purple-700 transition-colors">
                            Dla Kobiet
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">Dopasowane polo, t-shirty</div>
                        </div>
                      </div>
                      {activeCategory === 'kobiety' ? (
                        <Check className="w-4 h-4 text-purple-600 shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all shrink-0 opacity-0 group-hover:opacity-100" />
                      )}
                    </button>

                    {/* Dla Mężczyzn */}
                    <button
                      onClick={() => handleCategorySelect('mezczyzni')}
                      className={`w-full flex items-center justify-between p-2.5 rounded-2xl transition-all duration-200 text-left group cursor-pointer ${
                        activeCategory === 'mezczyzni'
                          ? 'bg-white shadow-xs ring-1 ring-purple-500/20'
                          : 'hover:bg-white hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center shrink-0 group-hover:bg-indigo-600 group-hover:text-white transition-all duration-200">
                          <Zap className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-extrabold text-xs text-slate-800 group-hover:text-purple-700 transition-colors">
                            Dla Mężczyzn
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">Klasyczne bluzy, t-shirty dev</div>
                        </div>
                      </div>
                      {activeCategory === 'mezczyzni' ? (
                        <Check className="w-4 h-4 text-purple-600 shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all shrink-0 opacity-0 group-hover:opacity-100" />
                      )}
                    </button>

                    {/* Akcesoria & Gadżety */}
                    <button
                      onClick={() => handleCategorySelect('akcesoria')}
                      className={`w-full flex items-center justify-between p-2.5 rounded-2xl transition-all duration-200 text-left group cursor-pointer ${
                        activeCategory === 'akcesoria'
                          ? 'bg-white shadow-xs ring-1 ring-purple-500/20'
                          : 'hover:bg-white hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-all duration-200">
                          <Package className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="font-extrabold text-xs text-slate-800 group-hover:text-purple-700 transition-colors">
                            Akcesoria & Tech
                          </div>
                          <div className="text-[11px] text-slate-500 font-medium">Plecaki 24L, butelki, czapki</div>
                        </div>
                      </div>
                      {activeCategory === 'akcesoria' ? (
                        <Check className="w-4 h-4 text-purple-600 shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-purple-600 group-hover:translate-x-0.5 transition-all shrink-0 opacity-0 group-hover:opacity-100" />
                      )}
                    </button>
                  </div>

                  {/* Right Column: Featured Spotlight Card */}
                  <div className="col-span-5 p-4 flex flex-col justify-between bg-gradient-to-b from-[#F3EFE7] to-[#EAE4D9]/50">
                    <div
                      onClick={() => {
                        setIsDropdownOpen(false);
                        navigate('/product/hoodie-1');
                      }}
                      className="relative h-full w-full rounded-2xl overflow-hidden cursor-pointer group/card flex flex-col justify-between p-3.5 bg-slate-900 border border-purple-500/20 shadow-md min-h-[220px]"
                    >
                      <img
                        src="https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=600&q=80"
                        alt="Bluza Hoodie Techni Signature"
                        className="absolute inset-0 w-full h-full object-cover opacity-45 group-hover/card:scale-105 group-hover/card:opacity-55 transition-all duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

                      <div className="relative z-10 flex items-center justify-between">
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-purple-600 text-white shadow-sm flex items-center gap-1">
                          Bestseller
                        </span>
                      </div>

                      <div className="relative z-10 space-y-1">
                        <span className="text-[10px] font-bold text-purple-300 uppercase tracking-wider block">Wybór Sezonu</span>
                        <h4 className="text-xs font-black text-white group-hover/card:text-purple-200 transition-colors leading-snug">
                          Bluza Hoodie Signature
                        </h4>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-xs font-extrabold text-white">159.99 zł</span>
                          <span className="inline-flex items-center text-[10px] font-black text-purple-300 group-hover/card:text-white transition-colors">
                            Sprawdź <ArrowRight className="w-3 h-3 ml-1 group-hover/card:translate-x-0.5 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
            )}
          </div>

          {/* Techni Zdalni - Prawa strona grupy */}
          <Link
            to="/products?brand=techni-zdalni"
            className={`transition-all duration-200 hover:scale-105 flex items-center gap-1.5 ${
              searchParams.get('brand') === 'techni-zdalni'
                ? 'text-indigo-600 font-black'
                : 'text-slate-700 hover:text-indigo-600'
            }`}
          >
            <Laptop className="hidden xl:block w-4 h-4 text-indigo-600" />
            <span>Techni Zdalni</span>
          </Link>
        </div>

        {/* Right Search Input, Cart Trigger & User Auth Avatar */}
        <div className="justify-self-end flex items-center space-x-1.5 min-[375px]:space-x-2.5 sm:space-x-3">
          {/* Wide search trigger on other pages */}
          {location.pathname !== '/' && (
            <button
              type="button"
              onClick={() => setIsSearchOpen(true)}
              className="relative hidden 2xl:flex items-center justify-between w-64 pl-9 pr-2.5 py-2 text-xs bg-[#E4DFD5] hover:bg-white text-slate-500 hover:text-slate-800 font-medium rounded-full border border-[#DDD8CD] hover:border-purple-400 focus:outline-none shadow-2xs hover:shadow-xs transition-all duration-200 cursor-pointer group text-left"
            >
              <Search className="w-3.5 h-3.5 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 group-hover:text-purple-600 transition-colors pointer-events-none" />
              <span className="truncate">Szukaj produktów...</span>
              <kbd className="hidden lg:inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-extrabold text-slate-500 bg-white/80 group-hover:bg-purple-100 group-hover:text-purple-700 rounded-md border border-[#DDD8CD] transition-colors shadow-2xs">
                Ctrl K
              </kbd>
            </button>
          )}

          {/* Compact search button on the home page and narrower screens */}
          <button
            type="button"
            onClick={() => setIsSearchOpen(true)}
            className={`flex ${location.pathname === '/' ? '' : '2xl:hidden'} shrink-0 items-center justify-center w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 rounded-full bg-[#E4DFD5] hover:bg-[#DDD8CD] text-slate-700 hover:text-purple-600 border border-[#DDD8CD] shadow-xs transition-all duration-200 cursor-pointer`}
            aria-label="Szukaj produktów"
            title="Szukaj produktów"
          >
            <Search className="w-3.5 h-3.5" />
          </button>

          {/* Wishlist Link */}
          <Link
            to="/ulubione"
            className={`relative flex shrink-0 items-center justify-center w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 rounded-full border shadow-xs transition-all duration-200 group active:scale-95 ${
              location.pathname === '/ulubione' || location.pathname === '/wishlist'
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-[#E4DFD5] hover:bg-[#DDD8CD] border-[#DDD8CD] hover:border-rose-200 text-slate-700 hover:text-rose-500'
            }`}
            title="Ulubione"
            aria-label={wishlistCount > 0 ? `Ulubione (${wishlistCount})` : 'Ulubione'}
          >
            <Heart className={`w-3.5 h-3.5 group-hover:scale-105 transition-all ${wishlistCount > 0 ? 'fill-current text-rose-500' : ''}`} />
            {wishlistCount > 0 && (
              <span aria-hidden="true" className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-rose-500 text-white font-extrabold text-[10px] rounded-full flex items-center justify-center shadow-xs ring-2 ring-[#EFECE4]">
                {wishlistCount > 99 ? '99+' : wishlistCount}
              </span>
            )}
          </Link>

          {/* Cart Button */}
          <button
            onClick={openCartDrawer}
            className="relative flex shrink-0 items-center justify-center w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 rounded-full bg-[#E4DFD5] hover:bg-[#DDD8CD] text-slate-700 hover:text-purple-600 border border-[#DDD8CD] hover:border-purple-300 shadow-xs hover:shadow transition-all duration-200 group active:scale-95 cursor-pointer"
            title="Otwórz koszyk"
            aria-label={totalCount > 0 ? `Otwórz koszyk (${totalCount})` : 'Otwórz koszyk'}
          >
            <ShoppingBag className="w-3.5 h-3.5 text-slate-700 group-hover:text-purple-600 group-hover:scale-105 transition-all" />
            {totalCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-purple-600 text-white font-extrabold text-[10px] rounded-full flex items-center justify-center shadow-xs ring-2 ring-[#EFECE4]">
                {totalCount}
              </span>
            )}
          </button>

          {/* User Auth: Avatar if logged in, "Zaloguj się" if not logged in */}
          {!user ? (
            <Link
              to="/login"
              className="flex shrink-0 items-center gap-1.5 px-2.5 min-[375px]:px-3.5 sm:px-4 py-2 rounded-full font-bold text-xs text-white bg-purple-600 hover:bg-purple-700 active:bg-purple-800 shadow-xs transition-colors cursor-pointer"
              aria-label="Zaloguj się"
            >
              <User className="w-3.5 h-3.5 text-purple-200" />
              <span className="hidden min-[375px]:inline lg:hidden xl:inline">Zaloguj się</span>
            </Link>
          ) : (
            <div className="relative" ref={userMenuRef}>
              <button
                onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full p-[2px] bg-gradient-to-tr from-purple-600 via-indigo-500 to-purple-400 shadow-md hover:shadow-purple-600/30 hover:scale-105 transition-all flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-offset-2"
                title={`Konto: ${user.name}`}
                aria-label={`Menu konta: ${user.name}`}
                aria-expanded={isUserMenuOpen}
              >
                <div className="w-full h-full rounded-full overflow-hidden bg-purple-100 flex items-center justify-center">
                  <img
                    src={user.avatarUrl || 'https://api.dicebear.com/7.x/adventurer/svg?seed=TechniHuman&backgroundColor=b6e3f4,c0aede,d1d4f9'}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                </div>
              </button>

              {/* User Dropdown Menu */}
              {isUserMenuOpen && (
                <div className="absolute top-full right-0 mt-2 w-56 bg-white border border-[#E2DDD3] rounded-2xl shadow-2xl shadow-slate-900/10 p-3 z-50 animate-in fade-in slide-in-from-top-2 duration-200 divide-y divide-slate-100">
                  <div className="pb-3 flex items-center space-x-3">
                    <div className="w-9 h-9 rounded-full overflow-hidden bg-purple-100 ring-2 ring-purple-200 flex-shrink-0">
                      <img
                        src={user.avatarUrl || 'https://api.dicebear.com/7.x/adventurer/svg?seed=TechniHuman'}
                        alt={user.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="overflow-hidden text-left">
                      <h4 className="font-extrabold text-xs text-slate-900 truncate">{user.name}</h4>
                      <p className="text-[10px] text-slate-500 truncate">{user.email}</p>
                    </div>
                  </div>

                  <div className="pt-2 space-y-1">
                    {hasPanelAccess && (
                      <Link
                        to="/admin"
                        onClick={() => setIsUserMenuOpen(false)}
                        className="w-full flex items-center space-x-2 px-3 py-2 text-xs font-bold text-purple-700 hover:bg-purple-50 rounded-xl transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4 text-purple-600" />
                        <span>Panel Administratora</span>
                      </Link>
                    )}
                    <Link
                      to="/settings"
                      onClick={() => setIsUserMenuOpen(false)}
                      className="w-full flex items-center space-x-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:text-purple-600 hover:bg-purple-50/70 rounded-xl transition-colors"
                    >
                      <Settings className="w-4 h-4 text-purple-600" />
                      <span>Ustawienia konta</span>
                    </Link>
                    <button
                      onClick={() => {
                        setIsUserMenuOpen(false);
                        logout();
                      }}
                      className="w-full flex items-center space-x-2 px-3 py-2 text-xs font-bold text-red-600 hover:bg-red-50 rounded-xl transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Wyloguj się</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>

    {/* Instant Live Search Modal */}
    <SearchModal isOpen={isSearchOpen} onClose={() => setIsSearchOpen(false)} />
  </>
);
};
