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
} from "lucide-react";
import { get, patch, post } from "../../utils/request";
import { API_CONFIG, API_ENDPOINTS } from "../../utils/endpoints";
import { formatCurrency, formatDate } from "../../utils/api";
import useDebounce from "../../hooks/useDebounce";
import DashboardLayout from "../../components/layout/DashboardLayout";
import Pagination from "../../components/ui/Pagination";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import Modal from "../../components/ui/Modal";

const COURIERS = [
  { value: "jne", label: "JNE" },
  { value: "jnt", label: "J&T Express" },
  { value: "sicepat", label: "SiCepat" },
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

                  <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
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
                        !["cancelled", "completed"].includes(o.status) && (
                          <p className="text-xs text-amber-600">
                            {o.payment_status === "paid" || o.payment_type === "cod"
                              ? "Resi belum dibuat — klik Generate Resi Otomatis"
                              : "Menunggu pembayaran untuk pembuatan resi otomatis"}
                          </p>
                        )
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

                      {!["cancelled", "completed", "delivered"].includes(
                        o.status,
                      ) &&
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
                                <Loader2 className="animate-spin" size={13} /> Membuat Resi...
                              </>
                            ) : (
                              <>
                                <Sparkles size={13} /> Generate Resi Otomatis
                              </>
                            )}
                          </button>
                        )}

                      {(o.shipping_label_url || o.komerce_order_no) && (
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

                      {!["cancelled", "completed", "delivered"].includes(
                        o.status,
                      ) && (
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
              <div className="mt-2 border-t pt-2 space-y-1">
                <div className="flex justify-between">
                  <span className="text-gray-500">Subtotal Produk</span>
                  <span>{formatCurrency(selectedOrder.product_total)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500">
                    Ongkir ({String(selectedOrder.shipping_courier || "-").toUpperCase()}{" "}
                    {selectedOrder.shipping_service || ""})
                  </span>
                  <span>{formatCurrency(selectedOrder.shipping_cost)}</span>
                </div>
                <div className="flex justify-between font-bold text-primary-600">
                  <span>Total</span>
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
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold ${
                  trackData.delivered
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-indigo-100 text-indigo-800"
                }`}
              >
                {trackData.status}
              </span>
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
    </DashboardLayout>
  );
}
