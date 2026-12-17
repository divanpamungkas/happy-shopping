import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ShoppingBag,
  Store,
  Truck,
  ShieldCheck,
  Star,
  SlidersHorizontal,
  Sparkles
} from 'lucide-react';

import { get } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import ProductCard from '../components/product/ProductCard';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';
import heroImage from '../assets/banner-pilihan-happyshopping.png';

const categories = [
  { name: 'Fashion', icon: '👕', color: 'bg-orange-100' },
  { name: 'Makanan', icon: '🥑', color: 'bg-green-100' },
  { name: 'Kecantikan', icon: '💄', color: 'bg-pink-100' },
  { name: 'Elektronik', icon: '📱', color: 'bg-blue-100' },
  { name: 'Kesehatan', icon: '💊', color: 'bg-red-100' },
  { name: 'Rumah Tangga', icon: '🏠', color: 'bg-purple-100' },
  { name: 'Aksesoris', icon: '⌚', color: 'bg-yellow-100' },
  { name: 'Lainnya', icon: '🛍️', color: 'bg-gray-100' }
];

export default function Home() {
  const [banners, setBanners] = useState([]);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('popular');

  useEffect(() => {
    let active = true;

    Promise.allSettled([
      get(API_ENDPOINTS.BANNERS.LIST),
      get(API_ENDPOINTS.PRODUCTS.LIST, {
        limit: 24,
        sort: 'popular'
      })
    ]).then(([bannerResult, productResult]) => {
      if (!active) return;

      if (bannerResult.status === 'fulfilled') {
        setBanners(bannerResult.value?.data || []);
      }

      if (productResult.status === 'fulfilled') {
        setProducts(productResult.value?.data || []);
      }
    }).finally(() => {
      if (active) setLoading(false);
    });

    return () => {
      active = false;
    };
  }, []);

  const sortedProducts = useMemo(() => {
    const result = [...products];

    if (sortBy === 'price-low') {
      result.sort((a, b) => Number(a.price || 0) - Number(b.price || 0));
    } else if (sortBy === 'price-high') {
      result.sort((a, b) => Number(b.price || 0) - Number(a.price || 0));
    } else if (sortBy === 'name') {
      result.sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''), 'id')
      );
    } else {
      result.sort((a, b) =>
        Number(b.sold_count || 0) - Number(a.sold_count || 0)
      );
    }

    return result;
  }, [products, sortBy]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Navbar />

      <main className="flex-1">
        {/* Banner utama */}
        <section className="bg-white py-5 md:py-8">
          <div className="mx-auto max-w-7xl px-4">
            <Link
              to="/products"
              className="block overflow-hidden rounded-2xl shadow-sm transition hover:shadow-lg"
            >
              <img
                src={heroImage}
                alt="Selamat Berbelanja di HappyShopping"
                className="block h-auto w-full object-contain"
              />
            </Link>
          </div>
        </section>

        {/* Navigasi kategori */}
        <section className="mx-auto max-w-7xl px-4 pt-5">
          <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white p-3 shadow-sm md:p-6">
            <div className="mb-3 flex items-center justify-between md:mb-5">
              <div>
                <h2 className="text-base font-bold text-gray-900 md:text-xl">
                  Kategori Produk
                </h2>
                <p className="mt-1 text-xs text-gray-500 md:text-sm">
                  Pilih kategori belanja favorit Anda
                </p>
              </div>
              <Link
                to="/products"
                className="flex items-center gap-1 text-sm font-semibold text-primary-600 hover:underline"
              >
                Semua <ArrowRight size={16} />
              </Link>
            </div>

            <div className="flex gap-2 overflow-x-auto overscroll-x-contain scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:gap-4">
              {categories.map((category) => (
                <Link
                  key={category.name}
                  to="/products"
                  className="group flex min-w-[76px] flex-none flex-col items-center gap-1 rounded-xl p-1.5 text-center transition hover:bg-gray-50 md:min-w-0 md:gap-2 md:p-2"
                >
                  <div className={`flex h-11 w-11 items-center justify-center rounded-full text-2xl transition group-hover:scale-110 md:h-14 md:w-14 md:text-3xl ${category.color}`}>
                    {category.icon}
                  </div>
                  <span className="whitespace-nowrap text-[11px] font-semibold text-gray-700 md:text-sm">
                    {category.name}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* Katalog produk */}
        <section className="mx-auto max-w-7xl px-4 pb-12 pt-5">
          <div className="mb-5 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 md:gap-3 md:p-6">
              <div>
                <div className="flex items-center gap-2">
                  <Store className="text-primary-600" size={22} />
                  <h2 className="text-base font-bold text-gray-900 md:text-2xl">
                    Katalog Produk
                  </h2>
                </div>
                <p className="mt-1 text-xs text-gray-500 md:text-sm">
                  Pilihan produk dari toko-toko HappyShopping
                </p>
              </div>

              <Link
                to="/products"
                className="flex items-center gap-1.5 rounded-lg bg-primary-600 px-2.5 py-2 text-[11px] font-semibold text-white transition hover:bg-primary-700 md:gap-2 md:px-4 md:py-2.5 md:text-sm"
              >
                Lihat Semua Produk <ArrowRight size={16} />
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 bg-gray-50 px-4 py-3 md:px-6">
              <div className="flex items-center gap-2 text-sm text-gray-600">
                <Star size={16} className="text-orange-500" />
                <span>Produk pilihan untuk Anda</span>
              </div>

              <label className="flex items-center gap-2 text-sm text-gray-600">
                <SlidersHorizontal size={16} />
                <span>Urutkan:</span>
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                  className="rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-primary-500"
                >
                  <option value="popular">Terpopuler</option>
                  <option value="price-low">Harga Terendah</option>
                  <option value="price-high">Harga Tertinggi</option>
                  <option value="name">Nama Produk</option>
                </select>
              </label>
            </div>
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : sortedProducts.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {sortedProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-14 text-center">
              <ShoppingBag className="mx-auto mb-3 text-gray-300" size={45} />
              <h3 className="font-bold text-gray-800">
                Produk belum tersedia
              </h3>
              <p className="mt-2 text-sm text-gray-500">
                Silakan kunjungi katalog untuk melihat produk lainnya.
              </p>
              <Link
                to="/products"
                className="mt-5 inline-flex rounded-lg bg-primary-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-700"
              >
                Buka Katalog
              </Link>
            </div>
          )}
        </section>
        {/* Informasi layanan */}
        <section className="mx-auto max-w-7xl px-4 py-5">
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="flex min-w-0 flex-row items-center gap-1.5 rounded-xl border border-green-100 bg-green-50 p-2 text-left sm:gap-2 sm:p-4">
              <Truck className="h-5 w-5 shrink-0 text-green-600 sm:h-6 sm:w-6" />
              <div>
                <p className="text-[10px] font-bold leading-tight text-gray-800 sm:text-sm">Pilihan Pengiriman</p>
                <p className="text-[9px] leading-tight text-gray-500 sm:text-xs">Beragam layanan ekspedisi</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-row items-center gap-1.5 rounded-xl border border-orange-100 bg-orange-50 p-2 text-left sm:gap-2 sm:p-4">
              <ShoppingBag className="h-5 w-5 shrink-0 text-orange-600 sm:h-6 sm:w-6" />
              <div>
                <p className="text-[10px] font-bold leading-tight text-gray-800 sm:text-sm">Belanja Lebih Mudah</p>
                <p className="text-[9px] leading-tight text-gray-500 sm:text-xs">Produk dari banyak toko</p>
              </div>
            </div>

            <div className="flex min-w-0 flex-row items-center gap-1.5 rounded-xl border border-blue-100 bg-blue-50 p-2 text-left sm:gap-2 sm:p-4">
              <ShieldCheck className="h-5 w-5 shrink-0 text-blue-600 sm:h-6 sm:w-6" />
              <div>
                <p className="text-[10px] font-bold leading-tight text-gray-800 sm:text-sm">Belanja Nyaman</p>
                <p className="text-[9px] leading-tight text-gray-500 sm:text-xs">Dukungan marketplace</p>
              </div>
            </div>
          </div>
        </section>

        {/* Banner promosi dari API */}
        {banners.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 py-4">
            <div className="grid gap-4 md:grid-cols-2">
              {banners.slice(0, 2).map((banner) => (
                <Link
                  key={banner.id}
                  to={banner.link_url || '/products'}
                  className="group relative overflow-hidden rounded-2xl bg-gradient-to-r from-primary-600 to-primary-700 p-6 text-white shadow-sm transition hover:shadow-lg md:p-8"
                >
                  <Sparkles className="mb-3 opacity-80" size={25} />
                  <h3 className="text-xl font-bold">{banner.title}</h3>
                  {banner.subtitle && (
                    <p className="mt-2 text-sm text-white/90">
                      {banner.subtitle}
                    </p>
                  )}
                  <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold">
                    Lihat Penawaran <ArrowRight size={16} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

      </main>

      <Footer />
    </div>
  );
}
