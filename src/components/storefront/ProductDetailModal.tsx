import React, { useEffect, useState } from 'react';
import {
  X,
  Star,
  Heart,
  ShoppingBag,
  Store,
  ShieldCheck,
  ZoomIn,
  Flag,
  CheckCircle2,
  Minus,
  Plus
} from 'lucide-react';
import {
  CountryConfig,
  Product,
  ProductReview,
  ProductVariant
} from '../../types/marketplace';
import { formatMoneyFromKobo, getDiscountPercent } from '../../lib/currency/countries';
import { resolveCatalogImageUrl } from '../../lib/media/catalogAssets';
import { fetchProductReviews, submitProductReview } from '../../services/marketplaceService';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../ui/Toast';
import { ReviewFormSchema } from '../../schemas/validation';
import { doc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase/client';

interface ProductDetailModalProps {
  product: Product | null;
  relatedProducts: Product[];
  country: CountryConfig;
  isWishlisted: boolean;
  onClose: () => void;
  onAddToCart: (product: Product, quantity: number, variant?: ProductVariant) => void;
  onBuyNow: (product: Product, quantity: number, variant?: ProductVariant) => void;
  onToggleWishlist: (productId: string) => void;
  onSelectSeller: (sellerId: string) => void;
  onSelectProduct: (product: Product) => void;
  onOpenAuth: () => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  relatedProducts,
  country,
  isWishlisted,
  onClose,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onSelectSeller,
  onSelectProduct,
  onOpenAuth
}) => {
  const { firebaseUser, profile } = useAuth();
  const { notify } = useToast();

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);

  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(false);

  const [ratingInput, setRatingInput] = useState(5);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!product) return;
    setSelectedImageIdx(0);
    setZoomed(false);
    setQuantity(1);
    setSelectedVariant(product.variants && product.variants.length > 0 ? product.variants[0] : undefined);

    // Sync browser SEO metadata & URL hash
    const prevTitle = document.title;
    document.title = `${product.name} · ${product.sellerName} | Meridian`;
    window.history.replaceState(null, '', `#product/${product.slug}`);

    setLoadingReviews(true);
    fetchProductReviews(product.id)
      .then((list) => setReviews(list))
      .catch(() => setReviews([]))
      .finally(() => setLoadingReviews(false));

    return () => {
      document.title = prevTitle;
    };
  }, [product]);

  if (!product) return null;

  const effectivePriceKobo = selectedVariant
    ? selectedVariant.priceKobo
    : product.isFlashSale && product.flashSalePriceKobo
    ? product.flashSalePriceKobo
    : product.priceKobo;

  const activeSku = selectedVariant?.sku || product.sku;
  const activeStock = selectedVariant ? selectedVariant.stock : product.stock;
  const discountPct = getDiscountPercent(effectivePriceKobo, product.compareAtPriceKobo || product.priceKobo);

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    if (!firebaseUser.emailVerified) {
      notify('Verify your email to publish reviews', 'error');
      onOpenAuth();
      return;
    }

    const parsed = ReviewFormSchema.safeParse({
      rating: ratingInput,
      title: reviewTitle,
      comment: reviewComment
    });
    if (!parsed.success) {
      notify(parsed.error.issues[0]?.message || 'Check your review fields', 'error');
      return;
    }

    setSubmittingReview(true);
    try {
      const created = await submitProductReview({
        product,
        userId: firebaseUser.uid,
        userName: profile?.displayName || firebaseUser.displayName || 'Verified Shopper',
        rating: parsed.data.rating,
        title: parsed.data.title,
        comment: parsed.data.comment,
        verifiedPurchase: true,
        currentReviews: reviews
      });
      setReviews((prev) => [created, ...prev]);
      setReviewTitle('');
      setReviewComment('');
      setRatingInput(5);
      notify('Thank you — your review is now live', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to post review', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleFlagReview = async (reviewId: string) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    try {
      await updateDoc(doc(db, 'reviews', reviewId), {
        status: 'flagged',
        updatedAt: serverTimestamp()
      });
      setReviews((prev) => prev.filter((r) => r.id !== reviewId));
      notify('Review flagged for moderator audit', 'info');
    } catch {
      notify('Sign in with a verified email to flag reviews', 'error');
    }
  };

  // Schema.org JSON-LD for Product SEO
  const structuredData = {
    '@context': 'https://schema.org/',
    '@type': 'Product',
    name: product.name,
    sku: activeSku,
    description: product.description,
    brand: { '@type': 'Brand', name: product.brand || product.sellerName },
    offers: {
      '@type': 'Offer',
      priceCurrency: country.currency,
      price: ((effectivePriceKobo / 100) * country.exchangeRateFromNgn).toFixed(2),
      availability: activeStock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock'
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-xs overflow-y-auto p-3 sm:p-6">
      <script type="application/ld+json">{JSON.stringify(structuredData)}</script>

      <div className="max-w-5xl mx-auto bg-white border border-stone-200 rounded-2xl shadow-2xl overflow-hidden my-4">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between bg-[#faf8f7]">
          <div className="text-xs text-stone-500 truncate">
            {product.categoryName || 'Marketplace'} · SKU{' '}
            <span className="font-mono-num text-stone-800">{activeSku}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 cursor-pointer"
            aria-label="Close product view"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Image Gallery */}
          <div className="lg:col-span-6 space-y-3">
            <div className="relative aspect-[4/3] bg-stone-100 rounded-xl overflow-hidden border border-stone-200">
              <img
                src={resolveCatalogImageUrl(product.imageUrls[selectedImageIdx] || product.imageUrls[0])}
                alt={product.name}
                onClick={() => setZoomed((z) => !z)}
                className={`w-full h-full object-cover transition-transform duration-300 cursor-zoom-in ${
                  zoomed ? 'scale-150 cursor-zoom-out' : ''
                }`}
              />
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                className="absolute bottom-3 right-3 px-2.5 py-1 rounded-md bg-white/90 border border-stone-200 text-xs font-medium text-stone-700 flex items-center gap-1 cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                {zoomed ? 'Reset' : 'Zoom'}
              </button>
            </div>

            {product.imageUrls.length > 1 && (
              <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                {product.imageUrls.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImageIdx(idx)}
                    className={`w-16 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer ${
                      idx === selectedImageIdx ? 'border-stone-900' : 'border-stone-200'
                    }`}
                  >
                    <img
                      src={resolveCatalogImageUrl(img)}
                      alt={`${product.name} thumbnail ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Purchase Panel */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSelectSeller(product.sellerId);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
                >
                  <Store className="w-3.5 h-3.5" />
                  Sold by <span className="underline">{product.sellerName}</span>
                </button>

                <span className="inline-flex items-center gap-1 text-xs font-mono-num text-stone-700">
                  <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                  {(product.ratingAverage || 0).toFixed(1)} ({reviews.length || product.reviewCount || 0} reviews)
                </span>
              </div>

              <h1 className="font-serif-display text-2xl sm:text-3xl font-semibold text-stone-900 leading-tight">
                {product.name}
              </h1>

              <div className="flex items-baseline gap-3">
                <span className="font-mono-num text-2xl font-bold text-stone-900">
                  {formatMoneyFromKobo(effectivePriceKobo, country)}
                </span>
                {(product.compareAtPriceKobo && product.compareAtPriceKobo > effectivePriceKobo) ||
                (product.isFlashSale && product.flashSalePriceKobo) ? (
                  <>
                    <span className="font-mono-num text-sm text-stone-400 line-through">
                      {formatMoneyFromKobo(product.compareAtPriceKobo || product.priceKobo, country)}
                    </span>
                    {discountPct && (
                      <span className="text-xs font-semibold text-red-700">Save {discountPct}%</span>
                    )}
                  </>
                ) : null}
              </div>

              <p className="text-sm text-stone-600 leading-relaxed">
                {product.description || 'Quality verified item shipped directly from this merchant store.'}
              </p>

              {/* Functional Variant Selector */}
              {product.variants && product.variants.length > 0 && (
                <div className="space-y-2 pt-1">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                    Select Option
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((variant) => {
                      const active = selectedVariant?.sku === variant.sku;
                      const soldOut = variant.stock <= 0;
                      return (
                        <button
                          key={variant.sku}
                          type="button"
                          disabled={soldOut}
                          onClick={() => {
                            setSelectedVariant(variant);
                            setQuantity(1);
                          }}
                          className={`px-3 py-2 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                            active
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-200 bg-white text-stone-800 hover:border-stone-400'
                          } disabled:opacity-45 disabled:line-through`}
                        >
                          {variant.label} · {formatMoneyFromKobo(variant.priceKobo, country)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Quantity & Stock */}
              <div className="flex items-center gap-4 pt-1">
                <div className="flex items-center border border-stone-200 rounded-lg bg-white">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className="p-2 text-stone-600 hover:text-stone-900 cursor-pointer"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="px-3 text-sm font-mono-num font-semibold text-stone-900">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(Math.max(1, activeStock), q + 1))}
                    className="p-2 text-stone-600 hover:text-stone-900 cursor-pointer"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>

                <span className={`text-xs font-medium ${activeStock > 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {activeStock > 0 ? `${activeStock} units in stock` : 'Currently out of stock'}
                </span>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={activeStock <= 0}
                  onClick={() => {
                    onAddToCart(product, quantity, selectedVariant);
                    notify('Added to cart', 'success', `${product.name}`);
                  }}
                  className="sm:col-span-5 py-3 px-4 rounded-xl border border-stone-900 text-stone-900 hover:bg-stone-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <ShoppingBag className="w-4 h-4" />
                  Add to Cart
                </button>
                <button
                  type="button"
                  disabled={activeStock <= 0}
                  onClick={() => {
                    onBuyNow(product, quantity, selectedVariant);
                    onClose();
                  }}
                  className="sm:col-span-5 py-3 px-4 rounded-xl bg-stone-900 text-white hover:bg-red-800 text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  Buy Now
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  className="sm:col-span-2 py-3 rounded-xl border border-stone-200 flex items-center justify-center text-stone-700 hover:text-red-700 cursor-pointer"
                  aria-label="Toggle wishlist"
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-red-700 text-red-700' : ''}`} />
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-stone-500 pt-1">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>Protected by Meridian Escrow Dispute Resolution · Paystack & Flutterwave Verified</span>
              </div>
            </div>

            {/* Specifications Table */}
            {product.specifications && product.specifications.length > 0 && (
              <div className="border-t border-stone-200 pt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-2">
                  Specifications
                </p>
                <dl className="divide-y divide-stone-100 text-xs">
                  {product.specifications.map((spec, idx) => (
                    <div key={idx} className="py-1.5 flex justify-between gap-4">
                      <dt className="text-stone-500">{spec.key}</dt>
                      <dd className="text-stone-900 font-medium text-right">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>

        {/* Reviews & Related Section */}
        <div className="border-t border-stone-200 bg-[#faf8f7] p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-4">
            <h2 className="font-serif-display text-xl font-semibold text-stone-900">
              Customer Reviews ({reviews.length})
            </h2>

            {loadingReviews ? (
              <p className="text-xs text-stone-500">Loading verified reviews...</p>
            ) : reviews.length === 0 ? (
              <p className="text-sm text-stone-500">No reviews yet. Be the first shopper to review this item.</p>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev) => (
                  <div key={rev.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-0.5">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <Star
                              key={n}
                              className={`w-3.5 h-3.5 ${
                                n <= rev.rating ? 'fill-amber-500 text-amber-500' : 'text-stone-300'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-semibold text-stone-900">{rev.title}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleFlagReview(rev.id)}
                        className="text-stone-400 hover:text-red-700 p-1 cursor-pointer"
                        title="Flag inappropriate review"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">{rev.comment}</p>
                    <div className="text-[11px] text-stone-500 flex items-center gap-2 pt-1">
                      <span className="font-medium text-stone-700">{rev.userName}</span>
                      {rev.verifiedPurchase && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" /> Verified Shopper
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <form
              onSubmit={handleReviewSubmit}
              className="bg-white border border-stone-200 rounded-xl p-5 space-y-3.5"
            >
              <h3 className="text-sm font-semibold text-stone-900">Write a Review</h3>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Rating</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRatingInput(star)}
                      className="p-1 cursor-pointer"
                      aria-label={`Rate ${star} stars`}
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= ratingInput ? 'fill-amber-500 text-amber-500' : 'text-stone-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Headline</label>
                <input
                  type="text"
                  required
                  value={reviewTitle}
                  onChange={(e) => setReviewTitle(e.target.value)}
                  placeholder="Excellent build quality and fast Lagos delivery"
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-600 mb-1">Your Feedback</label>
                <textarea
                  rows={3}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share product quality, sizing, and vendor packaging experience..."
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-stone-900"
                />
              </div>
              <button
                type="submit"
                disabled={submittingReview}
                className="w-full py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium hover:bg-stone-800 transition-colors cursor-pointer disabled:opacity-60"
              >
                {submittingReview ? 'Publishing...' : 'Submit Review'}
              </button>
            </form>
          </div>
        </div>

        {/* Related Products */}
        {relatedProducts.length > 0 && (
          <div className="border-t border-stone-200 p-5 sm:p-8 bg-white">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-stone-500 mb-4">
              More From This Category
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {relatedProducts.slice(0, 4).map((rel) => (
                <button
                  key={rel.id}
                  type="button"
                  onClick={() => onSelectProduct(rel)}
                  className="text-left group border border-stone-200 rounded-xl overflow-hidden hover:border-stone-400 transition-colors cursor-pointer"
                >
                  <div className="aspect-[4/3] bg-stone-100 overflow-hidden">
                    <img
                      src={resolveCatalogImageUrl(rel.imageUrls[0])}
                      alt={rel.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-semibold text-stone-900 line-clamp-1">{rel.name}</p>
                    <p className="font-mono-num text-xs text-stone-600 mt-1">
                      {formatMoneyFromKobo(rel.priceKobo, country)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
