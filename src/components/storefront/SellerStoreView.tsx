import React, { useEffect } from 'react';
import { ArrowLeft, Star, MapPin, ShieldCheck } from 'lucide-react';
import { CountryConfig, Product, Seller } from '../../types/marketplace';
import { ProductCard } from './ProductCard';
import { STORE_BANNER_SRC, resolveCatalogImageUrl } from '../../lib/media/catalogAssets';

interface SellerStoreViewProps {
  seller: Seller;
  products: Product[];
  country: CountryConfig;
  wishlistIds: string[];
  onBack: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export const SellerStoreView: React.FC<SellerStoreViewProps> = ({
  seller,
  products,
  country,
  wishlistIds,
  onBack,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist
}) => {
  useEffect(() => {
    const prevTitle = document.title;
    document.title = `${seller.storeName} · Official Store | Meridian`;
    window.history.replaceState(null, '', `#store/${seller.slug}`);
    return () => {
      document.title = prevTitle;
    };
  }, [seller]);

  const sellerProducts = products.filter((p) => p.sellerId === seller.id && p.status === 'active');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Marketplace
      </button>

      <div className="bg-white border border-stone-200 rounded-2xl overflow-hidden shadow-xs">
        <div className="h-44 sm:h-56 bg-stone-900 relative overflow-hidden">
          <img
            src={seller.bannerUrl ? resolveCatalogImageUrl(seller.bannerUrl) : STORE_BANNER_SRC}
            alt={seller.storeName}
            className="w-full h-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950/75 via-stone-950/25 to-transparent" />
          <div className="absolute bottom-5 left-6 right-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4 text-white">
            <div>
              <p className="text-xs uppercase tracking-widest text-stone-300 font-medium">
                Verified Merchant Store
              </p>
              <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold mt-0.5">
                {seller.storeName}
              </h1>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <span className="flex items-center gap-1 font-mono-num">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                {(seller.ratingAverage || 5).toFixed(1)}
              </span>
              {seller.state && (
                <span className="flex items-center gap-1 text-stone-200">
                  <MapPin className="w-3.5 h-3.5" />
                  {seller.state}, {seller.countryCode || 'NG'}
                </span>
              )}
              <span className="flex items-center gap-1 text-emerald-300">
                <ShieldCheck className="w-3.5 h-3.5" />
                Escrow Protected
              </span>
            </div>
          </div>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
          <div className="md:col-span-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
              About This Store
            </h2>
            <p className="text-stone-700 leading-relaxed">
              {seller.description || 'Verified independent merchant selling curated items across Nigeria.'}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-1.5">
              Shipping & Return Policy
            </h2>
            <p className="text-stone-600 text-xs leading-relaxed">
              {seller.policies || 'Orders ship within 24–48 business hours. 7-day return guarantee on unopened items.'}
            </p>
          </div>
        </div>
      </div>

      <section className="space-y-4">
        <h2 className="font-serif-display text-xl font-semibold text-stone-900">
          Store Catalog ({sellerProducts.length})
        </h2>
        {sellerProducts.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center text-sm text-stone-500">
            This store has no active listings at the moment.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {sellerProducts.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                country={country}
                isWishlisted={wishlistIds.includes(p.id)}
                onSelectProduct={onSelectProduct}
                onQuickAdd={onQuickAdd}
                onToggleWishlist={onToggleWishlist}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
