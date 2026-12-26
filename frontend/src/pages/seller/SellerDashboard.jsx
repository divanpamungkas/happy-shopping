import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  DollarSign,
  ShoppingCart,
  Package,
  Wallet,
  Landmark,
  KeyRound,
  ArrowDownToLine,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  Plus,
  ArrowUpRight,
  BarChart3,
} from "lucide-react";
import { get, post, put } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { formatCurrency, formatDate } from "../../utils/api";
import { useAuth } from "../../context/AuthContext";
import DashboardLayout from "../../components/layout/DashboardLayout";
import LoadingSpinner from "../../components/ui/LoadingSpinner";
import BrandLogo from "../../components/ui/BrandLogo";

const BANKS = [
  "BCA",
  "Mandiri",
  "BNI",
  "BRI",
  "BSI (Bank Syariah Indonesia)",
  "CIMB Niaga",
  "Permata",
  "Danamon",
  "BTN",
  "SeaBank",
  "Bank Jago",
  "OCBC NISP",
  "Maybank",
  "Bank BJB",
  "Lainnya",
];

const withdrawStatusBadge = {
  pending: {
    label: "Menunggu Admin",
    cls: "bg-amber-50 text-amber-700 border border-amber-200",
  },
  approved: {
    label: "Disetujui",
    cls: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  },
  rejected: {
    label: "Ditolak",
    cls: "bg-red-50 text-red-700 border border-red-200",
  },
};

export default function SellerDashboard() {
  const { refreshProfile } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("withdraw");

  const [bankForm, setBankForm] = useState({
    bank_name: "",
    bank_account_number: "",
    bank_account_name: "",
    pin: "",
  });
  const [savingBank, setSavingBank] = useState(false);

  const [pinForm, setPinForm] = useState({
    old_pin: "",
    password: "",
    pin: "",
    confirm_pin: "",
    usePassword: false,
  });
  const [showPin, setShowPin] = useState(false);
  const [savingPin, setSavingPin] = useState(false);

  const [withdrawForm, setWithdrawForm] = useState({ amount: "", pin: "" });
  const [showWdPin, setShowWdPin] = useState(false);
  const [submittingWd, setSubmittingWd] = useState(false);
  const [withdrawals, setWithdrawals] = useState([]);

  const loadDashboard = useCallback(async () => {
    try {
      const [dashRes, wdRes] = await Promise.all([
        get(API_ENDPOINTS.SELLER.DASHBOARD),
        get(API_ENDPOINTS.SELLER.WITHDRAWALS, { page: 1, limit: 10 }),
      ]);
      const d = dashRes.data;
      setData(d);
      setBankForm((prev) => ({
        ...prev,
        bank_name: d.bank_name || "",
        bank_account_number: d.bank_account_number || "",
        bank_account_name: d.bank_account_name || "",
        pin: "",
      }));
      setWithdrawals(wdRes.data || []);
    } catch (err) {
      toast.error(err.message || "Gagal memuat dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleSaveBank = async (e) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const res = await put(API_ENDPOINTS.SELLER.BANK_ACCOUNT, bankForm);
      toast.success(res.message || "Rekening berhasil disimpan");
      setBankForm((f) => ({ ...f, pin: "" }));
      await loadDashboard();
    } catch (err) {
      toast.error(err.message || "Gagal menyimpan rekening");
    } finally {
      setSavingBank(false);
    }
  };

  const handleSavePin = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(pinForm.pin)) {
      return toast.error("PIN harus 6 digit angka.");
    }
    if (pinForm.pin !== pinForm.confirm_pin) {
      return toast.error("Konfirmasi PIN tidak cocok.");
    }
    setSavingPin(true);
    try {
      const payload = {
        pin: pinForm.pin,
        confirm_pin: pinForm.confirm_pin,
        ...(data?.has_pin
          ? pinForm.usePassword
            ? { password: pinForm.password }
            : { old_pin: pinForm.old_pin }
          : {}),
      };
      const res = await put(API_ENDPOINTS.SELLER.WITHDRAW_PIN, payload);
      toast.success(res.message || "PIN penarikan tersimpan");
      setPinForm({
        old_pin: "",
        password: "",
        pin: "",
        confirm_pin: "",
        usePassword: false,
      });
      await loadDashboard();
    } catch (err) {
      toast.error(err.message || "Gagal menyimpan PIN");
    } finally {
      setSavingPin(false);
    }
  };

  const handleWithdraw = async (e) => {
    e.preventDefault();
    if (!hasBank) {
      setActiveTab("bank");
      return toast.error("Isi nomor rekening terlebih dahulu.");
    }
    if (!data?.has_pin) {
      setActiveTab("pin");
      return toast.error("Buat PIN penarikan 6 digit terlebih dahulu.");
    }
    setSubmittingWd(true);
    try {
      const res = await post(API_ENDPOINTS.SELLER.WITHDRAW, {
        amount: parseFloat(withdrawForm.amount),
        pin: withdrawForm.pin,
      });
      toast.success(
        res.message || "Permintaan penarikan saldo berhasil dikirim!",
      );
      setWithdrawForm({ amount: "", pin: "" });
      await refreshProfile();
      await loadDashboard();
    } catch (err) {
      toast.error(err.message || "Gagal mengajukan penarikan saldo");
    } finally {
      setSubmittingWd(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout role="store" title="Dashboard Toko">
        <LoadingSpinner />
      </DashboardLayout>
    );
  }

  const hasBank = !!(
    data?.bank_name &&
    data?.bank_account_number &&
    data?.bank_account_name
  );
  const hasPin = !!data?.has_pin;
  const maxChartRev = Math.max(
    ...(data?.chart || []).map((c) => Number(c.revenue || 0)),
    1,
  );

  return (
    <DashboardLayout
      role="store"
      title="Dashboard Toko"
      subtitle="Ringkasan performa penjualan, saldo, dan operasional toko Anda"
      actions={
        <Link to="/seller/products" className="btn-primary !px-3 !py-1.5 text-xs">
          <Plus size={14} /> Produk
        </Link>
      }
    >
      {/* Policy & Negative Balance Notice */}
      {(data?.balance || 0) < 0 && (
        <div className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800 sm:text-sm">
          <AlertCircle size={18} className="mt-0.5 shrink-0 text-rose-600" />
          <div>
            <p className="font-bold">
              Saldo Toko Minus ({formatCurrency(data?.balance || 0)})
            </p>
            <p className="mt-0.5 text-xs text-rose-700">
              Terdapat tagihan biaya return/RTS yang dibebankan ke seller. Kekurangan saldo ini akan otomatis terpotong dari pencairan penjualan berikutnya.
            </p>
          </div>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200/80 bg-white px-4 py-2.5 text-xs text-gray-600 shadow-sm">
        <span>
          Ketentuan Seller: <strong>Biaya Platform {data.platform_fee_percent ?? 5}%</strong> dipotong otomatis saat pencairan dana • <strong>Biaya Return / RTS</strong> ditanggung oleh Seller.
        </span>
        {(Number(data.total_platform_fee) > 0 || Number(data.total_return_fees) > 0) && (
          <span className="price-text font-medium text-gray-700">
            Total Fee: {formatCurrency(data.total_platform_fee || 0)}
            {Number(data.total_return_fees) > 0
              ? ` • Total Return: ${formatCurrency(data.total_return_fees)}`
              : ""}
          </span>
        )}
      </div>

      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="rounded-xl border border-primary-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Saldo Seller
            </span>
            <Wallet size={16} className="text-primary-600" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-primary-700 sm:text-2xl">
            {formatCurrency(data.balance)}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Siap dicairkan ke rekening
          </p>
        </div>

        <div className="rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Total Omset
            </span>
            <DollarSign size={16} className="text-gray-400" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {formatCurrency(data.total_revenue)}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Dari seluruh transaksi valid
          </p>
        </div>

        <Link
          to="/seller/orders"
          className="group rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm transition hover:border-gray-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Total Pesanan
            </span>
            <ShoppingCart size={16} className="text-gray-400 group-hover:text-primary-600" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {data.total_orders}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            {data.pending_orders > 0 ? (
              <span className="font-semibold text-amber-700">
                {data.pending_orders} menunggu diproses
              </span>
            ) : (
              "Tidak ada pesanan pending"
            )}
          </p>
        </Link>

        <Link
          to="/seller/products"
          className="group rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm transition hover:border-gray-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Produk Aktif
            </span>
            <Package size={16} className="text-gray-400 group-hover:text-primary-600" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {data.total_products}
          </p>
          <p className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-medium text-primary-600">
            Kelola katalog <ArrowUpRight size={12} />
          </p>
        </Link>
      </div>

      {/* Main 12-Col Workspace */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Left: Finance & Payout Center */}
        <div className="space-y-6 lg:col-span-8">
          <div className="overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-bold text-gray-900 sm:text-base">
                  Keuangan &amp; Pencairan Saldo
                </h2>
                <p className="text-xs text-gray-500">
                  Tarik saldo penjualan, atur rekening tujuan, dan amankan dengan PIN 6 digit.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    hasBank
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {hasBank ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                  {hasBank
                    ? `${data.bank_name} • ${data.bank_account_number}`
                    : "Rekening Belum Diatur"}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                    hasPin
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border border-amber-200 bg-amber-50 text-amber-700"
                  }`}
                >
                  {hasPin ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
                  {hasPin ? "PIN Aktif" : "PIN Belum Diatur"}
                </span>
              </div>
            </div>

            {/* Segmented Tab Nav */}
            <div className="flex gap-1 border-b border-gray-100 bg-gray-50/70 px-5 pt-2">
              {[
                { key: "withdraw", label: "Tarik Saldo", icon: ArrowDownToLine },
                { key: "bank", label: "No. Rekening", icon: Landmark },
                { key: "pin", label: "PIN Penarikan", icon: KeyRound },
              ].map(({ key, label, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-semibold transition sm:text-sm ${
                    activeTab === key
                      ? "border-primary-600 text-primary-700"
                      : "border-transparent text-gray-500 hover:text-gray-900"
                  }`}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>

            <div className="p-5">
              {activeTab === "withdraw" && (
                <div className="grid gap-6 md:grid-cols-2">
                  <form onSubmit={handleWithdraw} className="space-y-4">
                    <div className="rounded-lg border border-gray-200 bg-[#F5F6F8] p-3.5">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                        Saldo Tersedia
                      </p>
                      <p className="price-text mt-1 text-2xl font-extrabold text-gray-900">
                        {formatCurrency(data.balance)}
                      </p>
                      {hasBank ? (
                        <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-gray-200 pt-2 text-xs text-gray-600">
                          <BrandLogo brand={data.bank_name} size="xs" />
                          <span>
                            <strong className="font-mono text-gray-900">
                              {data.bank_account_number}
                            </strong>{" "}
                            (a.n. {data.bank_account_name})
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveTab("bank")}
                          className="mt-2 text-xs font-semibold text-primary-700 underline"
                        >
                          + Lengkapi nomor rekening tujuan
                        </button>
                      )}
                    </div>

                    {!hasPin && (
                      <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
                        <span>Buat PIN 6 digit sebelum menarik saldo.</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab("pin")}
                          className="font-bold underline"
                        >
                          Atur PIN
                        </button>
                      </div>
                    )}

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">
                        Nominal Penarikan (Min. Rp 10.000)
                      </label>
                      <input
                        type="number"
                        min="10000"
                        max={data.balance}
                        className="input-field price-text"
                        placeholder="Contoh: 100000"
                        required
                        value={withdrawForm.amount}
                        onChange={(e) =>
                          setWithdrawForm((f) => ({ ...f, amount: e.target.value }))
                        }
                      />
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {[50000, 100000, 250000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={data.balance < preset}
                            onClick={() =>
                              setWithdrawForm((f) => ({
                                ...f,
                                amount: String(preset),
                              }))
                            }
                            className="rounded-md border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-medium text-gray-700 hover:border-gray-400 disabled:opacity-40"
                          >
                            {formatCurrency(preset)}
                          </button>
                        ))}
                        <button
                          type="button"
                          disabled={data.balance < 10000}
                          onClick={() =>
                            setWithdrawForm((f) => ({
                              ...f,
                              amount: String(Math.floor(data.balance)),
                            }))
                          }
                          className="rounded-md border border-primary-200 bg-primary-50 px-2.5 py-1 text-[11px] font-semibold text-primary-700 disabled:opacity-40"
                        >
                          Tarik Semua
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">
                        PIN Penarikan (6 Digit)
                      </label>
                      <div className="relative">
                        <input
                          type={showWdPin ? "text" : "password"}
                          inputMode="numeric"
                          maxLength={6}
                          pattern="\d{6}"
                          className="input-field pr-10 tracking-widest"
                          placeholder="••••••"
                          required
                          value={withdrawForm.pin}
                          onChange={(e) =>
                            setWithdrawForm((f) => ({
                              ...f,
                              pin: e.target.value.replace(/\D/g, "").slice(0, 6),
                            }))
                          }
                        />
                        <button
                          type="button"
                          onClick={() => setShowWdPin((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        >
                          {showWdPin ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={
                        submittingWd || !hasBank || !hasPin || data.balance < 10000
                      }
                      className="btn-primary w-full"
                    >
                      {submittingWd ? (
                        <>
                          <Loader2 className="animate-spin" size={15} /> Memproses...
                        </>
                      ) : (
                        <>
                          <ArrowDownToLine size={15} /> Ajukan Penarikan
                        </>
                      )}
                    </button>
                  </form>

                  {/* Riwayat Penarikan */}
                  <div className="flex flex-col">
                    <h3 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-gray-500">
                      <Clock size={14} /> Riwayat Penarikan Terbaru
                    </h3>
                    {withdrawals.length === 0 ? (
                      <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-gray-200 p-6 text-center text-xs text-gray-400">
                        Belum ada riwayat penarikan saldo.
                      </div>
                    ) : (
                      <div className="max-h-72 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
                        {withdrawals.map((w) => {
                          const badge =
                            withdrawStatusBadge[w.status] ||
                            withdrawStatusBadge.pending;
                          return (
                            <div key={w.id} className="p-3 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="price-text text-sm font-bold text-gray-900">
                                  {formatCurrency(w.amount)}
                                </span>
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                                >
                                  {badge.label}
                                </span>
                              </div>
                              <p className="mt-1 text-gray-600">
                                {w.bank_name} • {w.bank_account_number} ({w.bank_account_name})
                              </p>
                              <p className="mt-0.5 text-[11px] text-gray-400">
                                {formatDate(w.created_at)}
                                {w.admin_note ? ` • ${w.admin_note}` : ""}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "bank" && (
                <form onSubmit={handleSaveBank} className="max-w-lg space-y-4">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">
                      Nama Bank *
                    </label>
                    <select
                      className="input-field"
                      required
                      value={bankForm.bank_name}
                      onChange={(e) =>
                        setBankForm((f) => ({ ...f, bank_name: e.target.value }))
                      }
                    >
                      <option value="">Pilih Bank</option>
                      {BANKS.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                    {bankForm.bank_name && (
                      <div className="mt-2 flex items-center gap-2">
                        <BrandLogo brand={bankForm.bank_name} size="sm" />
                        <span className="text-xs text-gray-500">
                          {bankForm.bank_name}
                        </span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">
                      Nomor Rekening *
                    </label>
                    <input
                      className="input-field font-mono"
                      inputMode="numeric"
                      placeholder="Contoh: 1234567890"
                      required
                      value={bankForm.bank_account_number}
                      onChange={(e) =>
                        setBankForm((f) => ({
                          ...f,
                          bank_account_number: e.target.value.replace(/\D/g, ""),
                        }))
                      }
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">
                      Nama Pemilik Rekening *
                    </label>
                    <input
                      className="input-field"
                      placeholder="Sesuai buku tabungan / rekening"
                      required
                      value={bankForm.bank_account_name}
                      onChange={(e) =>
                        setBankForm((f) => ({
                          ...f,
                          bank_account_name: e.target.value,
                        }))
                      }
                    />
                  </div>

                  {hasBank && hasPin && (
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-gray-700">
                        Konfirmasi PIN Penarikan (6 Digit) *
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        className="input-field tracking-widest"
                        placeholder="Masukkan PIN untuk mengubah rekening"
                        required
                        value={bankForm.pin}
                        onChange={(e) =>
                          setBankForm((f) => ({
                            ...f,
                            pin: e.target.value.replace(/\D/g, "").slice(0, 6),
                          }))
                        }
                      />
                    </div>
                  )}

                  <button type="submit" disabled={savingBank} className="btn-primary">
                    {savingBank ? (
                      <>
                        <Loader2 className="animate-spin" size={15} /> Menyimpan...
                      </>
                    ) : (
                      <>
                        <Landmark size={15} /> Simpan Rekening
                      </>
                    )}
                  </button>
                </form>
              )}

              {activeTab === "pin" && (
                <form onSubmit={handleSavePin} className="max-w-lg space-y-4">
                  <div className="rounded-lg border border-gray-200 bg-[#F5F6F8] p-3 text-xs text-gray-600">
                    {hasPin
                      ? "PIN penarikan aktif. Ubah PIN dengan PIN lama atau gunakan password akun jika lupa."
                      : "Buat PIN 6 digit angka untuk mengamankan setiap permintaan penarikan saldo."}
                  </div>

                  {hasPin && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-semibold text-gray-700">
                          {pinForm.usePassword ? "Password Akun *" : "PIN Lama *"}
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setPinForm((f) => ({
                              ...f,
                              usePassword: !f.usePassword,
                              old_pin: "",
                              password: "",
                            }))
                          }
                          className="text-xs font-semibold text-primary-600 hover:underline"
                        >
                          {pinForm.usePassword
                            ? "Pakai PIN Lama"
                            : "Lupa PIN? Pakai Password"}
                        </button>
                      </div>
                      {pinForm.usePassword ? (
                        <input
                          type="password"
                          className="input-field"
                          placeholder="Password login akun"
                          required
                          value={pinForm.password}
                          onChange={(e) =>
                            setPinForm((f) => ({ ...f, password: e.target.value }))
                          }
                        />
                      ) : (
                        <input
                          type={showPin ? "text" : "password"}
                          inputMode="numeric"
                          maxLength={6}
                          className="input-field tracking-widest"
                          placeholder="••••••"
                          required
                          value={pinForm.old_pin}
                          onChange={(e) =>
                            setPinForm((f) => ({
                              ...f,
                              old_pin: e.target.value.replace(/\D/g, "").slice(0, 6),
                            }))
                          }
                        />
                      )}
                    </div>
                  )}

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">
                      {hasPin ? "PIN Baru (6 Digit) *" : "Buat PIN (6 Digit) *"}
                    </label>
                    <div className="relative">
                      <input
                        type={showPin ? "text" : "password"}
                        inputMode="numeric"
                        maxLength={6}
                        pattern="\d{6}"
                        className="input-field pr-10 tracking-widest"
                        placeholder="••••••"
                        required
                        value={pinForm.pin}
                        onChange={(e) =>
                          setPinForm((f) => ({
                            ...f,
                            pin: e.target.value.replace(/\D/g, "").slice(0, 6),
                          }))
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        {showPin ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-semibold text-gray-700">
                      Konfirmasi PIN *
                    </label>
                    <input
                      type={showPin ? "text" : "password"}
                      inputMode="numeric"
                      maxLength={6}
                      pattern="\d{6}"
                      className="input-field tracking-widest"
                      placeholder="Ulangi 6 digit PIN"
                      required
                      value={pinForm.confirm_pin}
                      onChange={(e) =>
                        setPinForm((f) => ({
                          ...f,
                          confirm_pin: e.target.value.replace(/\D/g, "").slice(0, 6),
                        }))
                      }
                    />
                  </div>

                  <button type="submit" disabled={savingPin} className="btn-primary">
                    {savingPin ? (
                      <>
                        <Loader2 className="animate-spin" size={15} /> Menyimpan...
                      </>
                    ) : (
                      <>
                        <KeyRound size={15} />{" "}
                        {hasPin ? "Perbarui PIN" : "Simpan PIN"}
                      </>
                    )}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>

        {/* Right: 30-Day Sales Chart & Quick Links */}
        <div className="space-y-6 lg:col-span-4">
          <div className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-gray-900">
                  Omset 30 Hari Terakhir
                </h3>
                <p className="text-xs text-gray-500">
                  Ringkasan penjualan harian toko
                </p>
              </div>
              <BarChart3 size={17} className="text-gray-400" />
            </div>

            {data.chart?.length ? (
              <div className="mt-5 space-y-2.5">
                {data.chart.slice(-8).map((c) => {
                  const pct = Math.max(
                    6,
                    Math.round((Number(c.revenue || 0) / maxChartRev) * 100),
                  );
                  return (
                    <div key={c.date} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-gray-500">
                          {String(c.date).slice(0, 10)}
                        </span>
                        <span className="price-text font-semibold text-gray-900">
                          {formatCurrency(c.revenue)}
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full rounded-full bg-primary-600"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="mt-5 rounded-lg border border-dashed border-gray-200 px-4 py-10 text-center text-xs text-gray-400">
                Belum ada transaksi dalam 30 hari terakhir.
              </div>
            )}
          </div>

          <div className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm">
            <h3 className="text-sm font-bold text-gray-900">Pintasan Toko</h3>
            <div className="mt-3 divide-y divide-gray-100 text-sm">
              <Link
                to="/seller/orders"
                className="flex items-center justify-between py-2.5 text-gray-700 hover:text-primary-700"
              >
                <span>Pesanan Masuk &amp; Cetak Label</span>
                <ArrowUpRight size={15} className="text-gray-400" />
              </Link>
              <Link
                to="/seller/products"
                className="flex items-center justify-between py-2.5 text-gray-700 hover:text-primary-700"
              >
                <span>Tambah / Edit Produk</span>
                <ArrowUpRight size={15} className="text-gray-400" />
              </Link>
              <Link
                to="/seller/settings"
                className="flex items-center justify-between py-2.5 text-gray-700 hover:text-primary-700"
              >
                <span>Alamat &amp; Lokasi Pickup Toko</span>
                <ArrowUpRight size={15} className="text-gray-400" />
              </Link>
              <Link
                to="/seller/chat"
                className="flex items-center justify-between py-2.5 text-gray-700 hover:text-primary-700"
              >
                <span>Pesan Masuk Pembeli</span>
                <ArrowUpRight size={15} className="text-gray-400" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
