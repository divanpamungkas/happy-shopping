import { useEffect, useState, useCallback, useRef } from "react";
import toast from "react-hot-toast";
import {
  RefreshCw,
  ExternalLink,
  QrCode,
  CreditCard,
  Truck,
  Wallet,
  Banknote,
  Eye,
  MapPin,
  Package,
  Receipt,
  Loader2,
  Copy,
  Search,
  CheckCircle2,
  RotateCcw,
  XCircle,
  Video,
} from "lucide-react";
import { get, post, patch, uploadVideo } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { assetUrl, formatCurrency, formatDate } from "../../utils/api";
import useDebounce from "../../hooks/useDebounce";
import Pagination from "../../components/ui/Pagination";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import Modal from "../../components/ui/Modal";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";

const statusColors = {
  pending: "bg-yellow-100 text-yellow-700",
  processing: "bg-blue-100 text-blue-700",
  shipped: "bg-indigo-100 text-indigo-700",
  delivered: "bg-emerald-100 text-emerald-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-red-100 text-red-700",
  returned: "bg-rose-100 text-rose-700",
};

const statusLabels = {
  pending: "Menunggu",
  processing: "Diproses",
  shipped: "Dikirim",
  delivered: "Terkirim",
  completed: "Selesai",
  cancelled: "Dibatalkan",
  returned: "Return / RTS",
};

const RETURN_REASONS = [
  "Barang salah kirim",
  "Barang rusak / cacat karena penjual",
  "Barang tidak sesuai deskripsi",
  "Pengiriman gagal / paket bermasalah",
  "Pembeli berubah pikiran",
];

const CANCEL_REASONS = [
  "Berubah pikiran",
  "Salah pilih produk / varian",
  "Ingin ubah alamat pengiriman",
  "Ingin ubah metode pembayaran / kurir",
  "Lainnya",
];

const paymentStatusBadge = {
  unpaid: {
    label: "Belum Dibayar",
    cls: "bg-amber-100 text-amber-800 border-amber-200",
  },
  paid: {
    label: "Lunas",
    cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
  failed: {
    label: "Gagal",
    cls: "bg-red-100 text-red-700 border-red-200",
  },
  expired: {
    label: "Kedaluwarsa",
    cls: "bg-gray-100 text-gray-600 border-gray-200",
  },
};

const paymentTypeLabel = (type) => {
  if (type === "doku_qris") return { label: "DOKU QRIS", icon: QrCode };
  if (type === "doku_va") return { label: "DOKU Virtual Account", icon: CreditCard };
  if (type === "doku") return { label: "DOKU VA / QRIS", icon: CreditCard };
  if (type === "balance") return { label: "Saldo Akun", icon: Wallet };
  if (type === "cod") return { label: "COD", icon: Banknote };
  return { label: String(type || "-").toUpperCase(), icon: CreditCard };
};

export default function BuyerOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [checkingId, setCheckingId] = useState(null);
  const [payingId, setPayingId] = useState(null);
  const [confirmingId, setConfirmingId] = useState(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [trackOpen, setTrackOpen] = useState(false);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackData, setTrackData] = useState(null);
  const [trackError, setTrackError] = useState("");

  const loadOrders = useCallback(() => {
    setLoading(true);
    get(API_ENDPOINTS.ORDERS.LIST, { page, limit: 10, search: debouncedSearch })
      .then((res) => {
        setOrders(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
      })
      .finally(() => setLoading(false));
  }, [page, debouncedSearch]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const openDetail = async (orderId) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setSelectedOrder(null);
    try {
      const res = await get(API_ENDPOINTS.ORDERS.DETAIL(orderId));
      setSelectedOrder(res.data || null);
    } catch (err) {
      toast.error(err.message || "Gagal memuat detail pesanan.");
      setDetailOpen(false);
    } finally {
      setDetailLoading(false);
    }
  };

  const openTracking = async (order) => {
    setTrackOpen(true);
    setTrackLoading(true);
    setTrackData(null);
    setTrackError("");
    try {
      const res = await get(API_ENDPOINTS.ORDERS.TRACKING(order.id));
      setTrackData(res.data || null);
      if (res.data?.delivered) loadOrders();
    } catch (err) {
      setTrackError(
        err.message || "Resi belum terbaca di kurir / gagal melacak paket.",
      );
    } finally {
      setTrackLoading(false);
    }
  };

  const handleConfirmReceived = async (order) => {
    setConfirmingId(order.id);
    try {
      const res = await patch(API_ENDPOINTS.ORDERS.CONFIRM_RECEIVED(order.id));
      toast.success(res.message || "Pesanan selesai!");
      loadOrders();
      if (selectedOrder?.id === order.id) openDetail(order.id);
    } catch (err) {
      toast.error(err.message || "Gagal mengonfirmasi pesanan.");
    } finally {
      setConfirmingId(null);
    }
  };

  const handleCheckStatus = async (order) => {
    const invoice = order.payment_reference || order.order_number;
    setCheckingId(order.id);
    try {
      const res = await get(API_ENDPOINTS.PAYMENTS.DOKU_STATUS(invoice));
      const status = res.data?.status;
      toast.success(
        `Status pembayaran: ${String(status || "pending").toUpperCase()}`,
      );
      loadOrders();
      if (selectedOrder?.id === order.id) {
        openDetail(order.id);
      }
    } catch (err) {
      toast.error(err.message || "Gagal mengecek status pembayaran.");
    } finally {
      setCheckingId(null);
    }
  };

  const payingRef = useRef(false);
  const [returnModal, setReturnModal] = useState({
    open: false,
    order: null,
    reason: RETURN_REASONS[0],
    detail: "",
    unboxing_video: "",
    uploadingVideo: false,
    submitting: false,
  });

  const handleUploadUnboxingVideo = async (file) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      return toast.error("Ukuran video maksimal 50MB.");
    }
    setReturnModal((m) => ({ ...m, uploadingVideo: true }));
    try {
      const url = await uploadVideo(file);
      setReturnModal((m) => ({
        ...m,
        unboxing_video: url,
        uploadingVideo: false,
      }));
      toast.success("Video unboxing berhasil diupload.");
    } catch (err) {
      toast.error(err.message || "Gagal mengupload video unboxing.");
      setReturnModal((m) => ({ ...m, uploadingVideo: false }));
    }
  };

  const [cancelModal, setCancelModal] = useState({
    open: false,
    order: null,
    reason: CANCEL_REASONS[0],
    detail: "",
    submitting: false,
  });

  const handleSubmitCancel = async (e) => {
    e.preventDefault();
    if (!cancelModal.order) return;
    setCancelModal((m) => ({ ...m, submitting: true }));
    try {
      const fullReason = cancelModal.detail.trim()
        ? `${cancelModal.reason} — ${cancelModal.detail.trim()}`
        : cancelModal.reason;
      const res = await post(
        API_ENDPOINTS.ORDERS.CANCEL(cancelModal.order.id),
        { reason: fullReason },
      );
      toast.success(res.message || "Pembatalan diproses.");
      setCancelModal({
        open: false,
        order: null,
        reason: CANCEL_REASONS[0],
        detail: "",
        submitting: false,
      });
      loadOrders();
      if (selectedOrder?.id === cancelModal.order.id) {
        openDetail(cancelModal.order.id);
      }
    } catch (err) {
      toast.error(err.message || "Gagal membatalkan pesanan.");
      setCancelModal((m) => ({ ...m, submitting: false }));
    }
  };

  const handleSubmitReturnRequest = async (e) => {
    e.preventDefault();
    if (!returnModal.order) return;
    const isCod =
      returnModal.order.payment_type === "cod" ||
      Boolean(returnModal.order.shipping_cod);
    if (isCod && !returnModal.unboxing_video) {
      return toast.error(
        "Untuk retur pesanan COD, wajib mengupload video unboxing saat membuka paket.",
      );
    }
    setReturnModal((m) => ({ ...m, submitting: true }));
    try {
      const fullReason = returnModal.detail.trim()
        ? `${returnModal.reason} — ${returnModal.detail.trim()}`
        : returnModal.reason;
      const res = await post(
        API_ENDPOINTS.ORDERS.REQUEST_RETURN(returnModal.order.id),
        {
          reason: fullReason,
          unboxing_video: returnModal.unboxing_video || undefined,
        },
      );
      toast.success(res.message || "Pengajuan retur berhasil dikirim.");
      setReturnModal({
        open: false,
        order: null,
        reason: RETURN_REASONS[0],
        detail: "",
        unboxing_video: "",
        uploadingVideo: false,
        submitting: false,
      });
      loadOrders();
    } catch (err) {
      toast.error(err.message || "Gagal mengajukan retur.");
      setReturnModal((m) => ({ ...m, submitting: false }));
    }
  };

  const handlePayNow = async (order) => {
    if (payingRef.current) return;
    if (order.payment_url && order.payment_status === "unpaid") {
      window.open(order.payment_url, "_blank", "noopener,noreferrer");
      return;
    }
    payingRef.current = true;
    setPayingId(order.id);
    try {
      const channel =
        order.payment_type === "doku_va"
          ? "va"
          : order.payment_type === "doku_qris"
            ? "qris"
            : "all";
      const res = await post(API_ENDPOINTS.PAYMENTS.DOKU_CREATE, {
        order_id: order.id,
        channel,
      });
      if (res.data?.payment_url) {
        window.open(res.data.payment_url, "_blank", "noopener,noreferrer");
        loadOrders();
      }
    } catch (err) {
      toast.error(err.message || "Gagal membuat link pembayaran DOKU.");
    } finally {
      payingRef.current = false;
      setPayingId(null);
    }
  };

  const copyResi = (resi) => {
    navigator.clipboard?.writeText(resi);
    toast.success("Nomor resi disalin");
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-20 pt-5 sm:py-7 md:pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pesanan Saya</h1>
            <p className="text-sm text-gray-500">
              Pantau status pembayaran DOKU, nomor resi, dan pelacakan paket Anda.
            </p>
          </div>
          <input
            className="input-field max-w-xs"
            placeholder="Cari nomor order / toko..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <LoadingSpinner />
        ) : orders.length === 0 ? (
          <div className="card mt-6 p-10 text-center text-sm text-gray-500">
            Belum ada pesanan.
          </div>
        ) : (
          <>
            <div className="mt-6 space-y-4">
              {orders.map((o) => {
                const isDoku = String(o.payment_type || "").startsWith("doku");
                const payMeta = paymentTypeLabel(o.payment_type);
                const PayIcon = payMeta.icon;
                const payStatus =
                  paymentStatusBadge[o.payment_status] ||
                  paymentStatusBadge.unpaid;

                return (
                  <div key={o.id} className="card overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/70 px-5 py-3">
                      <div>
                        <button
                          type="button"
                          onClick={() => openDetail(o.id)}
                          className="text-left text-sm font-bold text-gray-900 hover:text-primary-600 hover:underline"
                        >
                          {o.order_number}
                        </button>
                        <p className="text-xs text-gray-500">
                          {o.seller_name} • {formatDate(o.order_date)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {o.payment_status && (
                          <span
                            className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${payStatus.cls}`}
                          >
                            {payStatus.label}
                          </span>
                        )}
                        <span
                          className={`rounded-full px-3 py-0.5 text-xs font-semibold ${
                            statusColors[o.status] || "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {statusLabels[o.status] || o.status}
                        </span>
                        {Boolean(o.cancel_requested) &&
                          o.cancel_request_status === "pending" &&
                          o.status !== "cancelled" && (
                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                              Pengajuan Batal (Menunggu Admin)
                            </span>
                          )}
                      </div>
                    </div>

                    {/* Daftar Produk + Foto (gaya Shopee) */}
                    {Array.isArray(o.items) && o.items.length > 0 && (
                      <div className="divide-y divide-gray-100 border-b border-gray-100 bg-white px-5">
                        {o.items.slice(0, 2).map((item) => (
                          <div
                            key={item.id}
                            onClick={() => openDetail(o.id)}
                            className="flex cursor-pointer items-center gap-3.5 py-3 transition hover:bg-gray-50/50"
                          >
                            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
                              {item.product_image ? (
                                <img
                                  src={assetUrl(item.product_image)}
                                  alt={item.product_name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="flex h-full w-full items-center justify-center text-gray-300">
                                  <Package size={22} />
                                </div>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 text-sm font-semibold text-gray-900">
                                {item.product_name}
                              </p>
                              {(item.model || item.variant_name) && (
                                <p className="mt-0.5 text-xs text-gray-500">
                                  Varian:{" "}
                                  {[item.model, item.variant_name]
                                    .filter(Boolean)
                                    .join(" - ")}
                                </p>
                              )}
                            </div>
                            <div className="shrink-0 text-right">
                              <p className="text-xs font-medium text-gray-500">
                                x {item.quantity}
                              </p>
                              <p className="price-text mt-0.5 text-sm font-semibold text-gray-900">
                                {formatCurrency(item.price)}
                              </p>
                            </div>
                          </div>
                        ))}
                        {o.items.length > 2 && (
                          <button
                            type="button"
                            onClick={() => openDetail(o.id)}
                            className="w-full py-2 text-center text-xs font-semibold text-primary-600 hover:underline"
                          >
                            + {o.items.length - 2} produk lainnya (lihat detail)
                          </button>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5">
                      <div className="space-y-1.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2 font-medium text-gray-800">
                          <PayIcon size={15} className="text-primary-600" />
                          <span>{payMeta.label}</span>
                          {o.payment_reference && (
                            <span className="rounded bg-gray-100 px-2 py-0.5 font-mono text-[11px] text-gray-600">
                              {o.payment_reference}
                            </span>
                          )}
                        </div>
                        {o.shipping_courier && (
                          <p className="flex items-center gap-1.5 text-xs text-gray-500">
                            <Truck size={14} />
                            <span>
                              {String(o.shipping_courier).toUpperCase()}{" "}
                              {o.shipping_service} • Ongkir{" "}
                              {formatCurrency(o.shipping_cost)}
                              {o.shipping_etd && o.shipping_etd !== "-"
                                ? ` (${o.shipping_etd})`
                                : ""}
                            </span>
                          </p>
                        )}
                        {o.tracking_number && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                              Resi:{" "}
                              <span className="font-mono">
                                {o.tracking_number}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => copyResi(o.tracking_number)}
                              className="text-gray-400 hover:text-primary-600"
                              title="Salin resi"
                            >
                              <Copy size={13} />
                            </button>
                          </div>
                        )}
                        {o.cancel_request_status === "rejected" &&
                          o.status !== "cancelled" && (
                            <p className="text-xs font-medium text-amber-700">
                              Pengajuan batal ditolak admin
                              {o.cancel_admin_note
                                ? `: ${o.cancel_admin_note}`
                                : "."}
                            </p>
                          )}
                        {o.escrow_status === "held_return" && (
                          <p className="text-xs font-medium text-amber-700">
                            Dana retur ditahan (Escrow) — menunggu penjual
                            menerima paket retur.
                          </p>
                        )}
                        {o.escrow_status === "held_dispute" && (
                          <p className="text-xs font-medium text-indigo-700">
                            Dana ditahan selama sengketa banding — menunggu
                            keputusan Admin.
                          </p>
                        )}
                        {o.escrow_status === "released_buyer" && (
                          <p className="text-xs font-medium text-emerald-700">
                            Retur selesai — dana telah dikembalikan ke saldo
                            Anda.
                          </p>
                        )}
                      </div>

                      <div className="text-right">
                        <p className="text-xs text-gray-500">Total Bayar</p>
                        <p className="text-lg font-extrabold text-primary-600">
                          {formatCurrency(o.total_amount)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/40 px-5 py-3">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openDetail(o.id)}
                          className="btn-secondary !py-2 text-xs"
                        >
                          <Eye size={14} /> Lihat Detail
                        </button>
                        {o.tracking_number && (
                          <button
                            type="button"
                            onClick={() => openTracking(o)}
                            className="btn-secondary !py-2 text-xs text-indigo-700"
                          >
                            <Search size={14} /> Lacak Paket
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {["pending", "processing"].includes(o.status) &&
                          !(
                            Boolean(o.cancel_requested) &&
                            o.cancel_request_status === "pending"
                          ) && (
                            <button
                              type="button"
                              onClick={() =>
                                setCancelModal({
                                  open: true,
                                  order: o,
                                  reason: CANCEL_REASONS[0],
                                  detail: "",
                                  submitting: false,
                                })
                              }
                              className="btn-secondary !border-red-200 !py-2 text-xs !text-red-700 hover:!bg-red-50"
                            >
                              <XCircle size={13} />
                              {(isDoku && o.payment_status === "paid") ||
                              o.status === "processing"
                                ? "Ajukan Batal"
                                : "Batalkan Pesanan"}
                            </button>
                          )}

                        {["shipped", "delivered"].includes(o.status) &&
                          (o.return_requested ? (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                              <RotateCcw size={13} /> Retur Diajukan
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                setReturnModal({
                                  open: true,
                                  order: o,
                                  reason: RETURN_REASONS[0],
                                  detail: "",
                                  unboxing_video: "",
                                  uploadingVideo: false,
                                  submitting: false,
                                })
                              }
                              className="btn-secondary !border-rose-200 !py-2 text-xs !text-rose-700 hover:!bg-rose-50"
                            >
                              <RotateCcw size={13} /> Ajukan Retur
                            </button>
                          ))}

                        {["shipped", "delivered"].includes(o.status) && (
                          <button
                            type="button"
                            onClick={() => handleConfirmReceived(o)}
                            disabled={confirmingId === o.id}
                            className="btn-primary !bg-emerald-600 !py-2 text-xs hover:!bg-emerald-700"
                          >
                            <CheckCircle2 size={14} />
                            {confirmingId === o.id
                              ? "Memproses..."
                              : "Pesanan Diterima"}
                          </button>
                        )}

                        {isDoku &&
                          o.status !== "cancelled" &&
                          o.payment_status !== "paid" && (
                            <>
                              {o.payment_reference && (
                                <button
                                  type="button"
                                  onClick={() => handleCheckStatus(o)}
                                  disabled={checkingId === o.id}
                                  className="btn-secondary !py-2 text-xs"
                                >
                                  <RefreshCw
                                    size={14}
                                    className={
                                      checkingId === o.id ? "animate-spin" : ""
                                    }
                                  />
                                  {checkingId === o.id
                                    ? "Mengecek..."
                                    : "Cek Status"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handlePayNow(o)}
                                disabled={payingId === o.id}
                                className="btn-primary !py-2 text-xs"
                              >
                                <ExternalLink size={14} />
                                {payingId === o.id
                                  ? "Membuat Link..."
                                  : "Bayar Sekarang"}
                              </button>
                            </>
                          )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          </>
        )}
      </main>

      {/* MODAL AJUKAN RETUR PEMBELI */}
      <Modal
        open={returnModal.open}
        onClose={() => setReturnModal((m) => ({ ...m, open: false }))}
        title={`Ajukan Retur — ${returnModal.order?.order_number || ""}`}
        size="sm"
      >
        <form onSubmit={handleSubmitReturnRequest} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Alasan Retur *
            </label>
            <select
              className="input-field"
              value={returnModal.reason}
              onChange={(e) =>
                setReturnModal((m) => ({ ...m, reason: e.target.value }))
              }
            >
              {RETURN_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Video Unboxing Saat Buka Paket{" "}
              {(returnModal.order?.payment_type === "cod" ||
                Boolean(returnModal.order?.shipping_cod)) ? (
                <span className="text-rose-600">* (Wajib untuk Retur COD)</span>
              ) : (
                <span className="font-normal text-gray-400">(Opsional)</span>
              )}
            </label>
            <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50/70 p-3">
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
                onChange={(e) => handleUploadUnboxingVideo(e.target.files?.[0])}
                disabled={returnModal.uploadingVideo}
                className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-primary-700"
              />
              <p className="mt-1.5 text-[11px] text-gray-500">
                Format MP4 / WebM / MOV, maksimal 50MB. Rekam jelas resi &amp; proses pembukaan paket tanpa jeda.
              </p>
              {returnModal.uploadingVideo && (
                <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-primary-600">
                  <Loader2 className="animate-spin" size={14} /> Mengupload video unboxing...
                </div>
              )}
              {returnModal.unboxing_video && !returnModal.uploadingVideo && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                    <span className="inline-flex items-center gap-1">
                      <Video size={13} /> Video unboxing terupload
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setReturnModal((m) => ({ ...m, unboxing_video: "" }))
                      }
                      className="text-[11px] text-red-600 hover:underline"
                    >
                      Ganti Video
                    </button>
                  </div>
                  <video
                    src={assetUrl(returnModal.unboxing_video)}
                    controls
                    className="max-h-44 w-full rounded-lg border border-gray-200 bg-black"
                  />
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Keterangan Tambahan (Opsional)
            </label>
            <textarea
              rows={3}
              className="input-field"
              placeholder="Jelaskan kondisi barang atau kendala pengiriman..."
              value={returnModal.detail}
              onChange={(e) =>
                setReturnModal((m) => ({ ...m, detail: e.target.value }))
              }
            />
          </div>
          <div className="flex justify-end gap-2">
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
              {returnModal.submitting ? "Mengirim..." : "Kirim Pengajuan Retur"}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL DETAIL PESANAN */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={
          selectedOrder
            ? `Detail Pesanan ${selectedOrder.order_number}`
            : "Detail Pesanan"
        }
        size="md"
      >
        {detailLoading || !selectedOrder ? (
          <div className="flex items-center justify-center py-12 text-sm text-gray-500">
            <Loader2 className="mr-2 animate-spin text-primary-600" size={20} />
            Memuat detail pesanan...
          </div>
        ) : (
          <div className="space-y-5 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 p-3.5">
              <div>
                <p className="text-xs text-gray-500">Toko</p>
                <p className="font-semibold text-gray-900">
                  {selectedOrder.seller_name}
                </p>
                <p className="text-xs text-gray-400">
                  {formatDate(selectedOrder.order_date)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {selectedOrder.payment_status && (
                  <span
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      (
                        paymentStatusBadge[selectedOrder.payment_status] ||
                        paymentStatusBadge.unpaid
                      ).cls
                    }`}
                  >
                    {
                      (
                        paymentStatusBadge[selectedOrder.payment_status] ||
                        paymentStatusBadge.unpaid
                      ).label
                    }
                  </span>
                )}
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${
                    statusColors[selectedOrder.status] ||
                    "bg-gray-100 text-gray-700"
                  }`}
                >
                  {statusLabels[selectedOrder.status] || selectedOrder.status}
                </span>
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                <Package size={14} className="text-primary-600" /> Daftar Produk
              </h4>
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                {(selectedOrder.items || []).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-gray-900">
                        {item.product_name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {[item.model, item.variant_name]
                          .filter(Boolean)
                          .join(" • ") || "Varian standar"}
                        {item.sku ? ` • SKU: ${item.sku}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {item.quantity} x {formatCurrency(item.price)}
                      </p>
                    </div>
                    <span className="font-bold text-gray-900">
                      {formatCurrency(
                        (parseFloat(item.price) || 0) * (item.quantity || 1),
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                <MapPin size={14} className="text-primary-600" /> Info Pengiriman
              </h4>
              <div className="space-y-1.5 rounded-xl border border-gray-100 p-3.5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Penerima</span>
                  <span className="text-right font-semibold text-gray-900">
                    {selectedOrder.recipient_name} ({selectedOrder.recipient_phone})
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Alamat</span>
                  <span className="max-w-xs text-right text-gray-800">
                    {selectedOrder.shipping_address}
                    {selectedOrder.destination_label
                      ? `, ${selectedOrder.destination_label}`
                      : ""}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-gray-500">Ekspedisi</span>
                  <span className="font-semibold text-gray-900">
                    {selectedOrder.shipping_courier
                      ? `${String(selectedOrder.shipping_courier).toUpperCase()} ${selectedOrder.shipping_service || ""}`
                      : "-"}
                    {selectedOrder.shipping_etd &&
                    selectedOrder.shipping_etd !== "-"
                      ? ` (${selectedOrder.shipping_etd})`
                      : ""}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-gray-500">Nomor Resi</span>
                  {selectedOrder.tracking_number ? (
                    <span className="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-700">
                      {selectedOrder.tracking_number}
                      <button
                        type="button"
                        onClick={() => copyResi(selectedOrder.tracking_number)}
                        className="text-gray-400 hover:text-primary-600"
                      >
                        <Copy size={12} />
                      </button>
                    </span>
                  ) : (
                    <span className="text-gray-400">Menunggu penjual</span>
                  )}
                </div>
                {selectedOrder.shipped_at && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500">Tanggal Dikirim</span>
                    <span className="text-gray-800">
                      {formatDate(selectedOrder.shipped_at)}
                    </span>
                  </div>
                )}
                {selectedOrder.notes && (
                  <div className="flex justify-between gap-3">
                    <span className="text-gray-500">Catatan</span>
                    <span className="text-right text-gray-800">
                      {selectedOrder.notes}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                <Receipt size={14} className="text-primary-600" /> Rincian Pembayaran
              </h4>
              <div className="space-y-1.5 rounded-xl border border-gray-100 p-3.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-500">Metode</span>
                  <span className="font-semibold text-gray-900">
                    {paymentTypeLabel(selectedOrder.payment_type).label}
                  </span>
                </div>
                {selectedOrder.payment_reference && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">No. Invoice DOKU</span>
                    <span className="font-mono font-semibold text-gray-900">
                      {selectedOrder.payment_reference}
                    </span>
                  </div>
                )}
                {selectedOrder.payment_channel && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Channel Pembayaran</span>
                    <span className="font-semibold text-gray-900">
                      {selectedOrder.payment_channel}
                    </span>
                  </div>
                )}
                {selectedOrder.paid_at && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Waktu Lunas</span>
                    <span className="font-semibold text-emerald-700">
                      {formatDate(selectedOrder.paid_at)}
                    </span>
                  </div>
                )}
                <div className="my-2 space-y-1.5 border-t border-gray-100 pt-2 text-sm">
                  <div className="flex justify-between text-gray-600">
                    <span>Subtotal Produk</span>
                    <span>{formatCurrency(selectedOrder.product_total)}</span>
                  </div>
                  <div className="flex justify-between text-gray-600">
                    <span>Ongkos Kirim</span>
                    <span>{formatCurrency(selectedOrder.shipping_cost)}</span>
                  </div>
                  <div className="flex justify-between border-t border-gray-100 pt-2 text-base font-extrabold text-primary-600">
                    <span>Total Bayar</span>
                    <span>{formatCurrency(selectedOrder.total_amount)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              {selectedOrder.tracking_number && (
                <button
                  type="button"
                  onClick={() => openTracking(selectedOrder)}
                  className="btn-secondary !py-2 text-xs text-indigo-700"
                >
                  <Search size={14} /> Lacak Paket
                </button>
              )}
              {["shipped", "delivered"].includes(selectedOrder.status) && (
                <button
                  type="button"
                  onClick={() => handleConfirmReceived(selectedOrder)}
                  disabled={confirmingId === selectedOrder.id}
                  className="btn-primary !bg-emerald-600 !py-2 text-xs hover:!bg-emerald-700"
                >
                  <CheckCircle2 size={14} /> Pesanan Diterima
                </button>
              )}
              {String(selectedOrder.payment_type || "").startsWith("doku") &&
                selectedOrder.status !== "cancelled" &&
                selectedOrder.payment_status !== "paid" && (
                  <>
                    {selectedOrder.payment_reference && (
                      <button
                        type="button"
                        onClick={() => handleCheckStatus(selectedOrder)}
                        disabled={checkingId === selectedOrder.id}
                        className="btn-secondary !py-2 text-xs"
                      >
                        <RefreshCw
                          size={14}
                          className={
                            checkingId === selectedOrder.id ? "animate-spin" : ""
                          }
                        />
                        Cek Status
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePayNow(selectedOrder)}
                      disabled={payingId === selectedOrder.id}
                      className="btn-primary !py-2 text-xs"
                    >
                      <ExternalLink size={14} /> Bayar Sekarang
                    </button>
                  </>
                )}
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL TRACKING PAKET LIVE (RAJAONGKIR WAYBILL) */}
      <Modal
        open={trackOpen}
        onClose={() => setTrackOpen(false)}
        title={`Lacak Paket ${trackData?.tracking_number || ""}`}
        size="md"
      >
        {trackLoading ? (
          <div className="flex items-center justify-center py-10 text-sm text-gray-500">
            <Loader2 className="mr-2 animate-spin text-primary-600" size={18} />
            Melacak paket via RajaOngkir...
          </div>
        ) : trackError ? (
          <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
            {trackError}
          </div>
        ) : trackData ? (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50/70 p-4">
              <div>
                <p className="text-xs text-indigo-600">
                  {String(trackData.courier || "").toUpperCase()}{" "}
                  {trackData.service || ""}
                </p>
                <p className="font-mono text-base font-bold text-gray-900">
                  {trackData.tracking_number}
                </p>
                {trackData.summary?.origin && trackData.summary?.destination && (
                  <p className="mt-0.5 text-xs text-gray-600">
                    {trackData.summary.origin} → {trackData.summary.destination}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-bold ${
                    trackData.delivered
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-indigo-100 text-indigo-800"
                  }`}
                >
                  {trackData.status}
                </span>
                {trackData.tracking_url && (
                  <a
                    href={trackData.tracking_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <ExternalLink size={12} /> Web Resmi Kurir
                  </a>
                )}
              </div>
            </div>

            {trackData.delivery_status?.pod_receiver && (
              <p className="rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-700">
                Diterima oleh: {trackData.delivery_status.pod_receiver} (
                {trackData.delivery_status.pod_date}{" "}
                {trackData.delivery_status.pod_time})
              </p>
            )}

            <div className="space-y-3 border-l-2 border-primary-200 pl-4">
              {(trackData.manifest || []).length === 0 ? (
                <p className="text-xs text-gray-500">
                  Belum ada riwayat perjalanan dari kurir.
                </p>
              ) : (
                trackData.manifest.map((m, idx) => (
                  <div key={idx} className="relative">
                    <span
                      className={`absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full ${
                        idx === 0 ? "bg-primary-600" : "bg-gray-300"
                      }`}
                    />
                    <p className="text-xs font-semibold text-gray-900">
                      {m.description}
                    </p>
                    <p className="text-[11px] text-gray-500">
                      {[m.date, m.time, m.location].filter(Boolean).join(" • ")}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Modal Batalkan / Ajukan Pembatalan Pesanan */}
      <Modal
        open={cancelModal.open}
        onClose={() => setCancelModal((m) => ({ ...m, open: false }))}
        title={
          (String(cancelModal.order?.payment_type || "").startsWith("doku") &&
            cancelModal.order?.payment_status === "paid") ||
          cancelModal.order?.status === "processing"
            ? `Ajukan Pembatalan — ${cancelModal.order?.order_number || ""}`
            : `Batalkan Pesanan — ${cancelModal.order?.order_number || ""}`
        }
        size="sm"
      >
        <form onSubmit={handleSubmitCancel} className="space-y-4">
          {(String(cancelModal.order?.payment_type || "").startsWith("doku") &&
            cancelModal.order?.payment_status === "paid") ||
          cancelModal.order?.status === "processing" ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Pesanan ini sudah dibayar / masuk tahap proses. Pembatalan akan
              dikirim sebagai <strong>Pengajuan Batal</strong> ke Admin. Setelah
              disetujui, stok akan kembali otomatis dan dana Anda dikembalikan.
            </div>
          ) : (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              Pesanan belum diproses dan akan <strong>langsung dibatalkan</strong>
              . Stok produk akan otomatis dikembalikan.
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Alasan Pembatalan *
            </label>
            <select
              className="input-field"
              value={cancelModal.reason}
              onChange={(e) =>
                setCancelModal((m) => ({ ...m, reason: e.target.value }))
              }
            >
              {CANCEL_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Catatan Tambahan (Opsional)
            </label>
            <textarea
              rows={2}
              className="input-field"
              placeholder="Tuliskan keterangan tambahan bila perlu..."
              value={cancelModal.detail}
              onChange={(e) =>
                setCancelModal((m) => ({ ...m, detail: e.target.value }))
              }
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCancelModal((m) => ({ ...m, open: false }))}
              className="btn-secondary"
            >
              Kembali
            </button>
            <button
              type="submit"
              disabled={cancelModal.submitting}
              className="btn-primary !bg-red-600 hover:!bg-red-700"
            >
              {cancelModal.submitting ? (
                <>
                  <Loader2 className="animate-spin" size={14} /> Memproses...
                </>
              ) : (String(cancelModal.order?.payment_type || "").startsWith(
                  "doku",
                ) &&
                  cancelModal.order?.payment_status === "paid") ||
                cancelModal.order?.status === "processing" ? (
                "Kirim Pengajuan Batal"
              ) : (
                "Ya, Batalkan Pesanan"
              )}
            </button>
          </div>
        </form>
      </Modal>

      <Footer />
    </div>
  );
}
