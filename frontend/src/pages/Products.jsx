import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, ShoppingBag, X } from 'lucide-react';
import { get } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import useDebounce from '../hooks/useDebounce';
import ProductCard, { EmptyState } from '../components/product/ProductCard';
import Pagination from '../components/ui/Pagination';
import LoadingSpinner from '../components/ui/LoadingSpinner';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

export default function Products() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [sort, setSort] = useState('newest');

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, sort]);

  useEffect(() => {
    let active = true;

    setLoading(true);

    get(API_ENDPOINTS.PRODUCTS.LIST, {
      page,
      limit: 12,
      search: debouncedSearch,
      sort
    })
      .then(res => {
        if (!active) return;
        setProducts(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
      })
      .catch(error => {
        console.error('Gagal memuat katalog produk:', error);
        if (active) {
          setProducts([]);
          setTotalPages(1);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, debouncedSearch, sort]);

  const clearSearch = () => {
    setSearch('');
    setPage(1);
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 md:py-9">

        {/* Judul katalog */}
        <section className="overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 to-primary-500 p-5 text-white shadow-sm md:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="mb-2 flex items-center gap-2 text-sm text-white/80">
                <ShoppingBag size={17} />
                Marketplace Multi Seller
              </div>
              <h1 className="text-2xl font-bold md:text-3xl">
                Temukan Produk Favorit Anda
              </h1>
              <p className="mt-2 max-w-xl text-sm text-white/85 md:text-base">
                Jelajahi berbagai pilihan produk dari toko-toko HappyShopping.
              </p>
            </div>
            <div className="hidden rounded-2xl bg-white/15 p-4 sm:block">
              <ShoppingBag size={45} />
            </div>
          </div>
        </section>

        {/* Pencarian dan pengurutan */}
        <section className="mt-5 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm md:p-5">
          <div className="mb-4">
            <h2 className="font-bold text-gray-900">Cari Produk</h2>
            <p className="mt-1 text-sm text-gray-500">
              Masukkan nama produk yang ingin Anda cari
            </p>
          </div>

          <div className="flex flex-col gap-3 md:flex-row">
            <div className="relative flex-1">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                size={19}
              />
              <input
                className="input-field w-full pl-10 pr-10"
                placeholder="Contoh: sepatu, pakaian, makanan..."
                value={search}
                onChange={event => setSearch(event.target.value)}
              />

              {search && (
                <button
                  type="button"
                  onClick={clearSearch}
                  aria-label="Hapus pencarian"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 md:w-64">
              <SlidersHorizontal className="shrink-0 text-primary-600" size={19} />
              <select
                className="input-field w-full"
                value={sort}
                onChange={event => setSort(event.target.value)}
                aria-label="Urutkan produk"
              >
                <option value="newest">Terbaru</option>
                <option value="popular">Terpopuler</option>
                <option value="price_asc">Harga Terendah</option>
                <option value="price_desc">Harga Tertinggi</option>
              </select>
            </div>
          </div>
        </section>

        {/* Hasil katalog */}
        <section className="mt-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-gray-900">
                Semua Produk
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                {search
                  ? `Hasil pencarian: ${search}`
                  : 'Pilihan produk dari para penjual'}
              </p>
            </div>

            <span className="rounded-full bg-white px-3 py-2 text-xs font-medium text-gray-600 shadow-sm">
              Halaman {page} dari {totalPages}
            </span>
          </div>

          {loading ? (
            <div className="rounded-2xl bg-white py-12">
              <LoadingSpinner />
            </div>
          ) : products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                {products.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                  />
                ))}
              </div>

              <div className="mt-8 rounded-xl bg-white p-3 shadow-sm">
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  onPageChange={setPage}
                />
              </div>
            </>
          ) : (
            <div className="rounded-2xl border border-gray-100 bg-white p-5 shadow-sm">
              <EmptyState
                title="Produk tidak ditemukan"
                desc="Coba kata kunci lain atau hapus pencarian Anda."
              />
              {search && (
                <div className="mt-4 text-center">
                  <button
                    onClick={clearSearch}
                    className="rounded-lg bg-primary-600 px-5 py-2 text-sm font-semibold text-white hover:bg-primary-700"
                  >
                    Tampilkan Semua Produk
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <Footer />
    </div>
  );
}
