import { useCallback, useEffect, useState } from 'react';
import { BookOpen, LogOut, ShieldAlert } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthView } from './components/AuthView';
import { BookDetailModal } from './components/BookDetailModal';
import { BuyerDashboard } from './components/BuyerDashboard';
import { DeliveryDashboard } from './components/DeliveryDashboard';
import { MarketplaceView } from './components/MarketplaceView';
import { SellerDashboard } from './components/SellerDashboard';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { apiFetch } from './lib/api';

type RouteView =
  | 'home'
  | 'auth'
  | 'buyer'
  | 'seller'
  | 'delivery'
  | 'admin';

function parseHashRoute(): RouteView {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  if (hash === 'buyer' || hash === 'seller' || hash === 'delivery' || hash === 'admin' || hash === 'auth') {
    return hash;
  }
  return 'home';
}

function BookLoopShell() {
  const { user, needsAdminSetup, loading, unreadNotifications, logout } = useAuth();
  const [route, setRoute] = useState<RouteView>(() => parseHashRoute());
  const [authInitialMode, setAuthInitialMode] = useState<
    'signin' | 'register' | 'delivery' | 'admin-setup'
  >('signin');
  const [selectedBookId, setSelectedBookId] = useState<number | null>(null);
  const [cartCount, setCartCount] = useState(0);

  const navigate = useCallback((next: RouteView) => {
    setRoute(next);
    window.location.hash = next === 'home' ? '' : `#/${next}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (user?.role === 'buyer') {
      apiFetch<{ summary: { itemCount: number } }>('/api/buyer/cart')
        .then((res) => setCartCount(res.summary?.itemCount || 0))
        .catch(() => setCartCount(0));
    } else {
      setCartCount(0);
    }
  }, [user]);

  const openAuth = (mode: 'signin' | 'register' | 'delivery' | 'admin-setup' = 'signin') => {
    setAuthInitialMode(mode);
    navigate('auth');
  };

  const renderBody = () => {
    if (loading) {
      return (
        <div className="max-w-7xl mx-auto px-6 py-20 text-center text-sm text-slate-500">
          Loading ReBook...
        </div>
      );
    }

    if (route === 'auth') {
      return (
        <AuthView
          initialMode={authInitialMode}
          onSuccess={(authed) => navigate(authed.role)}
          onCancel={() => navigate('home')}
        />
      );
    }

    // Role-based access enforcement on dashboard routes
    if (route === 'buyer' || route === 'seller' || route === 'delivery' || route === 'admin') {
      if (!user) {
        return (
          <AuthView
            initialMode={route === 'delivery' ? 'delivery' : 'signin'}
            onSuccess={(authed) => navigate(authed.role)}
            onCancel={() => navigate('home')}
          />
        );
      }
      if (user.role !== route) {
        return (
          <div className="max-w-xl mx-auto px-4 py-16">
            <div className="bg-white border border-red-200 rounded-xl p-8 text-center space-y-4">
              <ShieldAlert className="w-10 h-10 text-red-700 mx-auto" />
              <h1 className="text-xl font-semibold text-slate-900">Access Denied</h1>
              <p className="text-sm text-slate-600">
                Your account ({user.role}) does not have permission to open the{' '}
                <strong className="capitalize">{route}</strong> dashboard.
              </p>
              <button
                type="button"
                onClick={() => navigate(user.role)}
                className="px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-medium"
              >
                Go to My {user.role.charAt(0).toUpperCase() + user.role.slice(1)} Dashboard
              </button>
            </div>
          </div>
        );
      }

      if (route === 'buyer') {
        return (
          <BuyerDashboard
            onSelectBook={(id) => setSelectedBookId(id)}
            onCartCountChange={setCartCount}
          />
        );
      }
      if (route === 'seller') return <SellerDashboard />;
      if (route === 'delivery') return <DeliveryDashboard />;
      if (route === 'admin') return <AdminDashboard />;
    }

    return (
      <MarketplaceView
        onSelectBook={(id) => setSelectedBookId(id)}
        onRequireAuth={() => openAuth('signin')}
        onGoToSell={() => {
          if (user?.role === 'seller') navigate('seller');
          else openAuth('register');
        }}
        onCartUpdated={() => {
          if (user?.role === 'buyer') {
            apiFetch<{ summary: { itemCount: number } }>('/api/buyer/cart')
              .then((res) => setCartCount(res.summary?.itemCount || 0))
              .catch(() => {});
          }
        }}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAF8] text-slate-900">
      {/* Slim first-run Admin setup prompt banner (<= 40px) if no admin exists yet */}
      {needsAdminSetup && route !== 'auth' && (
        <div className="bg-emerald-900 text-white text-xs px-4 py-2 text-center">
          <span>Administrator account not yet configured. </span>
          <button
            type="button"
            onClick={() => openAuth('admin-setup')}
            className="underline font-semibold hover:text-emerald-200"
          >
            Complete Initial Admin Setup
          </button>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-5 h-5 text-emerald-800" />
            <span className="font-display">ReBook</span>
          </button>

          {/* Zone 2: 4 concise single-line text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigate('home')}
              className={`hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                route === 'home' ? 'text-emerald-900 font-semibold' : ''
              }`}
            >
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => {
                if (user?.role === 'seller') navigate('seller');
                else openAuth('register');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Sell Books
            </button>
            <button
              type="button"
              onClick={() => {
                if (user?.role === 'delivery') navigate('delivery');
                else openAuth('delivery');
              }}
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Delivery Partners
            </button>
            {user ? (
              <button
                type="button"
                onClick={() => navigate(user.role)}
                className={`hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 ${
                  route === user.role ? 'text-emerald-900 font-semibold' : ''
                }`}
              >
                {user.role === 'buyer'
                  ? `Buyer Hub${cartCount > 0 ? ` (${cartCount})` : ''}`
                  : user.role === 'seller'
                  ? 'Seller Console'
                  : user.role === 'delivery'
                  ? 'Courier Console'
                  : 'Admin Console'}
                {unreadNotifications > 0 ? ` · ${unreadNotifications}` : ''}
              </button>
            ) : (
              <a
                href="#how-it-works"
                onClick={() => navigate('home')}
                className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </a>
            )}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate('home');
                }}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openAuth('signin')}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-800 rounded-lg hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">{renderBody()}</main>

      <footer className="bg-white border-t border-slate-200 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-semibold text-slate-800">ReBook – Sustainable Book Marketplace</span> — Give Pre-Loved Books a Second Life.
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => navigate('home')} className="hover:text-slate-900">
              Marketplace
            </button>
            <button
              type="button"
              onClick={() => openAuth('register')}
              className="hover:text-slate-900"
            >
              Buyer & Seller Sign Up
            </button>
            <button
              type="button"
              onClick={() => openAuth('delivery')}
              className="hover:text-slate-900"
            >
              Delivery Partner Portal
            </button>
            {user && (
              <button
                type="button"
                onClick={() => navigate(user.role)}
                className="hover:text-slate-900"
              >
                My Dashboard
              </button>
            )}
          </div>
        </div>
      </footer>

      <BookDetailModal
        bookId={selectedBookId}
        onClose={() => setSelectedBookId(null)}
        onRequireAuth={() => {
          setSelectedBookId(null);
          openAuth('signin');
        }}
        onCartUpdated={() => {
          if (user?.role === 'buyer') {
            apiFetch<{ summary: { itemCount: number } }>('/api/buyer/cart')
              .then((res) => setCartCount(res.summary?.itemCount || 0))
              .catch(() => {});
          }
        }}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BookLoopShell />
      </AuthProvider>
    </ToastProvider>
  );
}
