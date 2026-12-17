import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Trash2,
  ShoppingBag,
  Minus,
  Plus,
  Store,
  ShieldCheck,
  ArrowRight,
  Package,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { formatCurrency, assetUrl } from '../utils/api';
import QuantityInput from '../components/ui/QuantityInput';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

export default function Cart() {
  const { items, updateQty, removeItem, total } = useCart();

  const groupedByStore = useMemo(() => {
    const groups = {};
    items.forEach((item) => {
      const key = item.seller_id || 'store';
      if (!groups[key]) {
        groups[key] = {
          seller_name: item.seller_name || 'Toko Happy Shopping',
          items: [],
        };
      }
      groups[key].items.push(item);
    });
    return Object.entries(groups);
  }, [items]);

  const totalQty = items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-5 sm:py-7 md:pb-12">
        <div className="mb-5 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">
              Keranjang Belanja
            </h1>
            {items.length > 0 && (
              <p className="mt-0.5 text-xs text-gray-500">
                {totalQty} barang dari {groupedByStore.length} toko
              </p>
            )}
          </div>
          {items.length > 0 && (
            <Link
              to="/products"
              className="text-xs font-semibold text-primary-600 hover:underline sm:text-sm"
            >
              + Tambah Produk Lain
            </Link>
          )}
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-gray-200/80 bg-white px-6 py-16 text-center">
            <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-gray-100 text-gray-400">
              <ShoppingBag size={30} />
            </div>
            <h2 className="text-base font-bold text-gray-900">
              Keranjang belanja Anda masih kosong
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Yuk jelajahi katalog dan temukan produk yang Anda butuhkan.
            </p>
            <Link to="/products" className="btn-primary mt-5 inline-flex">
              Mulai Belanja
            </Link>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-12">
            {/* Left: Store-grouped cart items */}
            <div className="space-y-4 lg:col-span-8">
              {groupedByStore.map(([sellerId, group]) => (
                <div
                  key={sellerId}
                  className="overflow-hidden rounded-xl border border-gray-200/80 bg-white"
                >
                  <div className="flex items-center gap-2 border-b border-gray-100 bg-gray-50/70 px-4 py-3">
                    <Store size={15} className="text-primary-600" />
                    <span className="text-sm font-bold text-gray-900">
                      {group.seller_name}
                    </span>
                  </div>

                  <div className="divide-y divide-gray-100">
                    {group.items.map((item) => (
                      <div
                        key={item.variant_id}
                        className="flex gap-3.5 p-4 sm:gap-4"
                      >
                        <Link
                          to={`/products/${item.product_id}`}
                          className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100 sm:h-24 sm:w-24"
                        >
                          {item.image ? (
                            <img
                              src={assetUrl(item.image)}
                              alt={item.product_name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-gray-300">
                              <Package size={24} />
                            </div>
                          )}
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <Link
                                to={`/products/${item.product_id}`}
                                className="line-clamp-2 text-sm font-semibold text-gray-900 hover:text-primary-700"
                              >
                                {item.product_name}
                              </Link>
                              <button
                                type="button"
                                onClick={() => removeItem(item.variant_id)}
                                title="Hapus dari keranjang"
                                className="rounded p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                            {(item.model || item.variant_name) && (
                              <p className="mt-0.5 text-xs text-gray-500">
                                {[item.model, item.variant_name]
                                  .filter(Boolean)
                                  .join(' • ')}
                              </p>
                            )}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                            <p className="price-text text-sm font-bold text-gray-900 sm:text-base">
                              {formatCurrency(item.price)}
                            </p>

                            <div className="flex items-center gap-3">
                              <div className="inline-flex items-center rounded-lg border border-gray-300">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQty(
                                      item.variant_id,
                                      Math.max(1, item.quantity - 1),
                                    )
                                  }
                                  className="p-1.5 text-gray-600 hover:text-primary-600"
                                >
                                  <Minus size={13} />
                                </button>
                                <QuantityInput
                                  value={item.quantity}
                                  max={item.stock}
                                  onChange={(qty) =>
                                    updateQty(item.variant_id, qty)
                                  }
                                  className="price-text w-10 border-0 bg-transparent !py-1 text-center text-xs font-semibold shadow-none focus:ring-0"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateQty(
                                      item.variant_id,
                                      Math.min(item.stock, item.quantity + 1),
                                    )
                                  }
                                  className="p-1.5 text-gray-600 hover:text-primary-600"
                                >
                                  <Plus size={13} />
                                </button>
                              </div>

                              <p className="price-text hidden min-w-[96px] text-right text-sm font-extrabold text-primary-700 sm:block">
                                {formatCurrency(item.price * item.quantity)}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Right: Sticky Summary */}
            <div className="lg:col-span-4">
              <div className="sticky top-28 rounded-xl border border-gray-200/80 bg-white p-5">
                <h2 className="text-sm font-bold text-gray-900">
                  Ringkasan Belanja
                </h2>

                <div className="mt-4 space-y-2 border-b border-gray-100 pb-4 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>Total Harga ({totalQty} barang)</span>
                    <span className="price-text font-semibold text-gray-900">
                      {formatCurrency(total)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-gray-500">
                    <span>Ongkos Kirim</span>
                    <span>Dihitung saat checkout</span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between">
                  <span className="text-sm font-bold text-gray-900">
                    Total Sementara
                  </span>
                  <span className="price-text text-lg font-extrabold text-primary-700">
                    {formatCurrency(total)}
                  </span>
                </div>

                <Link
                  to="/checkout"
                  className="btn-primary mt-5 w-full !py-3"
                >
                  Lanjut ke Checkout <ArrowRight size={16} />
                </Link>

                <p className="mt-3 flex items-center justify-center gap-1.5 text-[11px] text-gray-500">
                  <ShieldCheck size={14} className="text-primary-600" />
                  Pembayaran aman DOKU VA, QRIS, Saldo, &amp; COD
                </p>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile sticky checkout bar */}
      {items.length > 0 && (
        <div className="fixed inset-x-0 bottom-14 z-30 border-t border-gray-200 bg-white px-4 py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] md:hidden">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] text-gray-500">
                Total ({totalQty} barang)
              </p>
              <p className="price-text text-base font-extrabold text-primary-700">
                {formatCurrency(total)}
              </p>
            </div>
            <Link to="/checkout" className="btn-primary !px-5 !py-2.5 text-xs">
              Checkout <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
