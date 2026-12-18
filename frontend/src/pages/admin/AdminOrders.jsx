import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Truck, RotateCcw, Loader2 } from 'lucide-react';
import { get, patch, post } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { formatCurrency, formatDate } from '../../utils/api';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Pagination from '../../components/ui/Pagination';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import Modal from '../../components/ui/Modal';

const STATUS_TABS = [
  { value: '', label: 'Semua' },
  { value: 'pending', label: 'Menunggu' },
  { value: 'processing', label: 'Diproses' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'delivered', label: 'Terkirim' },
  { value: 'completed', label: 'Selesai' },
  { value: 'returned', label: 'Return / RTS' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

const statusLabels = {
  pending: 'Menunggu',
  processing: 'Diproses',
  shipped: 'Dikirim',
  delivered: 'Terkirim',
  completed: 'Selesai',
  returned: 'Return / RTS',
  cancelled: 'Dibatalkan',
};

const paymentBadge = {
  paid: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  unpaid: 'border-amber-200 bg-amber-50 text-amber-700',
  failed: 'border-red-200 bg-red-50 text-red-700',
  expired: 'border-gray-200 bg-gray-100 text-gray-600',
};

export default function AdminOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const [returnModal, setReturnModal] = useState({
    open: false,
    order: null,
    return_shipping_cost: '',
    reason: '',
    refund_buyer: true,
    submitting: false,
  });

  const loadOrders = () => {
    setLoading(true);
    get(API_ENDPOINTS.ADMIN.ORDERS, {
      page,
      limit: 12,
      search: debouncedSearch,
      status: statusFilter || undefined,
    })
      .then((res) => {
        setOrders(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
        setTotal(res.pagination?.total || 0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOrders();
  }, [page, debouncedSearch, statusFilter]);

  const updateStatus = async (id, status) => {
    try {
      await patch(API_ENDPOINTS.ORDERS.STATUS(id), { status });
      toast.success('Status pesanan diperbarui');
      loadOrders();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openReturnModal = (order) => {
    setReturnModal({
      open: true,
      order,
      return_shipping_cost: String(Math.round(parseFloat(order.shipping_cost || 0))),
      reason: order.return_reason || 'Paket return / RTS ekspedisi',
      refund_buyer: true,
      submitting: false,
    });
  };

  const handleConfirmReturn = async (e) => {
    e.preventDefault();
    if (!returnModal.order) return;
    setReturnModal((m) => ({ ...m, submitting: true }));
    try {
      const res = await post(API_ENDPOINTS.ORDERS.RETURN(returnModal.order.id), {
        return_shipping_cost: parseFloat(returnModal.return_shipping_cost || 0),
        reason: returnModal.reason,
        refund_buyer: returnModal.refund_buyer,
      });
      toast.success(res.message || 'Return berhasil diproses & dibebankan ke seller.');
      setReturnModal({
        open: false,
        order: null,
        return_shipping_cost: '',
        reason: '',
        refund_buyer: true,
        submitting: false,
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Gagal memproses return');
      setReturnModal((m) => ({ ...m, submitting: false }));
    }
  };

  return (
    <DashboardLayout
      title="Semua Pesanan"
      subtitle={`${total} transaksi tercatat di seluruh marketplace`}
    >
      {/* Filters */}
      <div className="mb-4 space-y-3 rounded-xl border border-gray-200/80 bg-white p-3.5 shadow-sm">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-gray-100 pb-3">
          {STATUS_TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              onClick={() => {
                setStatusFilter(t.value);
                setPage(1);
              }}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === t.value
                  ? 'bg-primary-600 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative max-w-sm">
          <Search
            size={15}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
          />
          <input
            className="input-field !py-2 pl-9 text-xs sm:text-sm"
            placeholder="Cari nomor order, pembeli, atau toko..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : orders.length === 0 ? (
        <div className="rounded-xl border border-gray-200/80 bg-white p-12 text-center text-sm text-gray-400 shadow-sm">
          Tidak ada pesanan yang sesuai filter.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-gray-200/80 bg-white shadow-sm">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-gray-200 bg-gray-50/80 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-5 py-3.5">No. Order</th>
                  <th className="px-4 py-3.5">Pembeli → Toko</th>
                  <th className="px-4 py-3.5">Pembayaran</th>
                  <th className="px-4 py-3.5">Pengiriman / Resi</th>
                  <th className="px-4 py-3.5">Total &amp; Fee</th>
                  <th className="px-5 py-3.5 text-right">Status &amp; Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((o) => {
                  const locked = ['cancelled', 'completed', 'returned'].includes(o.status);
                  const canReturn = ['processing', 'shipped', 'delivered', 'completed'].includes(o.status);
                  return (
                    <tr key={o.id} className="hover:bg-gray-50/60">
                      <td className="px-5 py-3.5">
                        <p className="font-bold text-gray-900">{o.order_number}</p>
                        <p className="text-[11px] text-gray-400">
                          {formatDate(o.order_date)}
                        </p>
                        {Boolean(o.return_requested) && o.status !== 'returned' && (
                          <span className="mt-1 inline-block rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            Pengajuan Retur: {o.return_reason || 'Cek'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-gray-900">{o.buyer_name}</p>
                        <p className="text-[11px] text-gray-500">
                          Toko: {o.seller_name}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold uppercase text-gray-700">
                          {o.payment_type}
                        </p>
                        {o.payment_status && (
                          <span
                            className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              paymentBadge[o.payment_status] ||
                              paymentBadge.unpaid
                            }`}
                          >
                            {o.payment_status}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-gray-700">
                          {o.shipping_courier
                            ? `${String(o.shipping_courier).toUpperCase()} ${o.shipping_service || ''}`
                            : '-'}
                        </p>
                        {o.tracking_number && (
                          <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] text-primary-700">
                            <Truck size={11} /> {o.tracking_number}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="price-text font-bold text-gray-900">
                          {formatCurrency(o.total_amount)}
                        </p>
                        {Number(o.platform_fee_amount) > 0 && (
                          <p className="price-text text-[11px] text-emerald-700">
                            Fee {o.platform_fee_percent || 5}%: {formatCurrency(o.platform_fee_amount)}
                          </p>
                        )}
                        {o.status === 'returned' && Number(o.return_shipping_cost) > 0 && (
                          <p className="price-text text-[11px] font-semibold text-rose-600">
                            Return seller: -{formatCurrency(o.return_shipping_cost)}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {locked ? (
                            <span
                              className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                                o.status === 'returned'
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : o.status === 'completed'
                                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                    : 'border-red-200 bg-red-50 text-red-700'
                              }`}
                            >
                              {statusLabels[o.status] || o.status}
                            </span>
                          ) : (
                            <select
                              className="rounded-lg border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 outline-none focus:border-primary-600"
                              value={o.status}
                              onChange={(e) => updateStatus(o.id, e.target.value)}
                            >
                              {[
                                'pending',
                                'processing',
                                'shipped',
                                'delivered',
                                'completed',
                                'cancelled',
                              ].map((s) => (
                                <option key={s} value={s}>
                                  {statusLabels[s] || s}
                                </option>
                              ))}
                            </select>
                          )}

                          {canReturn && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(o)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 transition hover:bg-rose-100"
                              title="Tandai barang return / RTS & bebankan biaya ke seller"
                            >
                              <RotateCcw size={12} /> Return
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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

      {/* Modal Proses Return / RTS */}
      <Modal
        open={returnModal.open}
        onClose={() => setReturnModal((m) => ({ ...m, open: false }))}
        title={`Proses Return / RTS — ${returnModal.order?.order_number || ''}`}
        size="sm"
      >
        <form onSubmit={handleConfirmReturn} className="space-y-4">
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            Biaya return akan <strong>otomatis dipotong dari saldo Seller</strong> ({returnModal.order?.seller_name}). Jika saldo seller belum cukup, saldo akan tercatat minus dan otomatis terpotong dari penjualan berikutnya.
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Biaya Return / Ongkir RTS yang Dibebankan ke Seller (Rp) *
            </label>
            <input
              type="number"
              min="0"
              required
              className="input-field price-text"
              value={returnModal.return_shipping_cost}
              onChange={(e) =>
                setReturnModal((m) => ({
                  ...m,
                  return_shipping_cost: e.target.value,
                }))
              }
            />
            <p className="mt-1 text-[11px] text-gray-500">
              Ongkir awal pesanan: {formatCurrency(returnModal.order?.shipping_cost || 0)}
            </p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Alasan Return / Catatan
            </label>
            <input
              className="input-field"
              placeholder="Contoh: Pembeli menolak paket COD (RTS)"
              required
              value={returnModal.reason}
              onChange={(e) =>
                setReturnModal((m) => ({ ...m, reason: e.target.value }))
              }
            />
          </div>

          {returnModal.order?.payment_type !== 'cod' &&
            returnModal.order?.payment_status === 'paid' && (
              <label className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={returnModal.refund_buyer}
                  onChange={(e) =>
                    setReturnModal((m) => ({
                      ...m,
                      refund_buyer: e.target.checked,
                    }))
                  }
                  className="mt-0.5 accent-primary-600"
                />
                <span>
                  Kembalikan harga produk ({formatCurrency(returnModal.order?.product_total || 0)}) ke Saldo Pembeli
                </span>
              </label>
            )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReturnModal((m) => ({ ...m, open: false }))}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={returnModal.submitting}
              className="btn-primary !bg-rose-600 hover:!bg-rose-700"
            >
              {returnModal.submitting ? (
                <>
                  <Loader2 className="animate-spin" size={14} /> Memproses...
                </>
              ) : (
                'Konfirmasi Return & Potong Seller'
              )}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
