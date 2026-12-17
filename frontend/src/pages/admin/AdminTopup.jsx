import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { get, patch } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { formatCurrency, formatDate, assetUrl } from "../../utils/api";
import DashboardLayout from "../../components/layout/DashboardLayout";
import PaymentMethodManager from "../../components/admin/PaymentMethodManager";
import Pagination from "../../components/ui/Pagination";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

export default function AdminTopup() {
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
    <DashboardLayout title="Client Request Topup & Penarikan">
      <div className="space-y-8">
        <PaymentMethodManager />

        <div>
          <h3 className="mb-4 font-semibold">
            Permintaan Penarikan Saldo Seller (Pending)
          </h3>
          {loading ? (
            <LoadingSpinner />
          ) : withdrawals.length === 0 ? (
            <p className="rounded-xl bg-gray-50 p-6 text-center text-gray-500">
              Tidak ada permintaan penarikan saldo pending
            </p>
          ) : (
            <div className="space-y-4">
              {withdrawals.map((w) => (
                <div key={w.id} className="card p-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="font-semibold">
                        {w.store_name || w.user_name} (@{w.username})
                      </p>
                      <p className="text-lg font-bold text-primary-600">
                        {formatCurrency(w.amount)}
                      </p>
                      <p className="text-sm font-medium text-gray-700">
                        {w.bank_name} • {w.bank_account_number} (a.n.{" "}
                        {w.bank_account_name})
                      </p>
                      <p className="text-xs text-gray-500">
                        {formatDate(w.created_at)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleWithdrawAction(w.id, "approved")}
                        className="btn-primary !py-2"
                      >
                        Setujui (Sudah Transfer)
                      </button>
                      <button
                        onClick={() => handleWithdrawAction(w.id, "rejected")}
                        className="btn-secondary !py-2 text-red-600"
                      >
                        Tolak &amp; Refund
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="mb-4 font-semibold">Permintaan Topup Pending</h3>
          {loading ? (
            <LoadingSpinner />
          ) : topups.length === 0 ? (
            <p className="rounded-xl bg-gray-50 p-6 text-center text-gray-500">
              Tidak ada permintaan topup pending
            </p>
          ) : (
            <>
              <div className="space-y-4">
                {topups.map((t) => (
                  <div key={t.id} className="card p-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold">
                          {t.user_name} (@{t.username})
                        </p>
                        <p className="text-lg font-bold text-primary-600">
                          {formatCurrency(t.amount)}
                        </p>
                        <p className="text-xs text-gray-500">
                          {formatDate(t.created_at)}
                        </p>
                      </div>
                      {t.proof_image && (
                        <img
                          src={assetUrl(t.proof_image)}
                          alt="Bukti"
                          className="h-24 rounded-xl object-cover"
                        />
                      )}
                      <div className="flex gap-2">
                        <button
                          onClick={() => handleAction(t.id, "approved")}
                          className="btn-primary !py-2"
                        >
                          Setujui
                        </button>
                        <button
                          onClick={() => handleAction(t.id, "rejected")}
                          className="btn-secondary !py-2 text-red-600"
                        >
                          Tolak
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
