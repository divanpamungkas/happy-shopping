import { useEffect, useState } from 'react';
import { MapPin, Store, Loader2, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { get, put } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { useAuth } from '../../context/AuthContext';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function StoreSettings() {
  const { refreshProfile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    store_name: '',
    store_description: '',
    store_address: '',
    store_origin_id: '',
    store_origin_label: '',
  });
  const [originSearch, setOriginSearch] = useState('');
  const [origins, setOrigins] = useState([]);
  const debouncedOrigin = useDebounce(originSearch, 300);

  useEffect(() => {
    get(API_ENDPOINTS.AUTH.PROFILE)
      .then((res) => {
        const d = res.data || {};
        setForm({
          store_name: d.store_name || d.name || '',
          store_description: d.store_description || '',
          store_address: d.store_address || '',
          store_origin_id: d.store_origin_id || '',
          store_origin_label: d.store_origin_label || '',
        });
        if (d.store_origin_label) setOriginSearch(d.store_origin_label);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (
      debouncedOrigin.length >= 3 &&
      debouncedOrigin !== form.store_origin_label
    ) {
      get(API_ENDPOINTS.SHIPPING.DESTINATION, { search: debouncedOrigin }).then(
        (res) => setOrigins(res.data || []),
      );
    }
  }, [debouncedOrigin, form.store_origin_label]);

  const selectOrigin = (item) => {
    setForm((f) => ({
      ...f,
      store_origin_id: String(item.id),
      store_origin_label: item.label,
    }));
    setOriginSearch(item.label);
    setOrigins([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.store_address?.trim()) return toast.error('Alamat toko wajib diisi');
    if (!form.store_origin_id) return toast.error('Pilih lokasi pickup toko');
    setSaving(true);
    try {
      await put(API_ENDPOINTS.AUTH.UPDATE_PROFILE, form);
      await refreshProfile();
      toast.success('Pengaturan toko disimpan');
    } catch (err) {
      toast.error(err.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <DashboardLayout role="store" title="Pengaturan Toko">
        <LoadingSpinner />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      role="store"
      title="Pengaturan Toko"
      subtitle="Profil toko dan titik pickup pengiriman ekspedisi"
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-2 lg:col-span-4">
          <h2 className="text-sm font-bold text-gray-900">
            Identitas &amp; Alamat Pickup
          </h2>
          <p className="text-xs leading-relaxed text-gray-500">
            Lokasi pickup wajib diatur sebagai titik asal penghitungan ongkir RajaOngkir dan penjemputan kurir (JNE, J&amp;T, SiCepat) saat resi otomatis dibuat.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm sm:p-6 lg:col-span-8"
        >
          <div className="space-y-4">
            <div>
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                <Store size={14} className="text-primary-600" /> Nama Toko *
              </label>
              <input
                className="input-field"
                placeholder="Nama toko Anda"
                required
                value={form.store_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, store_name: e.target.value }))
                }
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Deskripsi Toko
              </label>
              <textarea
                className="input-field"
                rows={3}
                placeholder="Ceritakan produk unggulan atau jam operasional toko Anda..."
                value={form.store_description}
                onChange={(e) =>
                  setForm((f) => ({ ...f, store_description: e.target.value }))
                }
              />
            </div>

            <div className="border-t border-gray-100 pt-4">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-gray-700">
                <MapPin size={14} className="text-primary-600" /> Alamat Lengkap Pickup *
              </label>
              <textarea
                className="input-field"
                rows={3}
                placeholder="Nama jalan, nomor rumah/ruko, RT/RW, patokan..."
                required
                value={form.store_address}
                onChange={(e) =>
                  setForm((f) => ({ ...f, store_address: e.target.value }))
                }
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Kecamatan / Kelurahan Pickup (RajaOngkir) *
              </label>
              <input
                className="input-field"
                placeholder="Ketik minimal 3 huruf kecamatan / kota..."
                required
                value={originSearch}
                onChange={(e) => {
                  setOriginSearch(e.target.value);
                  if (e.target.value !== form.store_origin_label) {
                    setForm((f) => ({
                      ...f,
                      store_origin_id: '',
                      store_origin_label: '',
                    }));
                  }
                }}
              />
              {origins.length > 0 && !form.store_origin_id && (
                <div className="mt-1.5 max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-sm">
                  {origins.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => selectOrigin(o)}
                      className="block w-full px-3.5 py-2 text-left text-xs text-gray-700 hover:bg-primary-50 hover:text-primary-700"
                    >
                      {o.label}
                    </button>
                  ))}
                </div>
              )}
              {form.store_origin_label && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                  <CheckCircle2 size={13} /> {form.store_origin_label}
                </p>
              )}
            </div>

            <div className="flex justify-end border-t border-gray-100 pt-4">
              <button type="submit" disabled={saving} className="btn-primary">
                {saving ? (
                  <>
                    <Loader2 className="animate-spin" size={15} /> Menyimpan...
                  </>
                ) : (
                  'Simpan Pengaturan Toko'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </DashboardLayout>
  );
}
