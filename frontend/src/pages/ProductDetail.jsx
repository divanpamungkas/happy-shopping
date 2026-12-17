import { useEffect, useMemo, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ShoppingCart,
  MessageCircle,
  Store,
  Minus,
  Plus,
  ChevronRight,
  ShieldCheck,
  Truck,
  Package,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { get, post } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import { formatCurrency, assetUrl } from '../utils/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import BrandLogo from '../components/ui/BrandLogo';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedModel, setSelectedModel] = useState('');
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [activeImage, setActiveImage] = useState('');
  const [qty, setQty] = useState(1);
  const { addItem, buyNow } = useCart();
  const { user } = useAuth();

  useEffect(() => {
    setLoading(true);
    get(API_ENDPOINTS.PRODUCTS.DETAIL(id))
      .then((res) => {
        const prod = res.data;
        setProduct(prod);
        const namedModels = [
          ...new Set((prod.variants || []).map((v) => v.model).filter(Boolean)),
        ];
        setSelectedModel(namedModels[0] || '');
        const firstVariant = (prod.variants || [])[0] || null;
        setSelectedVariant(firstVariant);
        setActiveImage(firstVariant?.image || prod.images?.[0] || '');
        setQty(1);
      })
      .finally(() => setLoading(false));
  }, [id]);

  const modelVariants = useMemo(
    () =>
      (product?.variants || []).filter(
        (v) => !selectedModel || v.model === selectedModel,
      ),
    [product, selectedModel],
  );
  const uniqueModels = useMemo(
    () => [
      ...new Set((product?.variants || []).map((v) => v.model).filter(Boolean)),
    ],
    [product],
  );
  const showModelPicker = uniqueModels.length > 0;
  const showVariantPicker = modelVariants.some((v) => v.variant_name);

  useEffect(() => {
    if (modelVariants.length) {
      setSelectedVariant(modelVariants[0]);
      if (modelVariants[0]?.image) setActiveImage(modelVariants[0].image);
    }
  }, [selectedModel, product]);

  const gallery = useMemo(() => {
    const imgs = [...(product?.images || [])];
    (product?.variants || []).forEach((v) => {
      if (v.image && !imgs.includes(v.image)) imgs.push(v.image);
    });
    return imgs;
  }, [product]);

  const currentPrice = Number(selectedVariant?.price || product?.price || 0);
  const currentStock = Number(selectedVariant?.stock ?? 0);
  const outOfStock = selectedVariant ? currentStock <= 0 : false;
  const subtotal = currentPrice * qty;

  const validateSelection = () => {
    if (!selectedVariant) {
      toast.error('Pilih varian terlebih dahulu');
      return false;
    }
    if (currentStock < qty || currentStock <= 0) {
      toast.error('Stok tidak mencukupi');
      return false;
    }
    return true;
  };

  const handleAddCart = () => {
    if (!validateSelection()) return;
    addItem(product, selectedVariant, qty);
    toast.success('Produk ditambahkan ke keranjang');
  };

  const goToCheckout = () => {
    if (!user) {
      navigate('/login', { state: { from: { pathname: '/checkout' } } });
      toast('Silakan masuk untuk melanjutkan checkout');
      return;
    }
    if (user.role === 'admin') {
      toast.error('Admin tidak dapat melakukan checkout');
      return;
    }
    navigate('/checkout');
  };

  const handleBuyNow = () => {
    if (!validateSelection()) return;
    buyNow(product, selectedVariant, qty);
    goToCheckout();
  };

  const startChat = async () => {
    if (!user) {
      navigate('/login');
      return toast.error('Masuk terlebih dahulu untuk chat penjual');
    }
    try {
      const res = await post(API_ENDPOINTS.CHAT.CONVERSATIONS, {
        seller_id: product.seller_user_id,
        product_id: product.id,
      });
      navigate(`/buyer/chat?conv=${res.data.id}`);
    } catch (err) {
      toast.error(err.message || 'Gagal membuka chat');
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
        <Navbar />
        <div className="flex flex-1 items-center justify-center py-20">
          <LoadingSpinner />
        </div>
        <Footer />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
        <Navbar />
        <div className="mx-auto flex max-w-md flex-1 flex-col items-center justify-center px-4 py-20 text-center">
          <Package size={44} className="mb-3 text-gray-300" />
          <h1 className="text-lg font-bold text-gray-900">
            Produk tidak ditemukan
          </h1>
          <Link to="/products" className="btn-primary mt-4">
            Kembali ke Katalog
          </Link>
        </div>
        <Footer />
      </div>
    );
  }

  const displayImage = activeImage || selectedVariant?.image || product.images?.[0];

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-24 pt-4 sm:py-6 md:pb-10">
        {/* Breadcrumb */}
        <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          <Link to="/" className="hover:text-primary-600">
            Beranda
          </Link>
          <ChevronRight size={13} />
          <Link to="/products" className="hover:text-primary-600">
            Katalog
          </Link>
          {product.category_name && (
            <>
              <ChevronRight size={13} />
              <Link
                to={`/products?category_id=${product.category_id}`}
                className="hover:text-primary-600"
              >
                {product.category_name}
              </Link>
            </>
          )}
          <ChevronRight size={13} />
          <span className="max-w-[200px] truncate font-medium text-gray-800 sm:max-w-md">
            {product.name}
          </span>
        </nav>

        {/* Main 3-column marketplace detail */}
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Col 1: Product Gallery */}
          <div className="lg:col-span-4">
            <div className="sticky top-28 rounded-xl border border-gray-200/80 bg-white p-3">
              <div className="aspect-square overflow-hidden rounded-lg bg-gray-100">
                {displayImage ? (
                  <img
                    src={assetUrl(displayImage)}
                    alt={product.name}
                    className="h-full w-full object-cover"
                    key={displayImage}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center text-gray-300">
                    <Package size={48} />
                  </div>
                )}
              </div>

              {gallery.length > 1 && (
                <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto pb-1">
                  {gallery.map((img, i) => {
                    const selected = img === displayImage;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setActiveImage(img)}
                        className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                          selected
                            ? 'border-primary-600'
                            : 'border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        <img
                          src={assetUrl(img)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Col 2: Product Info, Variants, Store & Description */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-xl border border-gray-200/80 bg-white p-5">
              <h1 className="text-lg font-bold leading-snug text-gray-900 sm:text-xl">
                {product.name}
              </h1>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                <span>
                  Terjual{' '}
                  <strong className="price-text text-gray-800">
                    {product.sold_count || 0}
                  </strong>
                </span>
                {selectedVariant?.sku && (
                  <>
                    <span>•</span>
                    <span>SKU: {selectedVariant.sku}</span>
                  </>
                )}
                {product.weight && (
                  <>
                    <span>•</span>
                    <span>Berat: {product.weight}g</span>
                  </>
                )}
              </div>

              {/* Price strip */}
              <div className="mt-4 rounded-lg bg-[#F5F6F8] px-4 py-3">
                <p className="price-text text-2xl font-extrabold text-gray-900 sm:text-3xl">
                  {formatCurrency(currentPrice)}
                </p>
              </div>

              {/* Model & Variant Pickers */}
              {showModelPicker && (
                <div className="mt-5">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                    Pilih Model:{' '}
                    <span className="normal-case text-gray-900">
                      {selectedModel}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {uniqueModels.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSelectedModel(m)}
                        className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                          selectedModel === m
                            ? 'border-primary-600 bg-primary-50 text-primary-700'
                            : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {showVariantPicker && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-500">
                    Pilih Varian:{' '}
                    <span className="normal-case text-gray-900">
                      {selectedVariant?.variant_name}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {modelVariants
                      .filter((v) => v.variant_name)
                      .map((v) => {
                        const disabled = Number(v.stock || 0) <= 0;
                        const active = selectedVariant?.id === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setSelectedVariant(v);
                              if (v.image) setActiveImage(v.image);
                              setQty(1);
                            }}
                            className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                              disabled
                                ? 'cursor-not-allowed border-gray-200 bg-gray-100 text-gray-400 line-through'
                                : active
                                  ? 'border-primary-600 bg-primary-50 text-primary-700'
                                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
                            }`}
                          >
                            {v.variant_name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* Store Row */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-4">
                <Link
                  to={`/products?seller_id=${product.seller_user_id}`}
                  className="flex items-center gap-3 group"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-50 text-primary-700">
                    <Store size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-gray-900 group-hover:text-primary-700">
                      {product.seller_name}
                    </p>
                    <p className="text-xs text-gray-500">
                      Lihat semua produk toko
                    </p>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={startChat}
                  className="btn-secondary !px-3.5 !py-1.5 text-xs"
                >
                  <MessageCircle size={14} /> Chat Penjual
                </button>
              </div>
            </div>

            {/* Description */}
            <div className="rounded-xl border border-gray-200/80 bg-white p-5">
              <h2 className="border-b border-gray-100 pb-3 text-sm font-bold text-gray-900">
                Deskripsi Produk
              </h2>
              <div
                className="prose prose-sm mt-3 max-w-none text-gray-700"
                dangerouslySetInnerHTML={{
                  __html:
                    product.description ||
                    '<p class="text-gray-400">Belum ada deskripsi produk.</p>',
                }}
              />
            </div>
          </div>

          {/* Col 3: Sticky Purchase Card (Desktop & Tablet) */}
          <div className="lg:col-span-3">
            <div className="sticky top-28 space-y-4 rounded-xl border border-gray-200/80 bg-white p-4">
              <h2 className="text-sm font-bold text-gray-900">
                Atur Jumlah Pembelian
              </h2>

              {(selectedVariant?.model || selectedVariant?.variant_name) && (
                <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
                  Varian:{' '}
                  <strong className="text-gray-900">
                    {[selectedVariant.model, selectedVariant.variant_name]
                      .filter(Boolean)
                      .join(' - ')}
                  </strong>
                </p>
              )}

              <div className="flex items-center justify-between">
                <div className="inline-flex items-center rounded-lg border border-gray-300">
                  <button
                    type="button"
                    disabled={qty <= 1}
                    onClick={() => setQty(Math.max(1, qty - 1))}
                    className="p-2 text-gray-600 hover:text-primary-600 disabled:opacity-40"
                    aria-label="Kurangi jumlah"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="price-text w-10 text-center text-sm font-semibold">
                    {qty}
                  </span>
                  <button
                    type="button"
                    disabled={outOfStock || qty >= currentStock}
                    onClick={() =>
                      setQty(Math.min(currentStock || 1, qty + 1))
                    }
                    className="p-2 text-gray-600 hover:text-primary-600 disabled:opacity-40"
                    aria-label="Tambah jumlah"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <span
                  className={`price-text text-xs font-medium ${
                    outOfStock ? 'text-red-600' : 'text-gray-500'
                  }`}
                >
                  {outOfStock ? 'Stok habis' : `Stok: ${currentStock}`}
                </span>
              </div>

              <div className="flex items-center justify-between border-t border-gray-100 pt-3">
                <span className="text-xs text-gray-500">Subtotal</span>
                <span className="price-text text-lg font-extrabold text-gray-900">
                  {formatCurrency(subtotal)}
                </span>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={handleAddCart}
                  className="btn-primary w-full"
                >
                  <ShoppingCart size={16} /> + Keranjang
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={handleBuyNow}
                  className="btn-secondary w-full !border-primary-600 !text-primary-700 hover:!bg-primary-50"
                >
                  Beli Langsung
                </button>
              </div>

              <div className="space-y-2.5 border-t border-gray-100 pt-3 text-[11px] text-gray-500">
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 font-medium text-gray-600">
                    <Truck size={13} className="shrink-0 text-primary-600" />
                    Ekspedisi Tersedia
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <BrandLogo brand="jne" size="xs" />
                    <BrandLogo brand="jnt" size="xs" />
                    <BrandLogo brand="sicepat" size="xs" />
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 flex items-center gap-1.5 font-medium text-gray-600">
                    <ShieldCheck size={13} className="shrink-0 text-primary-600" />
                    Pembayaran Aman
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <BrandLogo brand="qris" size="xs" />
                    <BrandLogo brand="bca" size="xs" />
                    <BrandLogo brand="mandiri" size="xs" />
                    <BrandLogo brand="bni" size="xs" />
                    <BrandLogo brand="bri" size="xs" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Sticky Bottom Buy Bar (sits above mobile nav or replaces bottom CTA on detail page) */}
      <div className="fixed inset-x-0 bottom-14 z-30 border-t border-gray-200 bg-white px-3 py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] md:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={startChat}
            aria-label="Chat penjual"
            className="flex h-10 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-300 text-gray-700"
          >
            <MessageCircle size={18} />
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={handleAddCart}
            className="btn-secondary flex-1 !py-2.5 text-xs !border-primary-600 !text-primary-700"
          >
            + Keranjang
          </button>
          <button
            type="button"
            disabled={outOfStock}
            onClick={handleBuyNow}
            className="btn-primary flex-1 !py-2.5 text-xs"
          >
            Beli Langsung
          </button>
        </div>
      </div>

      <Footer />
    </div>
  );
}
