import React, { useMemo, useState } from 'react';
import { Search, SlidersHorizontal, ArrowRight, Store, Flame, Mail } from 'lucide-react';
import {
  Category,
  CountryConfig,
  Product,
  Promotion,
  Seller
} from '../../types/marketplace';
import { ProductCard } from './ProductCard';
import { HERO_BANNER_SRC, resolveCatalogImageUrl } from '../../lib/media/catalogAssets';
import { useCartStore } from '../../store/useCartStore';
import { subscribeNewsletter } from '../../services/marketplaceService';
import { useToast } from '../ui/Toast';

interface StorefrontHomeProps {
  products: Product[];
  categories: Category[];
  sellers: Seller[];
  promotions: Promotion[];
  country: CountryConfig;
  isAdmin: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onSelectSeller: (sellerId: string) => void;
  onGoSell: () => void;
  onGoAdmin: () => void;
}

export const StorefrontHome: React.FC<StorefrontHomeProps> = ({
  products,
  categories,
  sellers,
  promotions,
  country,
  isAdmin,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onSelectSeller,
  onGoSell,
  onGoAdmin
}) => {
  const { wishlistIds, recentlyViewedIds } = useCartStore();
  const { notify } = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [minRating, setMinRating] = useState<number>(0);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPriceNaira, setMaxPriceNaira] = useState<string>('');
  const [sortBy, setSortBy] = useState<'popular' | 'newest' | 'price_asc' | 'price_desc' | 'rating'>('popular');

  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [subscribing, setSubscribing] = useState(false);

  const heroBanner = promotions.find((p) => p.type === 'banner' && p.isActive);
  const flashDealPromo = promotions.find((p) => p.type === 'flash_sale' && p.isActive);

  const flashProducts = useMemo(
    () => products.filter((p) => p.isFlashSale && p.status === 'active'),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const maxKobo = maxPriceNaira ? Math.round(Number(maxPriceNaira) * 100) : null;

    const list = products.filter((p) => {
      if (p.status !== 'active') return false;
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (minRating > 0 && (p.ratingAverage || 0) < minRating) return false;
      const effectiveKobo = p.isFlashSale && p.flashSalePriceKobo ? p.flashSalePriceKobo : p.priceKobo;
      if (maxKobo && maxKobo > 0 && effectiveKobo > maxKobo) return false;
      if (q) {
        const hay = `${p.name} ${p.sellerName} ${p.brand || ''} ${p.categoryName || ''} ${p.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const priceA = a.isFlashSale && a.flashSalePriceKobo ? a.flashSalePriceKobo : a.priceKobo;
      const priceB = b.isFlashSale && b.flashSalePriceKobo ? b.flashSalePriceKobo : b.priceKobo;
      if (sortBy === 'price_asc') return priceA - priceB;
      if (sortBy === 'price_desc') return priceB - priceA;
      if (sortBy === 'rating') return (b.ratingAverage || 0) - (a.ratingAverage || 0);
      if (sortBy === 'popular') return (b.salesCount || 0) - (a.salesCount || 0);
      return 0;
    });
  }, [products, searchQuery, selectedCategoryId, minRating, inStockOnly, maxPriceNaira, sortBy]);

  const recentlyViewedProducts = useMemo(
    () =>
      recentlyViewedIds
        .map((id) => products.find((p) => p.id === id))
        .filter((p): p is Product => Boolean(p)),
    [recentlyViewedIds, products]
  );

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    setSubscribing(true);
    try {
      await subscribeNewsletter(newsletterEmail);
      setNewsletterEmail('');
      notify('Subscribed to Meridian marketplace updates', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Subscription failed', 'error');
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <div className="space-y-12 pb-16">
      {/* Editorial Hero Showcase */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        <div className="relative rounded-2xl overflow-hidden bg-stone-900 border border-stone-200 grid grid-cols-1 lg:grid-cols-12 min-h-[340px]">
          <div className="lg:col-span-6 p-8 sm:p-10 lg:p-12 flex flex-col justify-center space-y-5 text-white z-10">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300">
              Nigeria First · Global Multi-Vendor Hub
            </p>
            <h1 className="font-serif-display text-3xl sm:text-4xl lg:text-[42px] font-semibold leading-[1.12] tracking-tight">
              {heroBanner?.title || 'Direct from Verified Nigerian & Global Sellers'}
            </h1>
            <p className="text-sm sm:text-base text-stone-300 leading-relaxed max-w-lg">
              {heroBanner?.subtitle ||
                'Discover electronics, studio craft, kitchenware, and leather goods from vetted merchants with unified Paystack & Flutterwave checkout.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#catalog"
                className="px-5 py-2.5 rounded-xl bg-white text-stone-900 hover:bg-stone-100 text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                {heroBanner?.ctaLabel || 'Explore Marketplace'}
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={onGoSell}
                className="px-5 py-2.5 rounded-xl border border-white/30 text-white hover:bg-white/10 text-sm font-medium transition-colors cursor-pointer"
              >
                Open a Seller Store
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[220px]">
            <img
              src={heroBanner?.imageUrl ? resolveCatalogImageUrl(heroBanner.imageUrl) : HERO_BANNER_SRC}
              alt="Meridian Marketplace Showcase"
              className="w-full h-full object-cover"
            />
            <div className="hidden lg:block absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-stone-900 to-transparent" />
          </div>
        </div>
      </section>

      {/* Flash Deals Strip */}
      {flashProducts.length > 0 && (
        <section id="flash-deals" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <div className="flex items-end justify-between border-b border-stone-200 pb-3">
            <div className="flex items-center gap-2.5">
              <Flame className="w-5 h-5 text-red-700" />
              <div>
                <h2 className="font-serif-display text-2xl font-semibold text-stone-900">
                  {flashDealPromo?.title || 'Weekend Flash Deals'}
                </h2>
                <p className="text-xs text-stone-500">
                  {flashDealPromo?.subtitle || 'Limited-quantity offers from verified sellers'}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {flashProducts.slice(0, 4).map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                country={country}
                isWishlisted={wishlistIds.includes(p.id)}
                onSelectProduct={onSelectProduct}
                onQuickAdd={onQuickAdd}
                onToggleWishlist={onToggleWishlist}
                onOpenSeller={onSelectSeller}
              />
            ))}
          </div>
        </section>
      )}

      {/* Search, Category Filter & Catalog */}
      <section id="catalog" className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-3" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, brands, or Lagos & Abuja merchant stores..."
                className="w-full pl-10 pr-4 py-2 border border-stone-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5 text-xs text-stone-500">
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters:</span>
              </div>

              <select
                value={minRating}
                onChange={(e) => setMinRating(Number(e.target.value))}
                className="px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white text-stone-700"
              >
                <option value={0}>Any Rating</option>
                <option value={4}>4★ & Up</option>
                <option value={4.5}>4.5★ & Up</option>
              </select>

              <input
                type="number"
                min={0}
                value={maxPriceNaira}
                onChange={(e) => setMaxPriceNaira(e.target.value)}
                placeholder="Max ₦ Price"
                className="w-28 px-3 py-2 border border-stone-200 rounded-xl text-xs bg-white"
              />

              <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 px-2.5 py-2 border border-stone-200 rounded-xl cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                />
                In Stock
              </label>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3 py-2 border border-stone-200 rounded-xl text-xs font-medium bg-white text-stone-900"
              >
                <option value="popular">Sort: Popular</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="rating">Top Rated</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {/* Category Strip */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                selectedCategoryId === 'all'
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              All Categories
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  selectedCategoryId === cat.id
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-2xl p-12 text-center space-y-3">
            <p className="font-serif-display text-xl font-semibold text-stone-900">
              {products.length === 0 ? 'Marketplace Catalog Ready for Setup' : 'No matching products found'}
            </p>
            <p className="text-sm text-stone-500 max-w-md mx-auto">
              {products.length === 0
                ? 'This fresh database starts clean with zero unverified listings. Sign in as administrator to seed initial demo products or invite sellers to publish.'
                : 'Try adjusting your search keywords, price ceiling, or category filter.'}
            </p>
            {products.length === 0 && isAdmin && (
              <button
                type="button"
                onClick={onGoAdmin}
                className="px-5 py-2.5 rounded-xl bg-stone-900 text-white text-sm font-semibold hover:bg-stone-800 cursor-pointer"
              >
                Open Admin Console to Seed Marketplace
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {filteredProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                country={country}
                isWishlisted={wishlistIds.includes(p.id)}
                onSelectProduct={onSelectProduct}
                onQuickAdd={onQuickAdd}
                onToggleWishlist={onToggleWishlist}
                onOpenSeller={onSelectSeller}
              />
            ))}
          </div>
        )}
      </section>

      {/* Featured Verified Merchants */}
      {sellers.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <h2 className="font-serif-display text-2xl font-semibold text-stone-900">
            Featured Merchant Stores
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {sellers.slice(0, 6).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => onSelectSeller(s.id)}
                className="text-left bg-white border border-stone-200 rounded-xl p-5 hover:border-stone-400 transition-colors flex flex-col justify-between gap-3 cursor-pointer"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-stone-500">
                    <span className="flex items-center gap-1.5 font-medium text-stone-700">
                      <Store className="w-3.5 h-3.5" />
                      {s.category || 'Verified Merchant'}
                    </span>
                    <span>{s.state || 'Lagos'}</span>
                  </div>
                  <h3 className="font-serif-display text-lg font-semibold text-stone-900">
                    {s.storeName}
                  </h3>
                  <p className="text-xs text-stone-600 line-clamp-2">{s.description}</p>
                </div>
                <span className="text-xs font-semibold text-red-800 inline-flex items-center gap-1">
                  Visit Storefront <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewedProducts.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <h2 className="font-serif-display text-xl font-semibold text-stone-900">
            Recently Viewed
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {recentlyViewedProducts.slice(0, 4).map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                country={country}
                isWishlisted={wishlistIds.includes(p.id)}
                onSelectProduct={onSelectProduct}
                onQuickAdd={onQuickAdd}
                onToggleWishlist={onToggleWishlist}
                onOpenSeller={onSelectSeller}
              />
            ))}
          </div>
        </section>
      )}

      {/* Footer & Newsletter */}
      <footer className="border-t border-stone-200 bg-white pt-12 pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-5 space-y-2.5">
            <p className="font-serif-display text-xl font-semibold text-stone-900">
              Meridian Marketplace
            </p>
            <p className="text-xs text-stone-600 leading-relaxed max-w-sm">
              Multi-vendor Nigerian and international commerce hub powered by Paystack & Flutterwave split-order fulfillment and escrow resolution.
            </p>
          </div>

          <div className="md:col-span-7">
            <form onSubmit={handleNewsletter} className="bg-[#faf8f7] border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-semibold text-stone-900">Weekly Flash Drops & Merchant Launches</p>
                <p className="text-xs text-stone-500">Get curated Naira deals and new store alerts.</p>
              </div>
              <div className="flex gap-2">
                <div className="relative">
                  <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="pl-9 pr-3 py-2 bg-white border border-stone-200 rounded-lg text-xs w-48 sm:w-56"
                  />
                </div>
                <button
                  type="submit"
                  disabled={subscribing}
                  className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer shrink-0"
                >
                  {subscribing ? 'Saving...' : 'Subscribe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </footer>
    </div>
  );
};
