import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  DollarSign,
  ShoppingCart,
  Package,
  Wallet,
  TrendingUp,
  Landmark,
  KeyRound,
  ArrowDownToLine,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
} from "lucide-react";
import { get, post, put } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { formatCurrency, formatDate } from "../../utils/api";
import { useAuth } from "../../context/AuthContext";
import DashboardLayout from "../../components/layout/DashboardLayout";
import LoadingSpinner from "../../components/ui/LoadingSpinner";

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
  pending: { label: "Menunggu Admin", cls: "bg-amber-100 text-amber-800" },
  approved: { label: "Disetujui", cls: "bg-emerald-100 text-emerald-800" },
  rejected: { label: "Ditolak", cls: "bg-red-100 text-red-700" },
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
      toast.success(res.message || "Permintaan penarikan saldo berhasil dikirim!");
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
      <DashboardLayout role="store" title="Dashboard">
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

  const stats = [
    {
      label: "Total Omset",
      value: formatCurrency(data.total_revenue),
      icon: DollarSign,
      color: "bg-green-500",
    },
    {
      label: "Total Pesanan",
      value: data.total_orders,
      icon: ShoppingCart,
      color: "bg-blue-500",
    },
    {
      label: "Pending Orders",
      value: data.pending_orders,
      icon: TrendingUp,
      color: "bg-yellow-500",
    },
    {
      label: "Total Produk",
      value: data.total_products,
      icon: Package,
      color: "bg-purple-500",
    },
    {
      label: "Saldo Seller",
      value: formatCurrency(data.balance),
      icon: Wallet,
      color: "bg-primary-500",
    },
  ];

  return (
    <DashboardLayout role="store" title="Dashboard Toko">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="card p-5">
            <div className="flex items-center gap-4">
              <div
                className={`flex h-12 w-12 items-center justify-center rounded-xl text-white ${s.color}`}
              >
                <s.icon size={22} />
              </div>
              <div>
                <p className="text-sm text-gray-500">{s.label}</p>
                <p className="text-xl font-bold">{s.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card mt-8 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 bg-gray-50/70 px-6 py-4">
          <div>
            <h3 className="text-base font-bold text-gray-900">
              Pencairan Saldo, No. Rekening &amp; PIN Penarikan
            </h3>
            <p className="text-xs text-gray-500">
              Atur rekening bank dan PIN 6 digit untuk keamanan penarikan saldo toko Anda.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                hasBank
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {hasBank ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {hasBank ? `${data.bank_name} • ${data.bank_account_number}` : "Rekening Belum Diatur"}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold ${
                hasPin
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {hasPin ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
              {hasPin ? "PIN Aktif" : "PIN Belum Diatur"}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-gray-100 px-6 pt-4">
          {[
            { key: "withdraw", label: "Tarik Saldo", icon: ArrowDownToLine },
            { key: "bank", label: "No. Rekening", icon: Landmark },
            { key: "pin", label: "PIN Penarikan", icon: KeyRound },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-semibold transition ${
                activeTab === key
                  ? "border-primary-600 text-primary-600"
                  : "border-transparent text-gray-500 hover:text-gray-800"
              }`}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {activeTab === "withdraw" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <form onSubmit={handleWithdraw} className="space-y-4">
                <div className="rounded-2xl bg-primary-50/70 p-4">
                  <p className="text-xs font-medium text-primary-700">
                    Saldo Tersedia untuk Ditarik
                  </p>
                  <p className="mt-1 text-2xl font-extrabold text-primary-700">
                    {formatCurrency(data.balance)}
                  </p>
                  {hasBank ? (
                    <p className="mt-2 text-xs text-gray-600">
                      Rekening tujuan:{" "}
                      <span className="font-semibold text-gray-900">
                        {data.bank_name} - {data.bank_account_number} (a.n.{" "}
                        {data.bank_account_name})
                      </span>
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab("bank")}
                      className="mt-2 text-xs font-semibold text-amber-700 underline"
                    >
                      + Atur nomor rekening terlebih dahulu
                    </button>
                  )}
                </div>

                {!hasPin && (
                  <div className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                    <span>Anda belum membuat PIN penarikan 6 digit.</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("pin")}
                      className="font-bold underline"
                    >
                      Buat PIN
                    </button>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-600">
                    Nominal Penarikan (Min. Rp 10.000)
                  </label>
                  <input
                    type="number"
                    min="10000"
                    max={data.balance}
                    className="input-field"
                    placeholder="Masukkan nominal penarikan"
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
                        className="rounded-lg border border-gray-200 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:border-primary-400 disabled:opacity-40"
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
                      className="rounded-lg border border-primary-200 bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700 disabled:opacity-40"
                    >
                      Tarik Semua
                    </button>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-gray-600">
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
                      {showWdPin ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submittingWd || !hasBank || !hasPin || data.balance < 10000}
                  className="btn-primary w-full"
                >
                  {submittingWd ? (
                    <>
                      <Loader2 className="animate-spin" size={16} /> Memproses...
                    </>
                  ) : (
                    <>
                      <ArrowDownToLine size={16} /> Ajukan Penarikan Saldo
                    </>
                  )}
                </button>
              </form>

              <div>
                <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
                  <Clock size={15} className="text-primary-600" />
                  Riwayat Penarikan Terbaru
                </h4>
                {withdrawals.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-gray-200 p-6 text-center text-xs text-gray-500">
                    Belum ada riwayat penarikan saldo.
                  </div>
                ) : (
                  <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                    {withdrawals.map((w) => {
                      const badge =
                        withdrawStatusBadge[w.status] ||
                        withdrawStatusBadge.pending;
                      return (
                        <div
                          key={w.id}
                          className="rounded-xl border border-gray-100 bg-gray-50/70 p-3 text-sm"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-gray-900">
                              {formatCurrency(w.amount)}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-gray-600">
                            {w.bank_name} • {w.bank_account_number} ({w.bank_account_name})
                          </p>
                          <p className="mt-0.5 text-[11px] text-gray-400">
                            {formatDate(w.created_at)}
                            {w.admin_note ? ` • Catatan: ${w.admin_note}` : ""}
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
                <label className="mb-1 block text-xs font-semibold text-gray-600">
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
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">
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
                <label className="mb-1 block text-xs font-semibold text-gray-600">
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
                  <label className="mb-1 block text-xs font-semibold text-gray-600">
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
                    <Loader2 className="animate-spin" size={16} /> Menyimpan...
                  </>
                ) : (
                  <>
                    <Landmark size={16} /> Simpan Nomor Rekening
                  </>
                )}
              </button>
            </form>
          )}

          {activeTab === "pin" && (
            <form onSubmit={handleSavePin} className="max-w-lg space-y-4">
              <div className="rounded-xl bg-blue-50 p-3.5 text-xs text-blue-800">
                {hasPin
                  ? "PIN penarikan Anda sudah aktif. Anda dapat mengubah PIN menggunakan PIN lama atau password login akun."
                  : "Buat PIN 6 digit angka. PIN ini wajib dimasukkan setiap kali Anda mengajukan penarikan saldo."}
              </div>

              {hasPin && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-semibold text-gray-600">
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
                        : "Lupa PIN? Pakai Password Akun"}
                    </button>
                  </div>
                  {pinForm.usePassword ? (
                    <input
                      type="password"
                      className="input-field"
                      placeholder="Masukkan password login akun"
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
                <label className="mb-1 block text-xs font-semibold text-gray-600">
                  {hasPin ? "PIN Baru (6 Digit Angka) *" : "Buat PIN (6 Digit Angka) *"}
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
                    {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">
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
                    <Loader2 className="animate-spin" size={16} /> Menyimpan...
                  </>
                ) : (
                  <>
                    <KeyRound size={16} />{" "}
                    {hasPin ? "Ubah PIN Penarikan" : "Simpan PIN Penarikan"}
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </div>

      <div className="card mt-8 p-6">
        <h3 className="font-semibold">Omset 30 Hari Terakhir</h3>
        {data.chart?.length ? (
          <div className="mt-4 space-y-2">
            {data.chart.map((c) => (
              <div key={c.date} className="flex items-center gap-3">
                <span className="w-24 text-xs text-gray-500">{c.date}</span>
                <div className="h-2 flex-1 rounded-full bg-gray-100">
                  <div
                    className="h-2 rounded-full bg-primary-500"
                    style={{
                      width: `${Math.min(100, (c.revenue / (data.total_revenue || 1)) * 100 * 3)}%`,
                    }}
                  />
                </div>
                <span className="text-sm font-medium">
                  {formatCurrency(c.revenue)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-500">Belum ada data penjualan</p>
        )}
      </div>

      <div className="mt-6 flex gap-3">
        <Link to="/seller/products" className="btn-primary">
          Kelola Produk
        </Link>
        <Link to="/seller/orders" className="btn-secondary">
          Lihat Pesanan
        </Link>
      </div>
    </DashboardLayout>
  );
}
