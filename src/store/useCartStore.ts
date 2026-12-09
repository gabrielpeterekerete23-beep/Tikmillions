import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CartItem, CountryConfig, Product, ProductVariant } from '../types/marketplace';
import { DEFAULT_COUNTRIES } from '../lib/currency/countries';

interface CartState {
  items: CartItem[];
  wishlistIds: string[];
  recentlyViewedIds: string[];
  activeCountry: CountryConfig;
  isCartDrawerOpen: boolean;
  addItem: (product: Product, quantity?: number, variant?: ProductVariant) => void;
  updateQuantity: (itemId: string, quantity: number) => void;
  removeItem: (itemId: string) => void;
  clearCart: () => void;
  setCartItems: (items: CartItem[]) => void;
  toggleWishlistLocal: (productId: string) => void;
  setWishlistIds: (ids: string[]) => void;
  recordRecentlyViewed: (productId: string) => void;
  setActiveCountry: (country: CountryConfig) => void;
  setCartDrawerOpen: (open: boolean) => void;
}

export const useCartStore = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      wishlistIds: [],
      recentlyViewedIds: [],
      activeCountry: DEFAULT_COUNTRIES[0],
      isCartDrawerOpen: false,

      addItem: (product, quantity = 1, variant) => {
        const variantSku = variant?.sku || product.sku;
        const itemId = `${product.id}_${variantSku}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
        const effectivePrice = variant
          ? variant.priceKobo
          : product.isFlashSale && product.flashSalePriceKobo
          ? product.flashSalePriceKobo
          : product.priceKobo;
        const maxStock = variant ? variant.stock : product.stock;

        if (maxStock <= 0) return;

        set((state) => {
          const existing = state.items.find((i) => i.id === itemId);
          if (existing) {
            const nextQty = Math.min(maxStock, existing.quantity + quantity);
            return {
              items: state.items.map((i) =>
                i.id === itemId
                  ? { ...i, quantity: nextQty, unitPriceKobo: effectivePrice, maxStock }
                  : i
              )
            };
          }
          const newItem: CartItem = {
            id: itemId,
            productId: product.id,
            sellerId: product.sellerId,
            sellerOwnerId: product.sellerOwnerId,
            sellerName: product.sellerName,
            productName: product.name,
            productSlug: product.slug,
            imageUrl: product.imageUrls[0] || '',
            variantSku: variant?.sku,
            variantLabel: variant?.label,
            unitPriceKobo: effectivePrice,
            maxStock,
            quantity: Math.min(maxStock, Math.max(1, quantity))
          };
          return { items: [...state.items, newItem] };
        });
      },

      updateQuantity: (itemId, quantity) => {
        if (quantity <= 0) {
          get().removeItem(itemId);
          return;
        }
        set((state) => ({
          items: state.items.map((i) =>
            i.id === itemId ? { ...i, quantity: Math.min(i.maxStock, quantity) } : i
          )
        }));
      },

      removeItem: (itemId) => {
        set((state) => ({
          items: state.items.filter((i) => i.id !== itemId)
        }));
      },

      clearCart: () => set({ items: [] }),

      setCartItems: (items) => set({ items }),

      toggleWishlistLocal: (productId) => {
        set((state) => {
          const exists = state.wishlistIds.includes(productId);
          return {
            wishlistIds: exists
              ? state.wishlistIds.filter((id) => id !== productId)
              : [...state.wishlistIds, productId]
          };
        });
      },

      setWishlistIds: (ids) => set({ wishlistIds: ids }),

      recordRecentlyViewed: (productId) => {
        set((state) => {
          const filtered = state.recentlyViewedIds.filter((id) => id !== productId);
          return { recentlyViewedIds: [productId, ...filtered].slice(0, 10) };
        });
      },

      setActiveCountry: (country) => set({ activeCountry: country }),

      setCartDrawerOpen: (open) => set({ isCartDrawerOpen: open })
    }),
    {
      name: 'meridian_marketplace_cart_v1',
      partialize: (state) => ({
        items: state.items,
        wishlistIds: state.wishlistIds,
        recentlyViewedIds: state.recentlyViewedIds,
        activeCountry: state.activeCountry
      })
    }
  )
);
