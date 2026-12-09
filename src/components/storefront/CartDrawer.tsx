import React from 'react';
import { X, Trash2, Plus, Minus, ShoppingBag, Store, ArrowRight } from 'lucide-react';
import { CartItem, CountryConfig } from '../../types/marketplace';
import { useCartStore } from '../../store/useCartStore';
import { formatMoneyFromKobo } from '../../lib/currency/countries';
import { resolveCatalogImageUrl } from '../../lib/media/catalogAssets';

interface CartDrawerProps {
  country: CountryConfig;
  onCheckout: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({ country, onCheckout }) => {
  const {
    items,
    isCartDrawerOpen,
    setCartDrawerOpen,
    updateQuantity,
    removeItem,
    clearCart
  } = useCartStore();

  if (!isCartDrawerOpen) return null;

  const grouped = new Map<string, { sellerName: string; items: CartItem[] }>();
  for (const item of items) {
    const existing = grouped.get(item.sellerId) || { sellerName: item.sellerName, items: [] };
    existing.items.push(item);
    grouped.set(item.sellerId, existing);
  }

  const subtotalKobo = items.reduce((acc, i) => acc + i.unitPriceKobo * i.quantity, 0);

  return (
    <div className="fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-xs flex justify-end">
      <div className="bg-white w-full max-w-md h-full flex flex-col shadow-2xl border-l border-stone-200">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-stone-900" />
            <h2 className="font-serif-display text-lg font-semibold text-stone-900">
              Your Cart ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {items.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-stone-500 hover:text-red-700 cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => setCartDrawerOpen(false)}
              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 cursor-pointer"
              aria-label="Close cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-[#faf8f7]">
          {items.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <ShoppingBag className="w-10 h-10 text-stone-300 mx-auto" />
              <p className="text-sm font-medium text-stone-800">Your marketplace cart is empty</p>
              <p className="text-xs text-stone-500 max-w-xs mx-auto">
                Add items from verified merchants across Nigeria and international sellers to begin checkout.
              </p>
            </div>
          ) : (
            Array.from(grouped.entries()).map(([sellerId, group]) => {
              const vendorSubtotal = group.items.reduce(
                (acc, it) => acc + it.unitPriceKobo * it.quantity,
                0
              );
              return (
                <div key={sellerId} className="bg-white border border-stone-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-800 flex items-center gap-1.5">
                      <Store className="w-3.5 h-3.5 text-stone-500" />
                      {group.sellerName}
                    </span>
                    <span className="font-mono-num text-stone-600">
                      {formatMoneyFromKobo(vendorSubtotal, country)}
                    </span>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {group.items.map((item) => (
                      <div key={item.id} className="p-3.5 flex gap-3">
                        <img
                          src={resolveCatalogImageUrl(item.imageUrl)}
                          alt={item.productName}
                          className="w-16 h-16 rounded-lg object-cover border border-stone-200 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-stone-900 line-clamp-1">
                            {item.productName}
                          </p>
                          {item.variantLabel && (
                            <p className="text-xs text-stone-500 mt-0.5">{item.variantLabel}</p>
                          )}
                          <p className="font-mono-num text-xs font-semibold text-stone-900 mt-1">
                            {formatMoneyFromKobo(item.unitPriceKobo, country)}
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <div className="inline-flex items-center border border-stone-200 rounded-md">
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                                aria-label="Decrease item quantity"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2 text-xs font-mono-num font-medium">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                className="p-1 text-stone-600 hover:text-stone-900 cursor-pointer"
                                aria-label="Increase item quantity"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => removeItem(item.id)}
                              className="text-stone-400 hover:text-red-700 p-1 cursor-pointer"
                              aria-label="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 border-t border-stone-200 bg-white space-y-3">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Vendor shipments</span>
              <span>{grouped.size} independent parcel(s)</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-stone-700">Estimated Subtotal</span>
              <span className="font-mono-num text-lg font-bold text-stone-900">
                {formatMoneyFromKobo(subtotalKobo, country)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCartDrawerOpen(false);
                onCheckout();
              }}
              className="w-full py-3 rounded-xl bg-stone-900 text-white hover:bg-red-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              Proceed to Unified Checkout
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
