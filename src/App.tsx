import React, { Suspense, lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useLocation } from 'react-router-dom';
import { CartProvider } from './context/CartContext';
import { AuthProvider } from './context/AuthContext';
import { WishlistProvider } from './context/WishlistContext';
import { Navbar } from './components/Navbar';
import { CartDrawer } from './components/CartDrawer';
import { Logo } from './components/Logo';
import { HomePage } from './pages/HomePage';

// Pozostałe podstrony ładowane leniwie (osobne chunki)
const ProductsPage = lazy(() => import('./pages/ProductsPage').then(m => ({ default: m.ProductsPage })));
const ProductDetailPage = lazy(() => import('./pages/ProductDetailPage').then(m => ({ default: m.ProductDetailPage })));
const CartPage = lazy(() => import('./pages/CartPage').then(m => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./pages/CheckoutPage').then(m => ({ default: m.CheckoutPage })));
const AuthPage = lazy(() => import('./pages/AuthPage').then(m => ({ default: m.AuthPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then(m => ({ default: m.OrdersPage })));
const AdminPage = lazy(() => import('./pages/AdminPage').then(m => ({ default: m.AdminPage })));
const WishlistPage = lazy(() => import('./pages/WishlistPage').then(m => ({ default: m.WishlistPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then(m => ({ default: m.NotFoundPage })));

// Automatyczne przewijanie na samą górę przy każdej zmianie podstrony
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [pathname]);

  return null;
};

const AppLayout: React.FC = () => {
  const location = useLocation();
  const isAuthPage = location.pathname === '/login' || location.pathname === '/register';
  const isSettingsPage = location.pathname === '/settings' || location.pathname === '/account';
  const isAdminPage = location.pathname === '/admin' || location.pathname === '/panel';
  const isFullscreen = isAuthPage || isSettingsPage || isAdminPage;

  return (
    <div className={`min-h-screen bg-[#FAF7F2] text-slate-900 font-sans flex flex-col ${isFullscreen ? 'h-screen overflow-hidden' : 'justify-between'} selection:bg-purple-600 selection:text-white`}>
      <ScrollToTop />
      <CartDrawer />
      <div className={`flex-1 flex flex-col ${isFullscreen ? 'h-full overflow-hidden' : 'w-full'}`}>
        {!isSettingsPage && !isAdminPage && <Navbar />}
        <main className={`flex-1 flex flex-col ${isFullscreen ? 'h-full overflow-y-auto' : ''}`}>
          <Suspense fallback={<div className="min-h-[50vh]" />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/product/:id" element={<ProductDetailPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/login" element={<AuthPage />} />
              <Route path="/register" element={<AuthPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/account" element={<SettingsPage />} />
              <Route path="/orders" element={<OrdersPage />} />
              <Route path="/ulubione" element={<WishlistPage />} />
              <Route path="/wishlist" element={<WishlistPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/panel" element={<AdminPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </main>
      </div>

      {/* SINGLE UNIFIED CLEAN PURPLE & WARM CREAM FOOTER BAR */}
      {!isFullscreen && (
        <footer className="bg-[#F5F2EB] border-t border-[#E7E2D8] py-6 sm:py-8 px-6 relative overflow-hidden mt-12">
          {/* Subtle Background Glow */}
          <div className="absolute top-0 right-1/4 w-96 h-24 bg-purple-500/5 rounded-full blur-3xl pointer-events-none" />
          
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6 relative z-10 text-xs">
            {/* Brand Logo & Name */}
            <Link to="/" className="shrink-0">
              <Logo size="md" showSubtitle />
            </Link>

            {/* Copyright & Info */}
            <div className="text-center md:text-right space-y-1">
              <p className="text-[11px] text-slate-500 font-semibold">
                © {new Date().getFullYear()} TechniShop. Wszystkie prawa zastrzeżone.
              </p>
              <p className="text-[10px] text-purple-600 font-bold uppercase tracking-wider">
                Oficjalny Sklep Szkoły i Edukacji Zdalnej
              </p>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <AuthProvider>
      <CartProvider>
        <WishlistProvider>
          <Router>
            <AppLayout />
          </Router>
        </WishlistProvider>
      </CartProvider>
    </AuthProvider>
  );
};

export default App;
