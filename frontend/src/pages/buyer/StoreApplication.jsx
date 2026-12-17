import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Store, MapPin, Phone, Loader2, Clock, CheckCircle, XCircle } from 'lucide-react';
import { get, post } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { useAuth } from '../../context/AuthContext';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function StoreApplication() {
  const { user, refreshProfile } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [application, setApplication] = useState(null);
  const [form, setForm] = useState({
    store_name: '',
    phone: user?.phone || '',
    pickup_address: '',
    store_origin_id: '',
    store_origin_label: ''
  });
  const [originSearch, setOriginSearch] = useState('');
  const [origins, setOrigins] = useState([]);

  const loadApplication = async () => {
    try {
      const res = await get(API_ENDPOINTS.STORE_APPLICATION.MY_APPLICATION);
      setApplication(res.data || null);
    } catch (err) {
      toast.error(err.message || 'Gagal memuat status pengajuan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'seller') {
      navigate('/seller', { replace: true });
      return;
    }
    loadApplication();
  }, []);

  useEffect(() => {
    if (originSearch.trim().length < 3 || originSearch === form.store_origin_label) {
      setOrigins([]);
      return;
    }

    const timer = setTimeout(async () => {
      try {
        const res = await get(API_ENDPOINTS.SHIPPING.DESTINATION, {
          search: originSearch.trim()
        });
        setOrigins(res.data || []);
      } catch {
        setOrigins([]);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [originSearch, form.store_origin_label]);

  const selectOrigin = (item) => {
    setForm(f => ({
      ...f,
      store_origin_id: String(item.id),
      store_origin_label: item.label
    }));
    setOriginSearch(item.label);
    setOrigins([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.store_origin_id || !form.store_origin_label) {
      return toast.error('Silakan pilih lokasi pickup dari hasil pencarian.');
    }

    setSaving(true);
    try {
      await post(API_ENDPOINTS.STORE_APPLICATION.SUBMIT, form);
      toast.success('Pengajuan toko berhasil dikirim.');
      await loadApplication();
    } catch (err) {
      toast.error(err.message || 'Pengajuan toko gagal dikirim.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <DashboardLayout role="store" title="Toko Saya"><LoadingSpinner /></DashboardLayout>;
  }

  if (application?.status === 'approved' || user?.role === 'seller') {
    return (
      <DashboardLayout role="store" title="Toko Saya">
        <div className="mx-auto max-w-xl rounded-2xl border border-green-200 bg-white p-8 text-center">
          <CheckCircle className="mx-auto mb-3 text-green-600" size={48} />
          <h2 className="text-xl font-bold text-gray-800">Pengajuan Toko Disetujui</h2>
          <p className="mt-2 text-sm text-gray-600">
            Selamat! Toko Anda sudah disetujui. Silakan buka Dashboard Seller.
          </p>
          <button
            onClick={async () => {
              try {
                const profile = await refreshProfile();
                if (profile?.role === 'seller') {
                  navigate('/seller', { replace: true });
                } else {
                  toast.error('Status akun belum diperbarui. Silakan muat ulang halaman.');
                }
              } catch {
                toast.error('Gagal memperbarui profil. Silakan coba lagi.');
              }
            }}
            className="btn-primary mt-6"
          >
            Buka Dashboard Seller
          </button>
        </div>
      </DashboardLayout>
    );
  }

  if (application?.status === 'pending') {
    return (
      <DashboardLayout role="store" title="Status Pengajuan Toko">
        <div className="mx-auto max-w-xl rounded-2xl border border-yellow-200 bg-white p-8 text-center">
          <Clock className="mx-auto mb-3 text-yellow-500" size={48} />
          <h2 className="text-xl font-bold text-gray-800">Menunggu Verifikasi Admin</h2>
          <p className="mt-2 text-sm text-gray-600">
            Pengajuan toko Anda sedang diperiksa oleh admin HappyShopping.
          </p>
          <div className="mt-6 rounded-xl bg-gray-50 p-4 text-left text-sm">
            <p><strong>Nama toko:</strong> {application.store_name}</p>
            <p className="mt-2"><strong>Nomor HP:</strong> {application.phone}</p>
            <p className="mt-2"><strong>Alamat pickup:</strong> {application.pickup_address}</p>
            <p className="mt-2"><strong>Lokasi pickup:</strong> {application.store_origin_label}</p>
          </div>
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout role="store" title="Daftar Menjadi Penjual">
      <div className="mx-auto max-w-2xl">
        {application?.status === 'rejected' && (
          <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-center gap-2 font-semibold text-red-700">
              <XCircle size={19} /> Pengajuan Sebelumnya Ditolak
            </div>
            <p className="mt-2 text-sm text-red-700">
              {application.admin_note || 'Silakan periksa kembali data dan ajukan ulang.'}
            </p>
          </div>
        )}

        <div className="mb-5 rounded-xl border border-primary-100 bg-primary-50 p-4 text-sm text-primary-800">
          <p className="font-semibold">Buka Toko di HappyShopping</p>
          <p className="mt-1">
            Lengkapi data toko dan lokasi pickup. Admin akan memeriksa pengajuan sebelum akses Seller diaktifkan.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="card space-y-4 p-6">
          <div>
            <label className="mb-1 flex items-center gap-2 text-sm font-medium">
              <Store size={16} /> Nama Toko
            </label>
            <input
              className="input-field"
              required
              maxLength={150}
              placeholder="Masukkan nama toko"
              value={form.store_name}
              onChange={e => setForm(f => ({ ...f, store_name: e.target.value }))}
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-2 text-sm font-medium">
              <Phone size={16} /> Nomor HP
            </label>
            <input
              className="input-field"
              type="tel"
              required
              maxLength={20}
              placeholder="Nomor HP aktif"
              value={form.phone}
              onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-2 text-sm font-medium">
              <MapPin size={16} /> Alamat Pickup Lengkap
            </label>
            <textarea
              className="input-field"
              rows={3}
              required
              placeholder="Nama jalan, nomor rumah, RT/RW, kelurahan, kecamatan, kota..."
              value={form.pickup_address}
              onChange={e => setForm(f => ({ ...f, pickup_address: e.target.value }))}
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">Lokasi Pickup untuk Ongkir</label>
            <input
              className="input-field"
              required
              placeholder="Cari kecamatan atau kelurahan..."
              value={originSearch}
              onChange={e => {
                setOriginSearch(e.target.value);
                if (e.target.value !== form.store_origin_label) {
                  setForm(f => ({
                    ...f,
                    store_origin_id: '',
                    store_origin_label: ''
                  }));
                }
              }}
            />

            {origins.length > 0 && (
              <div className="mt-2 max-h-48 overflow-y-auto rounded-xl border bg-white">
                {origins.map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectOrigin(item)}
                    className="block w-full border-b px-4 py-3 text-left text-sm last:border-0 hover:bg-primary-50"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}

            {form.store_origin_label && (
              <p className="mt-2 text-sm text-green-600">
                ✓ Lokasi dipilih: {form.store_origin_label}
              </p>
            )}
          </div>

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? (
              <><Loader2 className="mr-2 inline animate-spin" size={17} /> Mengirim Pengajuan...</>
            ) : 'Kirim Pengajuan Toko'}
          </button>
        </form>
      </div>
    </DashboardLayout>
  );
}
