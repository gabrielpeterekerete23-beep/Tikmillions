import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider, useToast } from './components/ui/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppView, Navbar } from './components/storefront/Navbar';
import { AuthModal } from './components/storefront/AuthModal';
import { StorefrontHome } from './components/storefront/StorefrontHome';
import { ProductDetailModal } from './components/storefront/ProductDetailModal';
import { CartDrawer } from './components/storefront/CartDrawer';
import { CheckoutModal } from './components/storefront/CheckoutModal';
import { SellerStoreView } from './components/storefront/SellerStoreView';
import { CustomerDashboard } from './components/customer/CustomerDashboard';
import { SellerDashboard } from './components/seller/SellerDashboard';
import { AdminDashboard } from './components/admin/AdminDashboard';
import {
  fetchActiveCategories,
  fetchActiveProducts,
  fetchActivePromotions,
  fetchActiveSellers,
  fetchCountries,
  fetchPlatformSettings,
  toggleWishlistInFirestore
} from './services/marketplaceService';
import { Product, ProductVariant } from './types/marketplace';
import { useCartStore } from './store/useCartStore';
import { DEFAULT_COUNTRIES } from './lib/currency/countries';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1
    }
  }
});

function MarketplaceShell() {
  const qc = useQueryClient();
  const { authReady, firebaseUser, isAdmin } = useAuth();
  const { notify } = useToast();
  const {
    activeCountry,
    addItem,
    setCartDrawerOpen,
    toggleWishlistLocal,
    recordRecentlyViewed,
    wishlistIds
  } = useCartStore();

  const [activeView, setActiveView] = useState<AppView>('storefront');
  const [selectedSellerId, setSelectedSellerId] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);

  const productsQuery = useQuery({ queryKey: ['products'], queryFn: fetchActiveProducts });
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: fetchActiveCategories });
  const sellersQuery = useQuery({ queryKey: ['sellers'], queryFn: fetchActiveSellers });
  const promotionsQuery = useQuery({ queryKey: ['promotions'], queryFn: fetchActivePromotions });
  const countriesQuery = useQuery({ queryKey: ['countries'], queryFn: fetchCountries });
  const settingsQuery = useQuery({ queryKey: ['platformSettings'], queryFn: fetchPlatformSettings });

  const products = productsQuery.data || [];
  const categories = categoriesQuery.data || [];
  const sellers = sellersQuery.data || [];
  const promotions = promotionsQuery.data || [];
  const countries = countriesQuery.data || DEFAULT_COUNTRIES;
  const platformSettings = settingsQuery.data || {
    marketplaceName: 'Meridian Marketplace',
    defaultCountry: 'NG',
    defaultCurrency: 'NGN',
    defaultCommissionBps: 850,
    requireSellerApproval: true,
    requireProductModeration: true,
    updatedAt: ''
  };

  const refreshMarketplaceCatalog = () => {
    qc.invalidateQueries({ queryKey: ['products'] });
    qc.invalidateQueries({ queryKey: ['categories'] });
    qc.invalidateQueries({ queryKey: ['sellers'] });
    qc.invalidateQueries({ queryKey: ['promotions'] });
    qc.invalidateQueries({ queryKey: ['platformSettings'] });
  };

  // Support deep link URL hashes (#product/<slug>, #store/<slug>)
  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#product/') && products.length > 0) {
      const slug = hash.replace('#product/', '');
      const found = products.find((p) => p.slug === slug);
      if (found) setSelectedProduct(found);
    } else if (hash.startsWith('#store/') && sellers.length > 0) {
      const slug = hash.replace('#store/', '');
      const found = sellers.find((s) => s.slug === slug);
      if (found) {
        setSelectedSellerId(found.id);
        setActiveView('seller-store');
      }
    }
  }, [products, sellers]);

  const handleNavigate = (view: AppView, anchorId?: string) => {
    setActiveView(view);
    if (view === 'storefront' && !anchorId) {
      window.history.replaceState(null, '', '#');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (anchorId) {
      setTimeout(() => {
        document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  };

  const handleSelectProduct = (product: Product) => {
    recordRecentlyViewed(product.id);
    setSelectedProduct(product);
  };

  const handleQuickAdd = (product: Product, qty = 1, variant?: ProductVariant) => {
    const defaultVariant = variant || (product.variants && product.variants.length > 0 ? product.variants[0] : undefined);
    addItem(product, qty, defaultVariant);
    notify('Added to cart', 'success', product.name);
  };

  const handleBuyNow = (product: Product, qty = 1, variant?: ProductVariant) => {
    addItem(product, qty, variant);
    setCheckoutModalOpen(true);
  };

  const handleToggleWishlist = async (productId: string) => {
    const currentlySaved = wishlistIds.includes(productId);
    toggleWishlistLocal(productId);
    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        await toggleWishlistInFirestore(firebaseUser.uid, productId, currentlySaved);
      } catch {
        // Local wishlist remains synced
      }
    }
    notify(currentlySaved ? 'Removed from wishlist' : 'Saved to wishlist', 'info');
  };

  const handleOpenSellerStore = (sellerId: string) => {
    setSelectedSellerId(sellerId);
    setActiveView('seller-store');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSellerStore = sellers.find((s) => s.id === selectedSellerId) || null;

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#faf8f7] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 rounded-xl bg-stone-900 text-white flex items-center justify-center font-serif-display font-semibold text-xl mx-auto">
            M
          </div>
          <p className="text-xs font-medium text-stone-500 uppercase tracking-widest">
            Initializing Meridian Marketplace...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f7] text-stone-900 flex flex-col">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        onOpenAuth={() => setAuthModalOpen(true)}
        countries={countries}
      />

      <main className="flex-1">
        {activeView === 'storefront' && (
          <StorefrontHome
            products={products}
            categories={categories}
            sellers={sellers}
            promotions={promotions}
            country={activeCountry}
            isAdmin={isAdmin}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={(p) => handleQuickAdd(p)}
            onToggleWishlist={handleToggleWishlist}
            onSelectSeller={handleOpenSellerStore}
            onGoSell={() => handleNavigate('seller')}
            onGoAdmin={() => handleNavigate('admin')}
          />
        )}

        {activeView === 'seller-store' && activeSellerStore && (
          <SellerStoreView
            seller={activeSellerStore}
            products={products}
            country={activeCountry}
            wishlistIds={wishlistIds}
            onBack={() => handleNavigate('storefront')}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={(p) => handleQuickAdd(p)}
            onToggleWishlist={handleToggleWishlist}
          />
        )}

        {activeView === 'customer' && (
          <CustomerDashboard
            products={products}
            country={activeCountry}
            onSelectProduct={handleSelectProduct}
            onQuickAdd={(p) => handleQuickAdd(p)}
            onToggleWishlist={handleToggleWishlist}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeView === 'seller' && (
          <SellerDashboard
            categories={categories}
            country={activeCountry}
            onOpenAuth={() => setAuthModalOpen(true)}
            onCatalogUpdated={refreshMarketplaceCatalog}
          />
        )}

        {activeView === 'admin' && (
          <AdminDashboard
            country={activeCountry}
            platformSettings={platformSettings}
            onDataMutated={refreshMarketplaceCatalog}
          />
        )}
      </main>

      <AuthModal isOpen={authModalOpen} onClose={() => setAuthModalOpen(false)} />

      <CartDrawer
        country={activeCountry}
        onCheckout={() => {
          setCartDrawerOpen(false);
          setCheckoutModalOpen(true);
        }}
      />

      <CheckoutModal
        isOpen={checkoutModalOpen}
        onClose={() => setCheckoutModalOpen(false)}
        onOpenAuth={() => {
          setCheckoutModalOpen(false);
          setAuthModalOpen(true);
        }}
        sellers={sellers}
        products={products}
        country={activeCountry}
        platformSettings={platformSettings}
        onOrderCompleted={refreshMarketplaceCatalog}
      />

      <ProductDetailModal
        product={selectedProduct}
        relatedProducts={
          selectedProduct
            ? products.filter((p) => p.categoryId === selectedProduct.categoryId && p.id !== selectedProduct.id)
            : []
        }
        country={activeCountry}
        isWishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        onClose={() => {
          setSelectedProduct(null);
          window.history.replaceState(null, '', '#');
        }}
        onAddToCart={(p, qty, variant) => handleQuickAdd(p, qty, variant)}
        onBuyNow={handleBuyNow}
        onToggleWishlist={handleToggleWishlist}
        onSelectSeller={handleOpenSellerStore}
        onSelectProduct={handleSelectProduct}
        onOpenAuth={() => setAuthModalOpen(true)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AuthProvider>
            <MarketplaceShell />
          </AuthProvider>
        </ToastProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
