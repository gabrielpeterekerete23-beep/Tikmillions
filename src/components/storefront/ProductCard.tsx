import React from 'react';
import { Heart, Star, Plus } from 'lucide-react';
import { CountryConfig, Product } from '../../types/marketplace';
import { formatMoneyFromKobo, getDiscountPercent } from '../../lib/currency/countries';
import { resolveCatalogImageUrl } from '../../lib/media/catalogAssets';

interface ProductCardProps {
  product: Product;
  country: CountryConfig;
  isWishlisted: boolean;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenSeller?: (sellerId: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  country,
  isWishlisted,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onOpenSeller
}) => {
  const effectivePriceKobo =
    product.isFlashSale && product.flashSalePriceKobo
      ? product.flashSalePriceKobo
      : product.priceKobo;

  const discountPct = getDiscountPercent(effectivePriceKobo, product.compareAtPriceKobo || product.priceKobo);
  const outOfStock = product.stock <= 0;

  return (
    <article className="group bg-white border border-stone-200/80 rounded-xl overflow-hidden flex flex-col transition-shadow hover:shadow-md">
      <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
        <button
          type="button"
          onClick={() => onSelectProduct(product)}
          className="w-full h-full block cursor-pointer"
        >
          <img
            src={resolveCatalogImageUrl(product.imageUrls[0])}
            alt={product.name}
            loading="lazy"
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        </button>

        {/* Single clean corner indicator max (respects Zero-Pill Discipline) */}
        {discountPct && discountPct > 0 && !outOfStock && (
          <span className="absolute top-3 left-3 bg-red-700 text-white text-[11px] font-mono-num font-semibold px-2 py-0.5 rounded-md">
            -{discountPct}%
          </span>
        )}
        {outOfStock && (
          <span className="absolute top-3 left-3 bg-stone-900/85 text-white text-[11px] font-medium px-2 py-0.5 rounded-md">
            Out of Stock
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleWishlist(product.id);
          }}
          aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
          className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 backdrop-blur-xs border border-stone-200/80 flex items-center justify-center text-stone-600 hover:text-red-700 transition-colors cursor-pointer"
        >
          <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-700 text-red-700' : ''}`} />
        </button>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
            <button
              type="button"
              onClick={() => onOpenSeller?.(product.sellerId)}
              className="truncate hover:text-stone-900 transition-colors cursor-pointer text-left"
            >
              {product.sellerName}
            </button>
            {typeof product.ratingAverage === 'number' && product.ratingAverage > 0 && (
              <span className="flex items-center gap-1 shrink-0 font-mono-num text-stone-700">
                <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                {product.ratingAverage.toFixed(1)}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelectProduct(product)}
            className="mt-1.5 text-left block w-full cursor-pointer"
          >
            <h3 className="text-sm font-semibold text-stone-900 line-clamp-2 group-hover:text-red-800 transition-colors leading-snug">
              {product.name}
            </h3>
          </button>

          {product.variants && product.variants.length > 0 && (
            <p className="mt-1 text-xs text-stone-500">
              {product.variants.length} options available
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-stone-100 flex items-end justify-between gap-2">
          <div>
            <p className="font-mono-num text-base font-semibold text-stone-900">
              {formatMoneyFromKobo(effectivePriceKobo, country)}
            </p>
            {(product.compareAtPriceKobo && product.compareAtPriceKobo > effectivePriceKobo) ||
            (product.isFlashSale && product.flashSalePriceKobo) ? (
              <p className="font-mono-num text-xs text-stone-400 line-through">
                {formatMoneyFromKobo(product.compareAtPriceKobo || product.priceKobo, country)}
              </p>
            ) : null}
          </div>

          <button
            type="button"
            disabled={outOfStock}
            onClick={() => onQuickAdd(product)}
            className="px-3 py-1.5 rounded-lg bg-stone-900 text-white hover:bg-red-800 disabled:bg-stone-200 disabled:text-stone-400 text-xs font-medium flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add
          </button>
        </div>
      </div>
    </article>
  );
};
