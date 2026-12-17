import { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext(null);

function getProductDimensions(product, variant) {
  const hasVariantDimensions = [variant.length_cm, variant.width_cm, variant.height_cm]
    .every(value => value !== null && value !== undefined && value !== '' && Number(value) > 0);

  const source = hasVariantDimensions ? variant : product;

  return {
    length_cm: Number(source.length_cm) > 0 ? Number(source.length_cm) : null,
    width_cm: Number(source.width_cm) > 0 ? Number(source.width_cm) : null,
    height_cm: Number(source.height_cm) > 0 ? Number(source.height_cm) : null
  };
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try { return JSON.parse(localStorage.getItem('hs_cart') || '[]'); } catch { return []; }
  });

  useEffect(() => {
    localStorage.setItem('hs_cart', JSON.stringify(items));
  }, [items]);

  const addItem = (product, variant, qty = 1) => {
    const dimensions = getProductDimensions(product, variant);
    setItems(prev => {
      const idx = prev.findIndex(i => i.variant_id === variant.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...dimensions, quantity: next[idx].quantity + qty };
        return next;
      }
      return [...prev, {
        product_id: product.id,
        variant_id: variant.id,
        product_name: product.name,
        seller_id: product.seller_id || product.seller_user_id,
        seller_name: product.seller_name,
        model: variant.model,
        variant_name: variant.variant_name,
        price: parseFloat(variant.price),
        image: variant.image || product.images?.[0],
        weight: variant.weight || product.weight || 100,
        ...dimensions,
        quantity: qty,
        stock: variant.stock
      }];
    });
  };

  const updateQty = (variantId, qty) => {
    if (qty <= 0) return removeItem(variantId);
    setItems(prev => prev.map(i => i.variant_id === variantId ? { ...i, quantity: qty } : i));
  };

  const removeItem = (variantId) => setItems(prev => prev.filter(i => i.variant_id !== variantId));
  const clearCart = () => setItems([]);

  const buyNow = (product, variant, qty = 1) => {
    const dimensions = getProductDimensions(product, variant);
    const item = {
      product_id: product.id,
      variant_id: variant.id,
      product_name: product.name,
      seller_id: product.seller_id || product.seller_user_id,
      seller_name: product.seller_name,
      model: variant.model,
      variant_name: variant.variant_name,
      price: parseFloat(variant.price),
      image: variant.image || product.images?.[0],
      weight: variant.weight || product.weight || 100,
      ...dimensions,
      quantity: qty,
      stock: variant.stock
    };
    setItems([item]);
  };

  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const count = items.reduce((s, i) => s + i.quantity, 0);

  return (
    <CartContext.Provider value={{ items, addItem, buyNow, updateQty, removeItem, clearCart, total, count }}>
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
