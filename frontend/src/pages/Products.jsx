import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  SlidersHorizontal,
  X,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';
import { get } from '../utils/request';
import { API_ENDPOINTS } from '../utils/endpoints';
import ProductCard, {
  EmptyState,
  ProductCardSkeleton,
} from '../components/product/ProductCard';
import Pagination from '../components/ui/Pagination';
import Navbar from '../components/layout/Navbar';
import Footer from '../components/layout/Footer';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'popular', label: 'Terlaris' },
  { value: 'price_asc', label: 'Harga Terendah' },
  { value: 'price_desc', label: 'Harga Tertinggi' },
];

export default function Products() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const search = searchParams.get('search') || '';
  const categoryId = searchParams.get('category_id') || '';
  const sellerId = searchParams.get('seller_id') || '';
  const sort = searchParams.get('sort') || 'newest';
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  const updateParam = (updates) => {
    const next = new URLSearchParams(searchParams);
    Object.entries(updates).forEach(([k, v]) => {
      if (v === '' || v === null || v === undefined) {
        next.delete(k);
      } else {
        next.set(k, String(v));
      }
    });
    if (!('page' in updates)) {
      next.delete('page');
    }
    setSearchParams(next);
  };

  useEffect(() => {
    get(API_ENDPOINTS.CATEGORIES.LIST)
      .then((res) => setCategories(res.data || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);

    const params = { page, limit: 16, sort };
    if (search) params.search = search;
    if (categoryId) params.category_id = categoryId;
    if (sellerId) params.seller_id = sellerId;

    get(API_ENDPOINTS.PRODUCTS.LIST, params)
      .then((res) => {
        if (!active) return;
        setProducts(res.data || []);
        setTotal(res.pagination?.total || 0);
        setTotalPages(res.pagination?.totalPages || 1);
      })
      .catch((error) => {
        console.error('Gagal memuat katalog produk:', error);
        if (active) {
          setProducts([]);
          setTotal(0);
          setTotalPages(1);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page, search, categoryId, sellerId, sort]);

  const activeCategory = categories.find(
    (c) => String(c.id) === String(categoryId),
  );
  const hasFilters = Boolean(search || categoryId || sellerId);

  const FilterPanel = ({ onClose }) => (
    <div className="space-y-5">
      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
        <span className="text-sm font-bold text-gray-900">Filter</span>
        {hasFilters && (
          <button
            type="button"
            onClick={() => {
              setSearchParams({});
              onClose?.();
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline"
          >
            <RotateCcw size={12} /> Reset
          </button>
        )}
      </div>

      <div>
        <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-gray-500">
          Kategori
        </h3>
        <ul className="space-y-1">
          <li>
            <button
              type="button"
              onClick={() => {
                updateParam({ category_id: '' });
                onClose?.();
              }}
              className={`w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                !categoryId
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              Semua Kategori
            </button>
          </li>
          {categories.map((cat) => {
            const active = String(cat.id) === String(categoryId);
            return (
              <li key={cat.id}>
                <button
                  type="button"
                  onClick={() => {
                    updateParam({ category_id: cat.id });
                    onClose?.();
                  }}
                  className={`w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                    active
                      ? 'bg-primary-50 font-semibold text-primary-700'
                      : 'text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  {cat.name}
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-gray-100 pt-4">
        <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-gray-500">
          Urutkan
        </h3>
        <div className="space-y-1">
          {SORT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => {
                updateParam({ sort: opt.value });
                onClose?.();
              }}
              className={`w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                sort === opt.value
                  ? 'bg-primary-50 font-semibold text-primary-700'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 sm:py-6">
        {/* Breadcrumb */}
        <nav className="mb-4 flex items-center gap-1.5 text-xs text-gray-500">
          <Link to="/" className="hover:text-primary-600">
            Beranda
          </Link>
          <ChevronRight size={13} />
          <span className="font-medium text-gray-800">
            {activeCategory ? activeCategory.name : 'Katalog Produk'}
          </span>
        </nav>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:col-span-3 lg:block xl:col-span-2">
            <div className="sticky top-28 rounded-xl border border-gray-200/80 bg-white p-4">
              <FilterPanel />
            </div>
          </aside>

          {/* Main Product Area */}
          <div className="lg:col-span-9 xl:col-span-10">
            {/* Toolbar */}
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200/80 bg-white px-4 py-3">
              <div className="text-sm text-gray-600">
                Menampilkan{' '}
                <span className="price-text font-bold text-gray-900">
                  {total}
                </span>{' '}
                produk
                {search && (
                  <span>
                    {' '}
                    untuk <strong className="text-gray-900">"{search}"</strong>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(true)}
                  className="btn-secondary !px-3 !py-1.5 text-xs lg:hidden"
                >
                  <SlidersHorizontal size={14} /> Filter
                </button>

                <div className="flex items-center gap-2">
                  <span className="hidden text-xs text-gray-500 sm:inline">
                    Urutkan:
                  </span>
                  <select
                    value={sort}
                    onChange={(e) => updateParam({ sort: e.target.value })}
                    aria-label="Urutkan produk"
                    className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 outline-none focus:border-primary-600"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Active Filter Chips */}
            {hasFilters && (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {search && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
                    Kata kunci: {search}
                    <button
                      type="button"
                      onClick={() => updateParam({ search: '' })}
                    >
                      <X size={13} />
                    </button>
                  </span>
                )}
                {activeCategory && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
                    Kategori: {activeCategory.name}
                    <button
                      type="button"
                      onClick={() => updateParam({ category_id: '' })}
                    >
                      <X size={13} />
                    </button>
                  </span>
                )}
                {sellerId && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 px-3 py-1 text-xs font-medium text-primary-700">
                    Filter Toko
                    <button
                      type="button"
                      onClick={() => updateParam({ seller_id: '' })}
                    >
                      <X size={13} />
                    </button>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setSearchParams({})}
                  className="text-xs font-semibold text-gray-500 hover:text-primary-600"
                >
                  Hapus Semua
                </button>
              </div>
            )}

            {/* Grid */}
            {loading ? (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4">
                {Array.from({ length: 8 }).map((_, i) => (
                  <ProductCardSkeleton key={i} />
                ))}
              </div>
            ) : products.length > 0 ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 md:grid-cols-4">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <div className="mt-6 rounded-xl border border-gray-200/80 bg-white p-3">
                    <Pagination
                      page={page}
                      totalPages={totalPages}
                      onPageChange={(nextPage) =>
                        updateParam({ page: nextPage })
                      }
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-gray-200/80 bg-white p-6">
                <EmptyState
                  title="Produk tidak ditemukan"
                  desc="Coba ganti kata kunci pencarian atau hapus filter yang aktif."
                />
                {hasFilters && (
                  <div className="mt-2 text-center">
                    <button
                      type="button"
                      onClick={() => setSearchParams({})}
                      className="btn-primary"
                    >
                      Tampilkan Semua Produk
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setMobileFilterOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85vw] flex-col bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-base font-bold text-gray-900">
                Filter Katalog
              </span>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="rounded-lg p-1 text-gray-500 hover:bg-gray-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto">
              <FilterPanel onClose={() => setMobileFilterOpen(false)} />
            </div>
          </div>
        </div>
      )}

      <Footer />
    </div>
  );
}
