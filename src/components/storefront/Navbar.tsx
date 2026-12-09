import React from 'react';
import { ShoppingBag, User, Bell, ShieldCheck, Store } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCartStore } from '../../store/useCartStore';
import { CountryConfig } from '../../types/marketplace';
import { DEFAULT_COUNTRIES } from '../../lib/currency/countries';

export type AppView = 'storefront' | 'seller-store' | 'customer' | 'seller' | 'admin';

interface NavbarProps {
  activeView: AppView;
  onNavigate: (view: AppView, anchorId?: string) => void;
  onOpenAuth: () => void;
  countries: CountryConfig[];
}

export const Navbar: React.FC<NavbarProps> = ({
  activeView,
  onNavigate,
  onOpenAuth,
  countries
}) => {
  const { firebaseUser, profile, isAdmin, notifications } = useAuth();
  const { items, activeCountry, setActiveCountry, setCartDrawerOpen } = useCartStore();

  const totalItems = items.reduce((acc, i) => acc + i.quantity, 0);
  const unreadNotifs = notifications.filter((n) => !n.isRead).length;
  const countryOptions = countries.length > 0 ? countries : DEFAULT_COUNTRIES;

  return (
    <header className="sticky top-0 z-40 bg-[#faf8f7]/95 backdrop-blur-md border-b border-stone-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('storefront')}
          className="flex items-center gap-2.5 shrink-0 cursor-pointer group"
        >
          <span className="w-8 h-8 rounded-lg bg-stone-900 text-white flex items-center justify-center font-serif-display font-semibold text-lg group-hover:bg-red-800 transition-colors">
            M
          </span>
          <span className="font-serif-display text-xl font-semibold tracking-tight text-stone-900 whitespace-nowrap">
            Meridian
          </span>
        </button>

        {/* Zone 2: Primary Navigation (single line, clean whitespace) */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
          <button
            type="button"
            onClick={() => onNavigate('storefront')}
            className={`whitespace-nowrap cursor-pointer transition-colors ${
              activeView === 'storefront' ? 'text-stone-900 font-semibold' : 'hover:text-stone-900'
            }`}
          >
            Marketplace
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'flash-deals')}
            className="whitespace-nowrap cursor-pointer hover:text-stone-900 transition-colors"
          >
            Flash Deals
          </button>
          <button
            type="button"
            onClick={() => onNavigate('seller')}
            className={`whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
              activeView === 'seller' ? 'text-stone-900 font-semibold' : 'hover:text-stone-900'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            Sell
          </button>
          <button
            type="button"
            onClick={() => (firebaseUser ? onNavigate('customer') : onOpenAuth())}
            className={`whitespace-nowrap cursor-pointer transition-colors ${
              activeView === 'customer' ? 'text-stone-900 font-semibold' : 'hover:text-stone-900'
            }`}
          >
            My Orders
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className={`whitespace-nowrap cursor-pointer flex items-center gap-1.5 transition-colors ${
                activeView === 'admin' ? 'text-red-800 font-semibold' : 'text-red-700 hover:text-red-900'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Admin
            </button>
          )}
        </nav>

        {/* Zone 3: Country/Currency, Notifications, Cart, Account */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <label className="sr-only" htmlFor="country-currency-select">
            Country and Currency
          </label>
          <select
            id="country-currency-select"
            value={activeCountry.code}
            onChange={(e) => {
              const found = countryOptions.find((c) => c.code === e.target.value);
              if (found) setActiveCountry(found);
            }}
            className="hidden sm:block text-xs font-medium bg-white border border-stone-200 rounded-lg px-2.5 py-1.5 text-stone-700 focus:outline-none focus:ring-2 focus:ring-stone-900 cursor-pointer"
          >
            {countryOptions.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.currency} ({c.symbol})
              </option>
            ))}
          </select>

          {firebaseUser && (
            <button
              type="button"
              onClick={() => onNavigate('customer')}
              className="relative p-2 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotifs > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-600" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-stone-900 hover:border-stone-400 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="font-mono-num text-xs font-semibold">{totalItems}</span>
          </button>

          {firebaseUser ? (
            <button
              type="button"
              onClick={() => onNavigate('customer')}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <User className="w-4 h-4" />
              <span className="hidden sm:inline max-w-[110px] truncate">
                {profile?.displayName || firebaseUser.email?.split('@')[0] || 'Account'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3.5 py-1.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Compact mobile nav bar */}
      <div className="md:hidden border-t border-stone-200/70 px-4 py-1.5 flex items-center justify-between text-xs font-medium text-stone-600 overflow-x-auto gap-4">
        <button type="button" onClick={() => onNavigate('storefront')} className="whitespace-nowrap py-1">
          Marketplace
        </button>
        <button type="button" onClick={() => onNavigate('seller')} className="whitespace-nowrap py-1">
          Sell
        </button>
        <button
          type="button"
          onClick={() => (firebaseUser ? onNavigate('customer') : onOpenAuth())}
          className="whitespace-nowrap py-1"
        >
          My Orders
        </button>
        {isAdmin && (
          <button type="button" onClick={() => onNavigate('admin')} className="whitespace-nowrap py-1 text-red-700 font-semibold">
            Admin
          </button>
        )}
      </div>
    </header>
  );
};
