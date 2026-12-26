import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Truck, RotateCcw, Loader2, XCircle, CheckCircle2, ShieldAlert, Video } from 'lucide-react';
import { get, patch, post } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { assetUrl, formatCurrency, formatDate } from '../../utils/api';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Pagination from '../../components/ui/Pagination';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import Modal from '../../components/ui/Modal';

const STATUS_TABS = [
  { value: '', label: 'Semua' },
  { value: 'cod_pending_settlement', label: 'COD Belum Cair' },
  { value: 'cancel_requested', label: 'Pengajuan Batal' },
  { value: 'return_requested', label: 'Pengajuan Retur' },
  { value: 'appeal_pending', label: 'Banding Penjual' },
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

  const [cancelReviewModal, setCancelReviewModal] = useState({
    open: false,
    order: null,
    admin_note: '',
    refund_to_balance: true,
    submitting: false,
  });

  const [appealReviewModal, setAppealReviewModal] = useState({
    open: false,
    order: null,
    admin_note: '',
    submitting: false,
  });

  const handleResolveAppeal = async (decision) => {
    if (!appealReviewModal.order) return;
    setAppealReviewModal((m) => ({ ...m, submitting: true }));
    try {
      const res = await post(
        API_ENDPOINTS.ADMIN.RESOLVE_APPEAL(appealReviewModal.order.id),
        {
          decision,
          admin_note: appealReviewModal.admin_note,
        },
      );
      toast.success(res.message || 'Keputusan banding berhasil disimpan.');
      setAppealReviewModal({
        open: false,
        order: null,
        admin_note: '',
        submitting: false,
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Gagal memproses keputusan banding.');
      setAppealReviewModal((m) => ({ ...m, submitting: false }));
    }
  };

  const openCancelReviewModal = (order) => {
    setCancelReviewModal({
      open: true,
      order,
      admin_note: '',
      refund_to_balance: true,
      submitting: false,
    });
  };

  const handleApproveCancel = async () => {
    if (!cancelReviewModal.order) return;
    setCancelReviewModal((m) => ({ ...m, submitting: true }));
    try {
      const res = await post(
        API_ENDPOINTS.ADMIN.APPROVE_CANCEL(cancelReviewModal.order.id),
        {
          admin_note: cancelReviewModal.admin_note || 'Disetujui oleh admin',
          refund_to_balance: cancelReviewModal.refund_to_balance,
        },
      );
      toast.success(res.message || 'Pembatalan disetujui & stok kembali otomatis.');
      setCancelReviewModal({
        open: false,
        order: null,
        admin_note: '',
        refund_to_balance: true,
        submitting: false,
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Gagal menyetujui pembatalan.');
      setCancelReviewModal((m) => ({ ...m, submitting: false }));
    }
  };

  const handleRejectCancel = async () => {
    if (!cancelReviewModal.order) return;
    setCancelReviewModal((m) => ({ ...m, submitting: true }));
    try {
      const res = await post(
        API_ENDPOINTS.ADMIN.REJECT_CANCEL(cancelReviewModal.order.id),
        {
          admin_note:
            cancelReviewModal.admin_note ||
            'Pengajuan pembatalan ditolak oleh admin',
        },
      );
      toast.success(res.message || 'Pengajuan pembatalan ditolak.');
      setCancelReviewModal({
        open: false,
        order: null,
        admin_note: '',
        refund_to_balance: true,
        submitting: false,
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Gagal menolak pembatalan.');
      setCancelReviewModal((m) => ({ ...m, submitting: false }));
    }
  };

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

  const [settlingCodId, setSettlingCodId] = useState(null);

  const handleConfirmCodSettled = async (order) => {
    const ok = window.confirm(
      `Konfirmasi dana COD untuk ${order.order_number} (${formatCurrency(order.total_amount)}) sudah masuk di Dashboard Komerce?\n\nStatus pembayaran akan menjadi LUNAS dan saldo bersih penjual (setelah potongan fee 5%) akan otomatis dicairkan.`,
    );
    if (!ok) return;
    setSettlingCodId(order.id);
    try {
      const res = await post(API_ENDPOINTS.ADMIN.CONFIRM_COD_SETTLED(order.id));
      toast.success(
        res.message || 'Dana COD dikonfirmasi lunas & dicairkan ke penjual!',
      );
      loadOrders();
    } catch (err) {
      toast.error(err.message || 'Gagal mengonfirmasi pelunasan COD.');
    } finally {
      setSettlingCodId(null);
    }
  };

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
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            <span className="inline-block rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                              Pengajuan Retur: {o.return_reason || 'Cek'}
                            </span>
                            {o.return_unboxing_video && (
                              <a
                                href={assetUrl(o.return_unboxing_video)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-50"
                              >
                                <Video size={10} /> Video Unboxing
                              </a>
                            )}
                          </div>
                        )}
                        {o.appeal_status && o.appeal_status !== 'none' && (
                          <span
                            className={`mt-1 inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                              o.appeal_status === 'pending'
                                ? 'border-indigo-300 bg-indigo-50 text-indigo-800'
                                : o.appeal_status === 'approved'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : 'border-gray-300 bg-gray-100 text-gray-600'
                            }`}
                          >
                            {o.appeal_status === 'pending'
                              ? 'Banding Penjual (Menunggu Keputusan)'
                              : o.appeal_status === 'approved'
                                ? 'Banding Di-ACC'
                                : 'Banding Ditolak'}
                          </span>
                        )}
                        {['held_return', 'held_dispute'].includes(o.escrow_status) && (
                          <span className="mt-1 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            {o.escrow_status === 'held_dispute'
                              ? 'Saldo Tertahan: Sengketa'
                              : 'Saldo Tertahan: Retur'}
                          </span>
                        )}
                        {Boolean(o.cancel_requested) &&
                          o.cancel_request_status === 'pending' &&
                          o.status !== 'cancelled' && (
                            <span className="mt-1 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              Pengajuan Batal: {o.cancel_reason || 'Menunggu approve'}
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

                          {o.payment_type === 'cod' &&
                            o.payment_status !== 'paid' &&
                            ['shipped', 'delivered', 'completed'].includes(o.status) && (
                              <button
                                type="button"
                                disabled={settlingCodId === o.id}
                                onClick={() => handleConfirmCodSettled(o)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                                title="Tandai lunas & cairkan saldo penjual setelah dana COD masuk Dashboard Komerce"
                              >
                                {settlingCodId === o.id ? (
                                  <Loader2 className="animate-spin" size={12} />
                                ) : (
                                  <CheckCircle2 size={12} />
                                )}
                                COD Masuk Komerce
                              </button>
                            )}

                          {['held_return', 'held_dispute'].includes(o.escrow_status) && (
                          <span className="mt-1 inline-block rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                            {o.escrow_status === 'held_dispute'
                              ? 'Saldo Tertahan: Sengketa'
                              : 'Saldo Tertahan: Retur'}
                          </span>
                        )}
                        {Boolean(o.cancel_requested) &&
                            o.cancel_request_status === 'pending' &&
                            !locked && (
                              <button
                                type="button"
                                onClick={() => openCancelReviewModal(o)}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                                title="Tinjau pengajuan pembatalan pembeli"
                              >
                                <XCircle size={12} /> Tinjau Batal
                              </button>
                            )}

                          {o.appeal_status && o.appeal_status !== 'none' && (
                            <button
                              type="button"
                              onClick={() =>
                                setAppealReviewModal({
                                  open: true,
                                  order: o,
                                  admin_note: o.appeal_admin_note || '',
                                  submitting: false,
                                })
                              }
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                o.appeal_status === 'pending'
                                  ? 'border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100'
                                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                              }`}
                              title="Tinjau bukti banding penjual (ACC / Tolak)"
                            >
                              <ShieldAlert size={12} />{' '}
                              {o.appeal_status === 'pending'
                                ? 'Tinjau Banding'
                                : 'Bukti Banding'}
                            </button>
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

      {/* Modal Tinjau Banding Penjual (ACC / Tolak) */}
      <Modal
        open={appealReviewModal.open}
        onClose={() => setAppealReviewModal((m) => ({ ...m, open: false }))}
        title={`Tinjau Banding Penjual — ${appealReviewModal.order?.order_number || ''}`}
        size="lg"
      >
        {appealReviewModal.order && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Bukti Pembeli */}
              <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wider text-rose-700">
                  Bukti Retur Pembeli ({appealReviewModal.order.buyer_name})
                </p>
                <p className="text-xs text-gray-800">
                  <strong>Alasan:</strong>{' '}
                  {appealReviewModal.order.return_reason || '-'}
                </p>
                {appealReviewModal.order.return_unboxing_video ? (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-gray-600">
                      Video Unboxing Pembeli:
                    </p>
                    <video
                      src={assetUrl(appealReviewModal.order.return_unboxing_video)}
                      controls
                      className="max-h-48 w-full rounded-lg border border-rose-200 bg-black"
                    />
                  </div>
                ) : (
                  <p className="text-xs italic text-gray-500">
                    Tidak ada video unboxing yang diupload pembeli.
                  </p>
                )}
              </div>

              {/* Bukti Penjual */}
              <div className="space-y-2.5 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5">
                <p className="text-xs font-bold uppercase tracking-wider text-indigo-800">
                  Bukti Banding Penjual ({appealReviewModal.order.seller_name})
                </p>
                <p className="text-xs text-gray-800">
                  <strong>Kronologi:</strong>{' '}
                  {appealReviewModal.order.appeal_reason || '-'}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-gray-600">
                      Foto Resi Diterima:
                    </p>
                    {appealReviewModal.order.appeal_resi_photo ? (
                      <a
                        href={assetUrl(appealReviewModal.order.appeal_resi_photo)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          src={assetUrl(appealReviewModal.order.appeal_resi_photo)}
                          alt="Foto Resi"
                          className="h-24 w-full rounded-lg border border-gray-200 object-cover hover:opacity-90"
                        />
                      </a>
                    ) : (
                      <span className="text-[11px] text-gray-400">-</span>
                    )}
                  </div>
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-gray-600">
                      Foto Barang Retur:
                    </p>
                    {appealReviewModal.order.appeal_item_photo ? (
                      <a
                        href={assetUrl(appealReviewModal.order.appeal_item_photo)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          src={assetUrl(appealReviewModal.order.appeal_item_photo)}
                          alt="Foto Barang Retur"
                          className="h-24 w-full rounded-lg border border-gray-200 object-cover hover:opacity-90"
                        />
                      </a>
                    ) : (
                      <span className="text-[11px] text-gray-400">-</span>
                    )}
                  </div>
                </div>
                {appealReviewModal.order.appeal_packing_video && (
                  <div>
                    <p className="mb-1 text-[11px] font-semibold text-gray-600">
                      Video Packing Penjual:
                    </p>
                    <video
                      src={assetUrl(appealReviewModal.order.appeal_packing_video)}
                      controls
                      className="max-h-48 w-full rounded-lg border border-indigo-200 bg-black"
                    />
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Catatan Keputusan Admin
              </label>
              <input
                className="input-field"
                placeholder="Contoh: Bukti packing & resi penjual valid, banding di-ACC"
                disabled={appealReviewModal.order.appeal_status !== 'pending'}
                value={appealReviewModal.admin_note}
                onChange={(e) =>
                  setAppealReviewModal((m) => ({
                    ...m,
                    admin_note: e.target.value,
                  }))
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
              <span className="text-xs text-gray-500">
                Status saat ini:{' '}
                <strong className="uppercase text-gray-800">
                  {appealReviewModal.order.appeal_status}
                </strong>
              </span>
              {appealReviewModal.order.appeal_status === 'pending' ? (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={appealReviewModal.submitting}
                    onClick={() => handleResolveAppeal('rejected')}
                    className="btn-secondary !border-red-300 !text-red-700 hover:!bg-red-50 text-xs"
                  >
                    <XCircle size={14} /> Tolak Banding &amp; Cairkan Retur
                  </button>
                  <button
                    type="button"
                    disabled={appealReviewModal.submitting}
                    onClick={() => handleResolveAppeal('approved')}
                    className="btn-primary !bg-emerald-600 hover:!bg-emerald-700 text-xs"
                  >
                    {appealReviewModal.submitting ? (
                      <>
                        <Loader2 className="animate-spin" size={14} /> Memproses...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={14} /> ACC Banding (Menangkan Penjual)
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    setAppealReviewModal((m) => ({ ...m, open: false }))
                  }
                  className="btn-secondary text-xs"
                >
                  Tutup
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Modal Tinjau Pengajuan Batal */}
      <Modal
        open={cancelReviewModal.open}
        onClose={() => setCancelReviewModal((m) => ({ ...m, open: false }))}
        title={`Tinjau Pengajuan Batal — ${cancelReviewModal.order?.order_number || ''}`}
        size="sm"
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-semibold">
              Pembeli: {cancelReviewModal.order?.buyer_name} → Toko:{' '}
              {cancelReviewModal.order?.seller_name}
            </p>
            <p className="mt-1">
              Alasan pembeli:{' '}
              <strong>{cancelReviewModal.order?.cancel_reason || '-'}</strong>
            </p>
            <p className="mt-1">
              Total:{' '}
              <strong>
                {formatCurrency(cancelReviewModal.order?.total_amount || 0)}
              </strong>{' '}
              ({String(cancelReviewModal.order?.payment_type || '').toUpperCase()}{' '}
              • {cancelReviewModal.order?.payment_status})
            </p>
          </div>

          {cancelReviewModal.order?.payment_status === 'paid' &&
            cancelReviewModal.order?.payment_type !== 'cod' && (
              <label className="flex items-start gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 text-xs text-gray-700">
                <input
                  type="checkbox"
                  checked={cancelReviewModal.refund_to_balance}
                  onChange={(e) =>
                    setCancelReviewModal((m) => ({
                      ...m,
                      refund_to_balance: e.target.checked,
                    }))
                  }
                  className="mt-0.5 accent-primary-600"
                />
                <span>
                  Kembalikan dana ({formatCurrency(cancelReviewModal.order?.total_amount || 0)})
                  otomatis ke <strong>Saldo Pembeli</strong> (hapus centang jika refund ditransfer manual)
                </span>
              </label>
            )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Catatan Admin (Opsional)
            </label>
            <input
              className="input-field"
              placeholder="Contoh: Disetujui, stok kembali & dana masuk saldo"
              value={cancelReviewModal.admin_note}
              onChange={(e) =>
                setCancelReviewModal((m) => ({
                  ...m,
                  admin_note: e.target.value,
                }))
              }
            />
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={cancelReviewModal.submitting}
              onClick={handleRejectCancel}
              className="btn-secondary !border-gray-300 text-xs"
            >
              Tolak Batal
            </button>
            <button
              type="button"
              disabled={cancelReviewModal.submitting}
              onClick={handleApproveCancel}
              className="btn-primary !bg-emerald-600 text-xs hover:!bg-emerald-700"
            >
              {cancelReviewModal.submitting ? (
                <>
                  <Loader2 className="animate-spin" size={14} /> Memproses...
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} /> Setujui Batal &amp; Kembalikan Stok
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>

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
