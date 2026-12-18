import { useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import toast from "react-hot-toast";
import { Loader2, Mail, Phone, Eye, EyeOff, Lock } from "lucide-react";
import { post } from "../../utils/request";
import { API_ENDPOINTS } from "../../utils/endpoints";
import { useAuth } from "../../context/AuthContext";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";

export default function Login() {
  const [form, setForm] = useState({ identifier: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const [otpMode, setOtpMode] = useState(false);
  const [otpData, setOtpData] = useState({ username: "", email_hint: "", code: "" });

  const [forgotMode, setForgotMode] = useState(false);
  const [resetStep, setResetStep] = useState(false);
  const [resetForm, setResetForm] = useState({
    email: "",
    code: "",
    new_password: "",
    confirm_password: "",
  });

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";

  const redirectAfterLogin = (userData) => {
    const role = String(userData?.role || "").toLowerCase();
    if (role === "admin") {
      navigate("/admin", { replace: true });
      return;
    }
    const target = from && from !== "/login" ? from : "/";
    navigate(target, { replace: true });
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    const identifier = form.identifier.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier);
    const digits = identifier.replace(/\D/g, "");
    const isPhone = !isEmail && /^[+\d\s().-]+$/.test(identifier) && digits.length >= 9;

    if (!isEmail && !isPhone) {
      return toast.error("Masukkan Email atau Nomor Telepon yang valid.");
    }

    setLoading(true);
    try {
      const res = await post(API_ENDPOINTS.AUTH.LOGIN, {
        identifier,
        password: form.password,
      });
      login(res.token, res.data);
      toast.success("Login berhasil!");
      redirectAfterLogin(res.data);
    } catch (err) {
      if (err?.requires_otp && err?.data?.username) {
        setOtpData({
          username: err.data.username,
          email_hint: err.data.email_hint || err.data.phone_hint || "",
          code: "",
        });
        setOtpMode(true);
        toast.error(err.message || "Akun belum diverifikasi. Masukkan kode OTP dari email.");
        return;
      }
      toast.error(err.message || "Email / nomor telepon atau password salah.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await post(API_ENDPOINTS.AUTH.VERIFY_OTP, {
        username: otpData.username,
        code: otpData.code,
      });
      login(res.token, res.data);
      toast.success("Akun berhasil diverifikasi!");
      redirectAfterLogin(res.data);
    } catch (err) {
      toast.error(err.message || "Kode OTP tidak valid.");
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setLoading(true);
    try {
      const res = await post(API_ENDPOINTS.AUTH.RESEND_OTP, {
        username: otpData.username,
      });
      if (res.data?.email_hint) {
        setOtpData((d) => ({ ...d, email_hint: res.data.email_hint }));
      }
      toast.success(res.message || "Kode OTP baru telah dikirim ke email Anda.");
    } catch (err) {
      toast.error(err.message || "Gagal mengirim ulang kode OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await post(API_ENDPOINTS.AUTH.FORGOT_PASSWORD, {
        email: resetForm.email.trim(),
      });
      toast.success(
        res.message || "Kode reset password dikirim ke email terdaftar.",
      );
      setResetStep(true);
    } catch (err) {
      toast.error(err.message || "Permintaan gagal diproses.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (resetForm.new_password !== resetForm.confirm_password) {
      toast.error("Konfirmasi password tidak sama.");
      return;
    }
    setLoading(true);
    try {
      const res = await post(API_ENDPOINTS.AUTH.RESET_PASSWORD, {
        email: resetForm.email.trim(),
        code: resetForm.code,
        new_password: resetForm.new_password,
      });
      toast.success(res.message || "Password berhasil diubah. Silakan login.");
      setForgotMode(false);
      setResetStep(false);
      setForm({ identifier: resetForm.email.trim(), password: "" });
      setResetForm({
        email: "",
        code: "",
        new_password: "",
        confirm_password: "",
      });
    } catch (err) {
      toast.error(err.message || "Reset password gagal.");
    } finally {
      setLoading(false);
    }
  };

  const looksLikePhone =
    form.identifier && !form.identifier.includes("@") && /^\+?[\d\s()-]+$/.test(form.identifier);

  return (
    <div className="flex min-h-screen flex-col bg-[#F5F6F8]">
      <Navbar />
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:py-14">
        <div className="w-full max-w-md rounded-xl border border-gray-200/80 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-1 flex items-center justify-between">
            <h1 className="text-xl font-bold text-gray-900 sm:text-2xl">
              {otpMode ? "Verifikasi OTP" : forgotMode ? "Reset Password" : "Masuk ke Akun"}
            </h1>
          </div>
          <p className="text-xs leading-relaxed text-gray-500 sm:text-sm">
            {otpMode
              ? `Masukkan kode OTP 6 digit yang dikirim ke email ${otpData.email_hint || "Anda"}. Cek juga folder Spam jika belum masuk.`
              : forgotMode
                ? "Masukkan email terdaftar untuk menerima kode OTP reset password melalui email."
                : from === "/checkout"
                  ? "Masuk untuk melanjutkan checkout pesanan Anda."
                  : "Masuk menggunakan Email atau Nomor Telepon terdaftar."}
          </p>

          {otpMode ? (
            <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
              <input
                className="input-field text-center text-lg tracking-widest"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                required
                value={otpData.code}
                onChange={(e) =>
                  setOtpData((d) => ({
                    ...d,
                    code: e.target.value.replace(/\D/g, "").slice(0, 6),
                  }))
                }
              />
              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} /> Memverifikasi...
                  </>
                ) : (
                  "Verifikasi & Masuk"
                )}
              </button>
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => setOtpMode(false)}
                  className="text-gray-500 hover:text-primary-600"
                >
                  ← Kembali
                </button>
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={loading}
                  className="font-medium text-primary-600 hover:underline"
                >
                  Kirim ulang OTP
                </button>
              </div>
            </form>
          ) : forgotMode ? (
            <form
              onSubmit={resetStep ? handleResetPassword : handleForgotPassword}
              className="mt-6 space-y-4"
            >
              {!resetStep ? (
                <input
                  className="input-field"
                  type="email"
                  placeholder="Email terdaftar (contoh@email.com)"
                  required
                  value={resetForm.email}
                  onChange={(e) =>
                    setResetForm((f) => ({ ...f, email: e.target.value }))
                  }
                />
              ) : (
                <>
                  <input
                    className="input-field text-center tracking-widest"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="Kode OTP 6 digit"
                    required
                    value={resetForm.code}
                    onChange={(e) =>
                      setResetForm((f) => ({
                        ...f,
                        code: e.target.value.replace(/\D/g, "").slice(0, 6),
                      }))
                    }
                  />
                  <input
                    className="input-field"
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Password baru (minimal 6 karakter)"
                    required
                    value={resetForm.new_password}
                    onChange={(e) =>
                      setResetForm((f) => ({
                        ...f,
                        new_password: e.target.value,
                      }))
                    }
                  />
                  <input
                    className="input-field"
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="Ulangi password baru"
                    required
                    value={resetForm.confirm_password}
                    onChange={(e) =>
                      setResetForm((f) => ({
                        ...f,
                        confirm_password: e.target.value,
                      }))
                    }
                  />
                </>
              )}
              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full"
              >
                {loading
                  ? "Memproses..."
                  : resetStep
                    ? "Simpan Password Baru"
                    : "Kirim Kode OTP"}
              </button>
              <button
                type="button"
                className="w-full text-sm text-primary-600 hover:underline"
                onClick={() => {
                  setForgotMode(false);
                  setResetStep(false);
                }}
              >
                Kembali ke Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">
                  Email atau Nomor Telepon
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                    {looksLikePhone ? <Phone size={16} /> : <Mail size={16} />}
                  </span>
                  <input
                    className="input-field pl-10"
                    placeholder="contoh@email.com atau 08xxxxxxxxxx"
                    type="text"
                    autoComplete="email"
                    required
                    value={form.identifier}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, identifier: e.target.value }))
                    }
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-600">
                  Password
                </label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                    <Lock size={16} />
                  </span>
                  <input
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    className="input-field pl-10 pr-10"
                    placeholder="Masukkan password"
                    required
                    value={form.password}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, password: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    aria-label="Tampilkan password"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div className="text-right">
                <button
                  type="button"
                  className="text-sm text-primary-600 hover:underline"
                  onClick={() => setForgotMode(true)}
                >
                  Lupa password?
                </button>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="btn-primary w-full py-2.5"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} /> Memproses...
                  </>
                ) : (
                  "Masuk"
                )}
              </button>
            </form>
          )}

          {!forgotMode && !otpMode && (
            <p className="mt-5 text-center text-sm text-gray-500">
              Belum punya akun?{" "}
              <Link to="/register" className="font-semibold text-primary-600 hover:underline">
                Daftar
              </Link>
            </p>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}
