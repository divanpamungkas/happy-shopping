import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronRight,
  ChevronLeft,
  ShoppingBag,
  Truck,
  ShieldCheck,
  CreditCard,
  Headphones,
  Tag,
} from 'lucide-react';
import { get } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import { assetUrl } from '../utils/api';
import ProductCard, {
  ProductCardSkeleton,
} from '../components/product/ProductCard';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import heroImage from '../assets/banner-pilihan-happyshopping.png';

const SORT_TABS = [
  { value: 'popular', label: 'Terlaris' },
  { value: 'newest', label: 'Terbaru' },
  { value: 'price-low', label: 'Harga Termurah' },
  { value: 'price-high', label: 'Harga Tertinggi' },
];

export default function Home() {
  const [banners, setBanners] = useState([]);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('popular');
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    let active = true;

    Promise.allSettled([
      get(API_ENDPOINTS.BANNERS.LIST),
      get(API_ENDPOINTS.CATEGORIES.LIST),
      get(API_ENDPOINTS.PRODUCTS.LIST, { limit: 25, sort: 'popular' }),
    ])
      .then(([bannerRes, categoryRes, productRes]) => {
        if (!active) return;
        if (bannerRes.status === 'fulfilled') {
          setBanners(bannerRes.value?.data || []);
        }
        if (categoryRes.status === 'fulfilled') {
          setCategories(categoryRes.value?.data || []);
        }
        if (productRes.status === 'fulfilled') {
          setProducts(productRes.value?.data || []);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const slides = useMemo(() => {
    const apiSlides = banners
      .filter((b) => b.image || b.image_url)
      .map((b) => ({
        id: `banner-${b.id}`,
        src: assetUrl(b.image || b.image_url),
        alt: b.title || 'Promo Happy Shopping',
        href: b.link_url || '/products',
      }));
    if (apiSlides.length > 0) return apiSlides;
    return [
      {
        id: 'default-hero',
        src: heroImage,
        alt: 'Selamat Berbelanja di Happy Shopping',
        href: '/products',
      },
    ];
  }, [banners]);

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [slides.length]);

  const sortedProducts = useMemo(() => {
    const list = [...products];
    if (sortBy === 'price-low') {
      list.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === 'price-high') {
      list.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === 'newest') {
      list.sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() -
          new Date(a.created_at || 0).getTime(),
      );
    } else {
      list.sort(
        (a, b) => Number(b.sold_count || 0) - Number(a.sold_count || 0),
      );
    }
    return list;
  }, [products, sortBy]);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 space-y-5 px-4 py-4 sm:space-y-6 sm:py-6">
        {/* Banner Carousel */}
        <section className="relative overflow-hidden rounded-xl border border-gray-200/80 bg-white">
          <div className="relative w-full overflow-hidden">
            <Link to={slides[activeSlide]?.href || '/products'} className="block">
              <img
                src={slides[activeSlide]?.src}
                alt={slides[activeSlide]?.alt}
                className="block max-h-[360px] w-full object-cover"
              />
            </Link>

            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlide(
                      (prev) => (prev - 1 + slides.length) % slides.length,
                    )
                  }
                  aria-label="Banner sebelumnya"
                  className="absolute left-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/90 text-gray-800 shadow-sm transition hover:bg-white"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveSlide((prev) => (prev + 1) % slides.length)
                  }
                  aria-label="Banner berikutnya"
                  className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/90 text-gray-800 shadow-sm transition hover:bg-white"
                >
                  <ChevronRight size={18} />
                </button>

                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5 rounded-full bg-black/35 px-2.5 py-1 backdrop-blur-sm">
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeSlide
                          ? 'w-5 bg-white'
                          : 'w-1.5 bg-white/50 hover:bg-white/80'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Kategori */}
        {categories.length > 0 && (
          <section className="rounded-xl border border-gray-200/80 bg-white p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900 sm:text-base">
                Kategori Pilihan
              </h2>
              <Link
                to="/products"
                className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary-600 hover:text-primary-700"
              >
                Lihat Semua <ChevronRight size={15} />
              </Link>
            </div>

            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
              <Link
                to="/products"
                className="flex shrink-0 items-center gap-1.5 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 transition hover:bg-primary-100"
              >
                <Tag size={13} /> Semua Produk
              </Link>
              {categories.map((cat) => (
                <Link
                  key={cat.id}
                  to={`/products?category_id=${cat.id}`}
                  className="flex shrink-0 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700 transition hover:border-primary-400 hover:bg-primary-50/40 hover:text-primary-700"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Daftar Produk */}
        <section className="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 pb-3">
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              <h2 className="shrink-0 text-base font-bold text-gray-900 sm:text-lg">
                Rekomendasi Produk
              </h2>
              <div className="flex items-center gap-1.5">
                {SORT_TABS.map((tab) => (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setSortBy(tab.value)}
                    className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      sortBy === tab.value
                        ? 'bg-primary-600 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-gray-300 hover:text-gray-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <Link
              to="/products"
              className="hidden items-center gap-1 text-xs font-semibold text-primary-600 hover:underline sm:inline-flex"
            >
              Lihat Semua Katalog <ChevronRight size={15} />
            </Link>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, idx) => (
                <ProductCardSkeleton key={idx} />
              ))}
            </div>
          ) : sortedProducts.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4 lg:grid-cols-5">
                {sortedProducts.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>

              <div className="pt-2 text-center">
                <Link
                  to="/products"
                  className="btn-secondary !px-6"
                >
                  Lihat Semua Produk
                </Link>
              </div>
            </>
          ) : (
            <div className="rounded-xl border border-gray-200 bg-white px-5 py-14 text-center">
              <ShoppingBag className="mx-auto mb-3 text-gray-300" size={40} />
              <h3 className="text-sm font-bold text-gray-800">
                Belum ada produk yang tampil
              </h3>
              <p className="mt-1 text-xs text-gray-500">
                Kunjungi halaman katalog untuk melihat daftar produk terbaru.
              </p>
              <Link to="/products" className="btn-primary mt-4 inline-flex">
                Buka Katalog
              </Link>
            </div>
          )}
        </section>

        {/* Compact Marketplace Guarantees Strip */}
        <section className="rounded-xl border border-gray-200/80 bg-white p-4 sm:p-5">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <div className="flex items-start gap-3">
              <CreditCard size={20} className="mt-0.5 shrink-0 text-primary-600" />
              <div>
                <p className="text-xs font-bold text-gray-900 sm:text-sm">
                  Pembayaran Otomatis
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Virtual Account, QRIS, Saldo, &amp; COD
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Truck size={20} className="mt-0.5 shrink-0 text-primary-600" />
              <div>
                <p className="text-xs font-bold text-gray-900 sm:text-sm">
                  Ekspedisi Terintegrasi
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Cek ongkir &amp; lacak resi JNE, J&amp;T, SiCepat
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck size={20} className="mt-0.5 shrink-0 text-primary-600" />
              <div>
                <p className="text-xs font-bold text-gray-900 sm:text-sm">
                  Transaksi Terproteksi
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Dana diteruskan setelah pesanan diterima
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Headphones size={20} className="mt-0.5 shrink-0 text-primary-600" />
              <div>
                <p className="text-xs font-bold text-gray-900 sm:text-sm">
                  Chat Langsung Penjual
                </p>
                <p className="mt-0.5 text-[11px] text-gray-500">
                  Tanya stok &amp; varian sebelum checkout
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
