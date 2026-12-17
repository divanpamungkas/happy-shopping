import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ArrowDownToLine, Wallet, Landmark, Check, X } from "lucide-react";
import { get, patch } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { formatCurrency, formatDate, assetUrl } from "../../utils/api";
import DashboardLayout from "../../components/layout/DashboardLayout";
import PaymentMethodManager from "../../components/admin/PaymentMethodManager";
import Pagination from "../../components/ui/Pagination";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

export default function AdminTopup() {
  const [tab, setTab] = useState("withdrawals");
  const [topups, setTopups] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const load = () => {
    setLoading(true);
    Promise.all([
      get(API_ENDPOINTS.ADMIN.TOPUP, { page, limit: 10, status: "pending" }),
      get(API_ENDPOINTS.ADMIN.WITHDRAWALS, {
        page: 1,
        limit: 20,
        status: "pending",
      }),
    ])
      .then(([topupRes, wdRes]) => {
        setTopups(topupRes.data || []);
        setTotalPages(topupRes.pagination?.totalPages || 1);
        setWithdrawals(wdRes.data || []);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
  }, [page]);

  const handleAction = async (id, status) => {
    try {
      await patch(API_ENDPOINTS.ADMIN.TOPUP_ACTION(id), { status });
      toast.success(status === "approved" ? "Topup disetujui" : "Topup ditolak");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleWithdrawAction = async (id, status) => {
    try {
      const res = await patch(API_ENDPOINTS.ADMIN.WITHDRAWAL_ACTION(id), {
        status,
      });
      toast.success(
        res.message ||
          (status === "approved" ? "Penarikan disetujui" : "Penarikan ditolak"),
      );
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      title="Topup & Penarikan"
      subtitle="Verifikasi permintaan penarikan saldo seller, topup manual, dan rekening admin"
    >
      {/* Tabs */}
      <div className="mb-5 flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {[
          {
            key: "withdrawals",
            label: "Penarikan Saldo Seller",
            icon: ArrowDownToLine,
            count: withdrawals.length,
          },
          {
            key: "topups",
            label: "Permintaan Topup",
            icon: Wallet,
            count: topups.length,
          },
          {
            key: "methods",
            label: "Rekening Pembayaran Admin",
            icon: Landmark,
            count: null,
          },
        ].map(({ key, label, icon: Icon, count }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === key
                ? "bg-primary-600 text-white"
                : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-50"
            }`}
          >
            <Icon size={15} />
            <span>{label}</span>
            {count !== null && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === key
                    ? "bg-white/20 text-white"
                    : count > 0
                      ? "bg-amber-100 text-amber-800"
                      : "bg-gray-100 text-gray-500"
                }`}
              >
                {count}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "withdrawals" && (
        <div>
          {loading ? (
            <LoadingSpinner />
          ) : withdrawals.length === 0 ? (
            <div className="rounded-xl border border-gray-200/80 bg-white p-12 text-center text-sm text-gray-400 shadow-sm">
              Tidak ada permintaan penarikan saldo seller yang pending.
            </div>
          ) : (
            <div className="space-y-3">
              {withdrawals.map((w) => (
                <div
                  key={w.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-gray-900">
                        {w.store_name || w.user_name}
                      </p>
                      <span className="text-xs text-gray-400">@{w.username}</span>
                    </div>
                    <p className="price-text mt-1 text-xl font-extrabold text-primary-700">
                      {formatCurrency(w.amount)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-gray-700">
                      {w.bank_name} •{" "}
                      <span className="font-mono">{w.bank_account_number}</span>{" "}
                      (a.n. {w.bank_account_name})
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-400">
                      {formatDate(w.created_at)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleWithdrawAction(w.id, "approved")}
                      className="btn-primary !py-2 text-xs"
                    >
                      <Check size={14} /> Setujui (Sudah Transfer)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleWithdrawAction(w.id, "rejected")}
                      className="btn-secondary !border-red-200 !py-2 text-xs !text-red-600 hover:!bg-red-50"
                    >
                      <X size={14} /> Tolak &amp; Refund
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "topups" && (
        <div>
          {loading ? (
            <LoadingSpinner />
          ) : topups.length === 0 ? (
            <div className="rounded-xl border border-gray-200/80 bg-white p-12 text-center text-sm text-gray-400 shadow-sm">
              Tidak ada permintaan topup manual yang pending.
            </div>
          ) : (
            <>
              <div className="space-y-3">
                {topups.map((t) => (
                  <div
                    key={t.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm"
                  >
                    <div className="flex items-center gap-4">
                      {t.proof_image && (
                        <a
                          href={assetUrl(t.proof_image)}
                          target="_blank"
                          rel="noreferrer"
                          className="h-20 w-20 shrink-0 overflow-hidden rounded-lg border border-gray-200"
                        >
                          <img
                            src={assetUrl(t.proof_image)}
                            alt="Bukti Transfer"
                            className="h-full w-full object-cover"
                          />
                        </a>
                      )}
                      <div>
                        <p className="font-bold text-gray-900">
                          {t.user_name}{" "}
                          <span className="text-xs font-normal text-gray-400">
                            @{t.username}
                          </span>
                        </p>
                        <p className="price-text mt-1 text-xl font-extrabold text-primary-700">
                          {formatCurrency(t.amount)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-gray-400">
                          {formatDate(t.created_at)}
                        </p>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleAction(t.id, "approved")}
                        className="btn-primary !py-2 text-xs"
                      >
                        <Check size={14} /> Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAction(t.id, "rejected")}
                        className="btn-secondary !border-red-200 !py-2 text-xs !text-red-600 hover:!bg-red-50"
                      >
                        <X size={14} /> Tolak
                      </button>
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
        </div>
      )}

      {tab === "methods" && <PaymentMethodManager />}
    </DashboardLayout>
  );
}
