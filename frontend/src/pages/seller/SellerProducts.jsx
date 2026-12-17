import { useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Search, Package, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { get, post, put, del } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { formatCurrency, assetUrl } from '../../utils/api';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Modal from '../../components/ui/Modal';
import Pagination from '../../components/ui/Pagination';
import ProductForm from '../../components/product/ProductForm';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function SellerProducts() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [storeReady, setStoreReady] = useState(true);
  const [modal, setModal] = useState(null);
  const [editData, setEditData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalItems, setTotalItems] = useState(0);
  const debouncedSearch = useDebounce(search, 300);

  const load = () => {
    setLoading(true);
    get(API_ENDPOINTS.SELLER.PRODUCTS, {
      page,
      limit: 10,
      search: debouncedSearch,
    })
      .then((res) => {
        setProducts(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
        setTotalItems(res.pagination?.total || 0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [page, debouncedSearch]);

  useEffect(() => {
    get(API_ENDPOINTS.AUTH.PROFILE).then((res) => {
      const d = res.data || {};
      setStoreReady(!!(d.store_address && d.store_origin_id));
    });
  }, []);

  const openCreate = () => {
    if (!storeReady) {
      toast.error('Lengkapi alamat toko di Pengaturan Toko terlebih dahulu');
      return;
    }
    setEditData(null);
    setModal('create');
  };

  const openEdit = async (id) => {
    const res = await get(API_ENDPOINTS.SELLER.PRODUCT(id));
    setEditData(res.data);
    setModal('edit');
  };

  const handleSave = async (form) => {
    setSaving(true);
    try {
      if (modal === 'edit') {
        await put(API_ENDPOINTS.SELLER.PRODUCT(editData.id), form);
        toast.success('Produk diperbarui');
      } else {
        await post(API_ENDPOINTS.SELLER.PRODUCTS, form);
        toast.success('Produk ditambahkan');
      }
      setModal(null);
      setEditData(null);
      load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus produk ini?')) return;
    try {
      await del(API_ENDPOINTS.SELLER.PRODUCT(id));
      toast.success('Produk dihapus');
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      role="store"
      title="Produk Toko"
      subtitle={`${totalItems} produk terdaftar di etalase Anda`}
      actions={
        <button
          type="button"
          onClick={openCreate}
          className="btn-primary !px-3.5 !py-1.5 text-xs"
        >
          <Plus size={14} /> Tambah Produk
        </button>
      }
    >
      {!storeReady && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 sm:text-sm">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" />
          <div>
            Lengkapi{' '}
            <Link to="/seller/settings" className="font-bold underline">
              Pengaturan Toko
            </Link>{' '}
            (alamat lengkap &amp; lokasi pickup) sebelum menambahkan produk baru.
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200/80 bg-white p-3.5 shadow-sm">
        <div className="relative w-full max-w-sm">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
            size={15}
          />
          <input
            className="input-field !py-2 pl-9 text-xs sm:text-sm"
            placeholder="Cari nama produk..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <span className="price-text text-xs text-gray-500">
          Menampilkan {products.length} dari {totalItems} produk
        </span>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : products.length === 0 ? (
        <div className="rounded-xl border border-gray-200/80 bg-white px-6 py-16 text-center shadow-sm">
          <Package size={36} className="mx-auto mb-3 text-gray-300" />
          <h3 className="text-sm font-bold text-gray-900">
            Belum ada produk ditemukan
          </h3>
          <p className="mt-1 text-xs text-gray-500">
            Tambahkan produk pertama Anda untuk mulai berjualan.
          </p>
          <button
            type="button"
            onClick={openCreate}
            className="btn-primary mt-4 inline-flex"
          >
            <Plus size={15} /> Tambah Produk
          </button>
        </div>
      ) : (
        <>
          {/* Desktop Table */}
          <div className="hidden overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-sm md:block">
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50/80 text-left text-xs font-bold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-5 py-3.5">Produk</th>
                  <th className="px-4 py-3.5">Harga</th>
                  <th className="px-4 py-3.5">Terjual</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {products.map((p) => (
                  <tr key={p.id} className="transition hover:bg-gray-50/70">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
                          {p.images?.[0] ? (
                            <img
                              src={assetUrl(p.images[0])}
                              alt={p.name}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-gray-300">
                              <Package size={18} />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-gray-900">
                            {p.name}
                          </p>
                          {p.category_name && (
                            <p className="text-xs text-gray-400">
                              {p.category_name}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="price-text px-4 py-3.5 font-semibold text-gray-900">
                      {formatCurrency(p.price)}
                    </td>
                    <td className="price-text px-4 py-3.5 text-gray-600">
                      {p.sold_count || 0}
                    </td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-semibold capitalize ${
                          p.status === 'active'
                            ? 'border border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border border-gray-200 bg-gray-100 text-gray-600'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            p.status === 'active'
                              ? 'bg-emerald-500'
                              : 'bg-gray-400'
                          }`}
                        />
                        {p.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(p.id)}
                          className="rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                        >
                          <Pencil size={13} className="inline mr-1" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                          title="Hapus"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {products.map((p) => (
              <div
                key={p.id}
                className="flex gap-3 rounded-xl border border-gray-200/80 bg-white p-3.5 shadow-sm"
              >
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
                  {p.images?.[0] ? (
                    <img
                      src={assetUrl(p.images[0])}
                      alt={p.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full items-center justify-center text-gray-300">
                      <Package size={20} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-semibold text-gray-900">
                    {p.name}
                  </p>
                  <p className="price-text mt-1 text-sm font-bold text-primary-700">
                    {formatCurrency(p.price)}
                  </p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11px] text-gray-500">
                      Terjual {p.sold_count || 0} •{' '}
                      <span className="capitalize">{p.status}</span>
                    </span>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(p.id)}
                        className="rounded-md border border-gray-200 px-2.5 py-1 text-xs font-semibold text-gray-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id)}
                        className="rounded-md border border-red-200 p-1 text-red-600"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="mt-5">
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </div>
          )}
        </>
      )}

      <Modal
        open={!!modal}
        onClose={() => {
          setModal(null);
          setEditData(null);
        }}
        title={modal === 'edit' ? 'Edit Produk' : 'Tambah Produk Baru'}
        size="xl"
      >
        <ProductForm initial={editData} onSubmit={handleSave} saving={saving} />
      </Modal>
    </DashboardLayout>
  );
}
