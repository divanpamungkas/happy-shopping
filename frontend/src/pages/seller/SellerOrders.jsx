import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  Truck,
  Eye,
  Package,
  MapPin,
  Copy,
  CheckCircle2,
  Loader2,
  Send,
  Search,
  Printer,
  Sparkles,
  ShieldAlert,
  Camera,
  Video,
  ExternalLink,
} from "lucide-react";
import { get, patch, post, uploadFile, uploadVideo } from "../../utils/request";
import { API_CONFIG, API_ENDPOINTS } from "../../utils/endpoints";
import { assetUrl, formatCurrency, formatDate } from "../../utils/api";
import useDebounce from "../../hooks/useDebounce";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Pagination from "../../components/ui/Pagination";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import Modal from "../../components/ui/Modal";

const COURIERS = [
  { value: "jne", label: "JNE" },
  { value: "jnt", label: "J&T Express" },
  { value: "sicepat", label: "SiCepat" },
  { value: "ide", label: "ID Express" },
  { value: "truck", label: "ID Truck / Kargo" },
  { value: "spx", label: "SPX Express" },
  { value: "sap", label: "SAP Express" },
];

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

const paymentStatusBadge = {
  unpaid: { label: "Belum Dibayar", cls: "bg-amber-100 text-amber-800" },
  paid: { label: "Lunas", cls: "bg-emerald-100 text-emerald-800" },
  failed: { label: "Gagal", cls: "bg-red-100 text-red-700" },
  expired: { label: "Kedaluwarsa", cls: "bg-gray-100 text-gray-600" },
};

const getAllowedStatuses = (status) => {
  if (status === "pending") return ["pending", "processing", "cancelled"];
  if (status === "processing") return ["processing", "shipped", "cancelled"];
  if (status === "shipped") return ["shipped", "delivered"];
  return [status];
};

const STATUS_TABS = [
  { value: "", label: "Semua" },
  { value: "pending", label: "Menunggu" },
  { value: "processing", label: "Diproses" },
  { value: "shipped", label: "Dikirim" },
  { value: "delivered", label: "Terkirim" },
  { value: "completed", label: "Selesai" },
  { value: "returned", label: "Return / RTS" },
  { value: "cancelled", label: "Dibatalkan" },
];

export default function SellerOrders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const [resiModal, setResiModal] = useState({
    open: false,
    order: null,
    tracking_number: "",
    shipping_courier: "jne",
    saving: false,
  });

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [trackOpen, setTrackOpen] = useState(false);
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackData, setTrackData] = useState(null);
  const [trackError, setTrackError] = useState("");
  const [generatingId, setGeneratingId] = useState(null);
  const [printingId, setPrintingId] = useState(null);
  const [confirmingReturnId, setConfirmingReturnId] = useState(null);

  const handleConfirmReturnReceived = async (order) => {
    const ok = window.confirm(
      `Konfirmasi bahwa paket retur untuk ${order.order_number} sudah Anda terima kembali dan Anda TIDAK mengajukan banding?\n\nStok akan dikembalikan otomatis, dana retur akan dicairkan ke pembeli, dan biaya ongkir retur dibebankan ke saldo toko.`,
    );
    if (!ok) return;
    setConfirmingReturnId(order.id);
    try {
      const res = await post(
        API_ENDPOINTS.ORDERS.CONFIRM_RETURN_RECEIVED(order.id),
      );
      toast.success(
        res.message ||
          "Paket retur diterima! Dana retur telah dicairkan ke pembeli.",
      );
      load();
    } catch (err) {
      toast.error(err.message || "Gagal mengonfirmasi paket retur diterima.");
    } finally {
      setConfirmingReturnId(null);
    }
  };

  const [appealModal, setAppealModal] = useState({
    open: false,
    order: null,
    reason: "",
    resi_photo: "",
    item_photo: "",
    packing_video: "",
    uploading: { resi: false, item: false, video: false },
    submitting: false,
  });

  const handleUploadAppealMedia = async (field, file) => {
    if (!file) return;
    if (field === "video" && file.size > 50 * 1024 * 1024) {
      return toast.error("Ukuran video packing maksimal 50MB.");
    }
    setAppealModal((m) => ({
      ...m,
      uploading: { ...m.uploading, [field]: true },
    }));
    try {
      const url =
        field === "video" ? await uploadVideo(file) : await uploadFile(file);
      const targetKey =
        field === "resi"
          ? "resi_photo"
          : field === "item"
            ? "item_photo"
            : "packing_video";
      setAppealModal((m) => ({
        ...m,
        [targetKey]: url,
        uploading: { ...m.uploading, [field]: false },
      }));
      toast.success("Bukti berhasil diupload.");
    } catch (err) {
      toast.error(err.message || "Gagal mengupload bukti.");
      setAppealModal((m) => ({
        ...m,
        uploading: { ...m.uploading, [field]: false },
      }));
    }
  };

  const handleSubmitAppeal = async (e) => {
    e.preventDefault();
    if (!appealModal.order) return;
    if (!appealModal.resi_photo) {
      return toast.error("Upload foto resi saat barang diterima terlebih dahulu.");
    }
    if (!appealModal.item_photo) {
      return toast.error("Upload foto barang yang dikembalikan terlebih dahulu.");
    }
    if (!appealModal.packing_video) {
      return toast.error("Upload video packing terlebih dahulu.");
    }
    if (!appealModal.reason.trim()) {
      return toast.error("Isi penjelasan / kronologi banding.");
    }
    setAppealModal((m) => ({ ...m, submitting: true }));
    try {
      const res = await post(API_ENDPOINTS.ORDERS.APPEAL(appealModal.order.id), {
        reason: appealModal.reason.trim(),
        resi_photo: appealModal.resi_photo,
        item_photo: appealModal.item_photo,
        packing_video: appealModal.packing_video,
      });
      toast.success(res.message || "Banding berhasil diajukan ke Admin.");
      setAppealModal({
        open: false,
        order: null,
        reason: "",
        resi_photo: "",
        item_photo: "",
        packing_video: "",
        uploading: { resi: false, item: false, video: false },
        submitting: false,
      });
      load();
    } catch (err) {
      toast.error(err.message || "Gagal mengajukan banding.");
      setAppealModal((m) => ({ ...m, submitting: false }));
    }
  };

  const load = useCallback(() => {
    setLoading(true);
    get(API_ENDPOINTS.SELLER.ORDERS, {
      page,
      limit: 10,
      search: debouncedSearch,
      status: statusFilter || undefined,
    })
      .then((res) => {
        setOrders(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
      })
      .finally(() => setLoading(false));
  }, [page, debouncedSearch, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const openResiModal = (order) => {
    setResiModal({
      open: true,
      order,
      tracking_number: order.tracking_number || "",
      shipping_courier: (order.shipping_courier || "jne").toLowerCase(),
      saving: false,
    });
  };

  const handleSaveResi = async (e) => {
    e.preventDefault();
    const resi = resiModal.tracking_number.trim();
    if (!resi || resi.length < 4) {
      return toast.error("Nomor resi minimal 4 karakter.");
    }
    setResiModal((m) => ({ ...m, saving: true }));
    try {
      await patch(API_ENDPOINTS.ORDERS.TRACKING(resiModal.order.id), {
        tracking_number: resi,
        shipping_courier: resiModal.shipping_courier,
      });
      toast.success("Nomor resi disimpan & pesanan ditandai dikirim!");
      setResiModal({
        open: false,
        order: null,
        tracking_number: "",
        shipping_courier: "jne",
        saving: false,
      });
      load();
    } catch (err) {
      toast.error(err.message || "Gagal menyimpan nomor resi.");
      setResiModal((m) => ({ ...m, saving: false }));
    }
  };

  const updateStatus = async (order, status) => {
    if (status === "shipped" && !order.tracking_number) {
      openResiModal(order);
      return;
    }
    try {
      await patch(API_ENDPOINTS.ORDERS.STATUS(order.id), { status });
      toast.success("Status pesanan diperbarui");
      load();
    } catch (err) {
      toast.error(err.message || "Gagal memperbarui status pesanan");
    }
  };

  const handleGenerateAwb = async (order) => {
    setGeneratingId(order.id);
    try {
      const res = await post(API_ENDPOINTS.ORDERS.GENERATE_AWB(order.id));
      toast.success(
        res.message || `Resi otomatis berhasil dibuat: ${res.data?.tracking_number || ""}`,
      );
      load();
    } catch (err) {
      toast.error(err.message || "Gagal membuat resi otomatis.");
    } finally {
      setGeneratingId(null);
    }
  };

  const handlePrintLabel = async (order) => {
    setPrintingId(order.id);
    try {
      const res = await get(API_ENDPOINTS.ORDERS.LABEL(order.id));
      const labelPath = res.data?.shipping_label_url;
      if (!labelPath) {
        return toast.error("URL label pengiriman tidak ditemukan.");
      }
      const base = API_CONFIG.ASSET_URL.replace(/\/+$/, "");
      const fullUrl = /^https?:\/\//i.test(labelPath)
        ? labelPath
        : `${base}/${labelPath.replace(/^\/+/, "")}`;
      window.open(fullUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error(err.message || "Gagal membuka label pengiriman.");
    } finally {
      setPrintingId(null);
    }
  };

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
      if (res.data?.delivered) load();
    } catch (err) {
      setTrackError(
        err.message || "Resi belum ditemukan di sistem kurir / gagal melacak.",
      );
    } finally {
      setTrackLoading(false);
    }
  };

  const copyResi = (resi) => {
    navigator.clipboard?.writeText(resi);
    toast.success("Nomor resi disalin");
  };

  return (
    <DashboardLayout
      role="store"
      title="Pesanan Masuk"
      subtitle="Kelola pengiriman, buat resi otomatis, cetak label, dan pantau status paket"
    >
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
                  ? "bg-primary-600 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-900"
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
            placeholder="Cari nomor order atau nama pembeli..."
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
        <div className="card p-10 text-center text-sm text-gray-500">
          Belum ada pesanan masuk.
        </div>
      ) : (
        <>
          <div className="space-y-4">
            {orders.map((o) => {
              const payBadge =
                paymentStatusBadge[o.payment_status] ||
                paymentStatusBadge.unpaid;
              return (
                <div key={o.id} className="card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-gray-50/70 px-5 py-3">
                    <div>
                      <p className="font-bold text-gray-900">{o.order_number}</p>
                      <p className="text-xs text-gray-500">
                        {o.buyer_name} • {formatDate(o.order_date)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {o.payment_status && (
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${payBadge.cls}`}
                        >
                          {payBadge.label}
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          statusColors[o.status] || "bg-gray-100 text-gray-700"
                        }`}
                      >
                        {statusLabels[o.status] || o.status}
                      </span>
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
                      <div className="flex items-center justify-between py-2.5 text-xs">
                        <span className="font-medium text-gray-600">
                          <strong className="text-gray-900">
                            {o.total_qty || o.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)}
                          </strong>{" "}
                          produk
                        </span>
                        <span className="text-gray-600">
                          Total Pesanan:{" "}
                          <strong className="price-text text-sm font-extrabold text-primary-600">
                            {formatCurrency(o.total_amount)}
                          </strong>
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                    <div className="space-y-1.5 text-sm">
                      <p className="text-gray-700">
                        <span className="font-semibold uppercase">
                          {o.payment_type}
                        </span>
                        {o.shipping_cod ? " (COD)" : ""}
                        {o.shipping_courier && (
                          <span className="ml-2 text-xs text-gray-500">
                            • {String(o.shipping_courier).toUpperCase()}{" "}
                            {o.shipping_service} (Ongkir{" "}
                            {formatCurrency(o.shipping_cost)})
                          </span>
                        )}
                      </p>

                      {o.tracking_number ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
                            <Truck size={13} /> Resi:{" "}
                            <span className="font-mono">{o.tracking_number}</span>
                          </span>
                          {o.komerce_order_no && (
                            <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Auto • {o.komerce_order_no}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => copyResi(o.tracking_number)}
                            className="text-xs text-gray-500 hover:text-primary-600"
                            title="Salin resi"
                          >
                            <Copy size={13} />
                          </button>
                        </div>
                      ) : (
                        !["cancelled", "completed"].includes(o.status) &&
                        (o.komerce_order_no ? (
                          <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                            Order Komerce{" "}
                            <span className="font-mono">{o.komerce_order_no}</span>{" "}
                            • Menunggu nomor resi (AWB) dari ekspedisi
                          </span>
                        ) : (
                          <p className="text-xs text-amber-600">
                            {o.payment_status === "paid" || o.payment_type === "cod"
                              ? "Resi belum dibuat — klik Generate Resi Otomatis"
                              : "Menunggu pembayaran untuk pembuatan resi otomatis"}
                          </p>
                        ))
                      )}

                      {o.payment_type === "cod" &&
                        o.payment_status !== "paid" &&
                        ["delivered", "completed"].includes(o.status) && (
                          <p className="text-xs font-medium text-amber-700">
                            Menunggu dana COD masuk ke Dashboard Komerce (belum lunas).
                          </p>
                        )}

                      {o.seller_payout_status === "released" && (
                        <p className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-emerald-600">
                          <CheckCircle2 size={13} />
                          <span>
                            Dana bersih cair:{" "}
                            <strong>
                              {formatCurrency(
                                Number(o.seller_net_payout) > 0
                                  ? o.seller_net_payout
                                  : o.product_total,
                              )}
                            </strong>
                            {Number(o.platform_fee_amount) > 0
                              ? ` (Fee Platform ${o.platform_fee_percent || 5}%: -${formatCurrency(o.platform_fee_amount)})`
                              : ""}
                          </span>
                        </p>
                      )}

                      {o.status === "returned" && (
                        <p className="text-xs font-semibold text-rose-600">
                          Barang Return/RTS
                          {Number(o.return_shipping_cost) > 0
                            ? ` • Biaya return dibebankan ke saldo seller: -${formatCurrency(o.return_shipping_cost)}`
                            : ""}
                          {o.return_reason ? ` (${o.return_reason})` : ""}
                        </p>
                      )}

                      {Boolean(o.return_requested) && o.status !== "returned" && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-800">
                          <span className="font-semibold">
                            Pembeli ajukan retur: {o.return_reason || "-"}
                          </span>
                          {o.return_unboxing_video && (
                            <a
                              href={assetUrl(o.return_unboxing_video)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-rose-700 underline"
                            >
                              <Video size={11} /> Lihat Video Unboxing
                            </a>
                          )}
                        </div>
                      )}

                      {o.escrow_status === "held_return" && (
                        <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800">
                          <strong>Saldo Tertahan (Escrow Retur):</strong> Dana belum
                          cair ke pembeli maupun penjual. Klik{" "}
                          <strong>Paket Retur Diterima</strong> jika tidak banding,
                          atau klik <strong>Ajukan Banding</strong> jika ada sengketa.
                        </p>
                      )}

                      {o.escrow_status === "held_dispute" && (
                        <p className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-800">
                          <strong>Saldo Tertahan (Proses Sengketa):</strong> Dana
                          tetap ditahan selama proses banding sampai ada keputusan
                          ACC / Tolak dari Admin.
                        </p>
                      )}

                      {o.appeal_status && o.appeal_status !== "none" && (
                        <p
                          className={`text-xs font-semibold ${
                            o.appeal_status === "approved"
                              ? "text-emerald-700"
                              : o.appeal_status === "rejected"
                                ? "text-red-600"
                                : "text-amber-700"
                          }`}
                        >
                          {o.appeal_status === "pending" &&
                            "Banding penjual sudah diajukan — menunggu keputusan ACC / Tolak Admin."}
                          {o.appeal_status === "approved" &&
                            `Banding Di-ACC Admin${o.appeal_admin_note ? `: ${o.appeal_admin_note}` : ""}`}
                          {o.appeal_status === "rejected" &&
                            `Banding Ditolak Admin${o.appeal_admin_note ? `: ${o.appeal_admin_note}` : ""}`}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <p className="text-xs text-gray-500">Total Order</p>
                      <p className="text-lg font-extrabold text-primary-600">
                        {formatCurrency(o.total_amount)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 bg-gray-50/40 px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDetail(o.id)}
                        className="btn-secondary !py-1.5 text-xs"
                      >
                        <Eye size={14} /> Detail
                      </button>

                      {["pending", "processing"].includes(o.status) &&
                        !o.tracking_number &&
                        (o.payment_status === "paid" || o.payment_type === "cod") &&
                        String(o.shipping_courier || "").toUpperCase() !== "COD" && (
                          <button
                            type="button"
                            disabled={generatingId === o.id}
                            onClick={() => handleGenerateAwb(o)}
                            className="btn-primary !py-1.5 text-xs"
                          >
                            {generatingId === o.id ? (
                              <>
                                <Loader2 className="animate-spin" size={13} />{" "}
                                {o.komerce_order_no
                                  ? "Menyinkronkan..."
                                  : "Membuat Resi..."}
                              </>
                            ) : (
                              <>
                                <Sparkles size={13} />{" "}
                                {o.komerce_order_no
                                  ? "Sinkronkan Resi"
                                  : "Generate Resi Otomatis"}
                              </>
                            )}
                          </button>
                        )}

                      {["pending", "processing"].includes(o.status) &&
                        (o.shipping_label_url ||
                          (o.komerce_order_no && o.tracking_number)) && (
                        <button
                          type="button"
                          disabled={printingId === o.id}
                          onClick={() => handlePrintLabel(o)}
                          className="btn-primary !bg-emerald-600 hover:!bg-emerald-700 !py-1.5 text-xs"
                        >
                          {printingId === o.id ? (
                            <>
                              <Loader2 className="animate-spin" size={13} /> Membuka Label...
                            </>
                          ) : (
                            <>
                              <Printer size={13} /> Cetak Label
                            </>
                          )}
                        </button>
                      )}

                      {["pending", "processing"].includes(o.status) && (
                        <button
                          type="button"
                          onClick={() => openResiModal(o)}
                          className="btn-secondary !py-1.5 text-xs"
                        >
                          <Send size={13} />
                          {o.tracking_number ? "Ubah Resi" : "Input Manual"}
                        </button>
                      )}

                      {o.tracking_number && (
                        <button
                          type="button"
                          onClick={() => openTracking(o)}
                          className="btn-secondary !py-1.5 text-xs text-indigo-700"
                        >
                          <Search size={13} /> Lacak Resi
                        </button>
                      )}

                      {Boolean(o.return_requested) &&
                        o.status !== "returned" &&
                        o.appeal_status !== "pending" && (
                          <button
                            type="button"
                            disabled={confirmingReturnId === o.id}
                            onClick={() => handleConfirmReturnReceived(o)}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                          >
                            {confirmingReturnId === o.id ? (
                              <Loader2 className="animate-spin" size={13} />
                            ) : (
                              <CheckCircle2 size={13} />
                            )}
                            Paket Retur Diterima
                          </button>
                        )}

                      {(Boolean(o.return_requested) || o.status === "returned") &&
                        !["pending", "approved"].includes(o.appeal_status) && (
                          <button
                            type="button"
                            onClick={() =>
                              setAppealModal({
                                open: true,
                                order: o,
                                reason: "",
                                resi_photo: "",
                                item_photo: "",
                                packing_video: "",
                                uploading: {
                                  resi: false,
                                  item: false,
                                  video: false,
                                },
                                submitting: false,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                          >
                            <ShieldAlert size={13} /> Ajukan Banding
                          </button>
                        )}
                    </div>

                    <select
                      className="input-field !w-auto !py-1.5 text-xs font-semibold"
                      value={o.status}
                      onChange={(e) => updateStatus(o, e.target.value)}
                    >
                      {getAllowedStatuses(o.status).map((st) => (
                        <option key={st} value={st}>
                          {statusLabels[st] || st}
                        </option>
                      ))}
                    </select>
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

      {/* MODAL INPUT / EDIT RESI */}
      <Modal
        open={resiModal.open}
        onClose={() => setResiModal((m) => ({ ...m, open: false }))}
        title={`Input Resi — ${resiModal.order?.order_number || ""}`}
        size="sm"
      >
        <form onSubmit={handleSaveResi} className="space-y-4">
          <div className="rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
            <p className="font-semibold text-gray-900">
              Penerima: {resiModal.order?.recipient_name} (
              {resiModal.order?.recipient_phone})
            </p>
            <p className="mt-1">{resiModal.order?.shipping_address}</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Kurir Pengiriman *
            </label>
            <select
              className="input-field"
              value={resiModal.shipping_courier}
              onChange={(e) =>
                setResiModal((m) => ({ ...m, shipping_courier: e.target.value }))
              }
            >
              {COURIERS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-600">
              Nomor Resi (AWB) *
            </label>
            <input
              className="input-field font-mono"
              placeholder="Contoh: JP1234567890"
              required
              value={resiModal.tracking_number}
              onChange={(e) =>
                setResiModal((m) => ({ ...m, tracking_number: e.target.value }))
              }
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setResiModal((m) => ({ ...m, open: false }))}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={resiModal.saving}
              className="btn-primary"
            >
              {resiModal.saving ? (
                <>
                  <Loader2 className="animate-spin" size={15} /> Menyimpan...
                </>
              ) : (
                "Simpan Resi & Kirim"
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* MODAL DETAIL PESANAN */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Detail Pesanan ${selectedOrder?.order_number || ""}`}
        size="md"
      >
        {detailLoading || !selectedOrder ? (
          <div className="flex items-center justify-center py-10 text-sm text-gray-500">
            <Loader2 className="mr-2 animate-spin text-primary-600" size={18} />
            Memuat detail...
          </div>
        ) : (
          <div className="space-y-4 text-sm">
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase text-gray-500">
                <Package size={14} className="text-primary-600" /> Item Pesanan
              </h4>
              <div className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                {(selectedOrder.items || []).map((it) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-3 p-3"
                  >
                    <div>
                      <p className="font-semibold text-gray-900">
                        {it.product_name}
                      </p>
                      <p className="text-xs text-gray-500">
                        {[it.model, it.variant_name].filter(Boolean).join(" • ")}{" "}
                        • {it.quantity} x {formatCurrency(it.price)}
                      </p>
                    </div>
                    <span className="font-bold">
                      {formatCurrency(
                        (parseFloat(it.price) || 0) * (it.quantity || 1),
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl border border-gray-100 p-3.5 text-xs">
              <p className="flex items-center gap-1.5 font-bold uppercase text-gray-500">
                <MapPin size={13} className="text-primary-600" /> Alamat Pengiriman
              </p>
              <p className="font-semibold text-gray-900">
                {selectedOrder.recipient_name} ({selectedOrder.recipient_phone})
              </p>
              <p className="text-gray-700">
                {selectedOrder.shipping_address}
                {selectedOrder.destination_label
                  ? `, ${selectedOrder.destination_label}`
                  : ""}
              </p>
              {selectedOrder.notes && (
                <p className="text-gray-500">Catatan: {selectedOrder.notes}</p>
              )}
              <div className="mt-2.5 border-t border-gray-100 pt-2.5 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  Informasi Pembayaran
                </p>
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal Pesanan</span>
                  <span className="font-medium text-gray-900">
                    {formatCurrency(selectedOrder.product_total)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">
                    Subtotal Ongkos Kirim ({String(selectedOrder.shipping_courier || "-").toUpperCase()}{" "}
                    {selectedOrder.shipping_service || ""})
                  </span>
                  <span className="font-medium text-gray-900">
                    {formatCurrency(selectedOrder.shipping_cost)}
                  </span>
                </div>
                <div className="flex justify-between text-rose-600">
                  <span>
                    Biaya Platform ({selectedOrder.platform_fee_percent || 5}%)
                  </span>
                  <span>
                    -
                    {formatCurrency(
                      Number(selectedOrder.platform_fee_amount) > 0
                        ? selectedOrder.platform_fee_amount
                        : Math.round(
                            (parseFloat(selectedOrder.product_total) || 0) *
                              ((parseFloat(selectedOrder.platform_fee_percent) || 5) /
                                100),
                          ),
                    )}
                  </span>
                </div>
                <div className="flex justify-between border-t border-dashed border-gray-200 pt-1.5 font-bold text-emerald-700">
                  <span>Estimasi / Penghasilan Bersih Penjual</span>
                  <span>
                    {formatCurrency(
                      Number(selectedOrder.seller_net_payout) > 0
                        ? selectedOrder.seller_net_payout
                        : Math.max(
                            0,
                            (parseFloat(selectedOrder.product_total) || 0) -
                              Math.round(
                                (parseFloat(selectedOrder.product_total) || 0) *
                                  ((parseFloat(selectedOrder.platform_fee_percent) || 5) /
                                    100),
                              ),
                          ),
                    )}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-primary-600">
                  <span>Total Dibayar Pembeli</span>
                  <span>{formatCurrency(selectedOrder.total_amount)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* MODAL TRACKING LIVE */}
      <Modal
        open={trackOpen}
        onClose={() => setTrackOpen(false)}
        title={`Lacak Pengiriman ${trackData?.tracking_number || ""}`}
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

      {/* MODAL AJUKAN BANDING PENJUAL */}
      <Modal
        open={appealModal.open}
        onClose={() => setAppealModal((m) => ({ ...m, open: false }))}
        title={`Ajukan Banding Retur — ${appealModal.order?.order_number || ""}`}
        size="md"
      >
        <form onSubmit={handleSubmitAppeal} className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Lengkapi seluruh bukti wajib di bawah agar Admin dapat memutuskan
            banding Anda (<strong>ACC / Tolak</strong>).
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3">
              <label className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-gray-700">
                <Camera size={13} className="text-primary-600" />
                1. Foto Resi Saat Barang Diterima *
              </label>
              <input
                type="file"
                accept="image/*"
                disabled={appealModal.uploading.resi}
                onChange={(e) =>
                  handleUploadAppealMedia("resi", e.target.files?.[0])
                }
                className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-primary-600 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-white"
              />
              {appealModal.uploading.resi && (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-primary-600">
                  <Loader2 className="animate-spin" size={12} /> Mengupload...
                </p>
              )}
              {appealModal.resi_photo && (
                <img
                  src={assetUrl(appealModal.resi_photo)}
                  alt="Foto Resi"
                  className="mt-2 h-28 w-full rounded-lg border border-gray-200 object-cover"
                />
              )}
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3">
              <label className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-gray-700">
                <Camera size={13} className="text-primary-600" />
                2. Foto Barang yang Dikembalikan *
              </label>
              <input
                type="file"
                accept="image/*"
                disabled={appealModal.uploading.item}
                onChange={(e) =>
                  handleUploadAppealMedia("item", e.target.files?.[0])
                }
                className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-primary-600 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-white"
              />
              {appealModal.uploading.item && (
                <p className="mt-1.5 flex items-center gap-1 text-[11px] text-primary-600">
                  <Loader2 className="animate-spin" size={12} /> Mengupload...
                </p>
              )}
              {appealModal.item_photo && (
                <img
                  src={assetUrl(appealModal.item_photo)}
                  alt="Foto Barang Retur"
                  className="mt-2 h-28 w-full rounded-lg border border-gray-200 object-cover"
                />
              )}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-gray-50/70 p-3">
            <label className="mb-1.5 flex items-center gap-1 text-xs font-semibold text-gray-700">
              <Video size={13} className="text-primary-600" />
              3. Video Packing Saat Pengiriman * (MP4 / WebM / MOV, maks 50MB)
            </label>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              disabled={appealModal.uploading.video}
              onChange={(e) =>
                handleUploadAppealMedia("video", e.target.files?.[0])
              }
              className="block w-full text-xs text-gray-600 file:mr-2 file:rounded-lg file:border-0 file:bg-primary-600 file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-white"
            />
            {appealModal.uploading.video && (
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-primary-600">
                <Loader2 className="animate-spin" size={12} /> Mengupload video packing...
              </p>
            )}
            {appealModal.packing_video && (
              <video
                src={assetUrl(appealModal.packing_video)}
                controls
                className="mt-2 max-h-44 w-full rounded-lg border border-gray-200 bg-black"
              />
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Penjelasan / Kronologi Banding *
            </label>
            <textarea
              rows={3}
              required
              className="input-field"
              placeholder="Jelaskan kondisi barang saat dipacking dan ketidaksesuaian barang yang dikembalikan..."
              value={appealModal.reason}
              onChange={(e) =>
                setAppealModal((m) => ({ ...m, reason: e.target.value }))
              }
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setAppealModal((m) => ({ ...m, open: false }))}
              className="btn-secondary"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                appealModal.submitting ||
                appealModal.uploading.resi ||
                appealModal.uploading.item ||
                appealModal.uploading.video
              }
              className="btn-primary !bg-amber-600 hover:!bg-amber-700"
            >
              {appealModal.submitting ? (
                <>
                  <Loader2 className="animate-spin" size={14} /> Mengirim...
                </>
              ) : (
                "Kirim Banding ke Admin"
              )}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
