import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  XCircle,
  RefreshCw,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { get } from "../utils/request";
import { API_ENDPOINTS } from "../utils/endpoints";
import { formatCurrency } from "../utils/api";
import Navbar from "../components/layout/Navbar";
import Footer from "../components/layout/Footer";

export default function PaymentReturn() {
  const [searchParams] = useSearchParams();
  const invoice = searchParams.get("invoice") || "";
  const stateParam = searchParams.get("state") || "";
  const [loading, setLoading] = useState(!!invoice);
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState("");

  const checkStatus = async () => {
    if (!invoice) return;
    setLoading(true);
    setError("");
    try {
      const res = await get(API_ENDPOINTS.PAYMENTS.DOKU_STATUS(invoice));
      setPayment(res.data || null);
    } catch (err) {
      setError(err.message || "Gagal mengecek status pembayaran.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    checkStatus();
  }, [invoice]);

  const status = payment?.status || (stateParam === "cancel" ? "failed" : "pending");

  return (
    <div className="flex min-h-screen flex-col bg-gray-50">
      <Navbar />
      <main className="mx-auto flex w-full max-w-lg flex-1 items-center justify-center px-4 py-12">
        <div className="card w-full p-8 text-center">
          {loading ? (
            <div className="space-y-3 py-6">
              <RefreshCw
                size={40}
                className="mx-auto animate-spin text-primary-600"
              />
              <h1 className="text-lg font-bold text-gray-900">
                Memverifikasi Pembayaran...
              </h1>
              <p className="text-sm text-gray-500">
                Sedang mengecek status transaksi {invoice} ke DOKU.
              </p>
            </div>
          ) : (
            <>
              {status === "paid" ? (
                <CheckCircle2 size={56} className="mx-auto text-emerald-500" />
              ) : status === "failed" || status === "expired" ? (
                <XCircle size={56} className="mx-auto text-red-500" />
              ) : (
                <Clock size={56} className="mx-auto text-amber-500" />
              )}

              <h1 className="mt-4 text-xl font-bold text-gray-900">
                {status === "paid"
                  ? "Pembayaran Berhasil!"
                  : status === "failed"
                    ? "Pembayaran Gagal / Dibatalkan"
                    : status === "expired"
                      ? "Pembayaran Kedaluwarsa"
                      : "Menunggu Pembayaran"}
              </h1>

              <p className="mt-1 text-sm text-gray-500">
                {status === "paid"
                  ? "Terima kasih! Pesanan Anda sedang diproses oleh penjual."
                  : status === "failed" || status === "expired"
                    ? "Transaksi tidak selesai. Silakan cek pesanan atau buat pesanan baru."
                    : "Selesaikan pembayaran Anda, lalu klik Cek Status untuk memperbarui."}
              </p>

              {error && (
                <p className="mt-3 rounded-xl bg-red-50 p-2.5 text-xs text-red-600">
                  {error}
                </p>
              )}

              {(invoice || payment) && (
                <div className="mt-5 space-y-2 rounded-2xl bg-gray-50 p-4 text-left text-sm">
                  {invoice && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Invoice</span>
                      <span className="font-mono font-semibold text-gray-900">
                        {invoice}
                      </span>
                    </div>
                  )}
                  {payment?.amount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Nominal</span>
                      <span className="font-bold text-primary-600">
                        {formatCurrency(payment.amount)}
                      </span>
                    </div>
                  )}
                  {payment?.channel && (
                    <div className="flex justify-between">
                      <span className="text-gray-500">Channel</span>
                      <span className="font-semibold text-gray-900">
                        {payment.channel}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-gray-500">Status</span>
                    <span className="font-bold uppercase text-gray-900">
                      {status}
                    </span>
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-col gap-2.5">
                {status === "pending" && payment?.payment_url && (
                  <a
                    href={payment.payment_url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn-primary w-full"
                  >
                    <ExternalLink size={16} /> Lanjutkan Pembayaran
                  </a>
                )}
                {invoice && status !== "paid" && (
                  <button
                    type="button"
                    onClick={checkStatus}
                    className="btn-secondary w-full"
                  >
                    <RefreshCw size={15} /> Cek Status Ulang
                  </button>
                )}
                <Link to="/buyer/orders" className="btn-primary w-full">
                  Lihat Pesanan Saya <ArrowRight size={16} />
                </Link>
              </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
