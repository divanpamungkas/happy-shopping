import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { get, put } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import DashboardLayout from '../../components/layout/DashboardLayout';
import PaymentMethodManager from '../../components/admin/PaymentMethodManager';

const SETTING_FIELDS = [
  { key: 'site_name', label: 'Nama Marketplace', placeholder: 'Happy Shopping' },
  { key: 'site_tagline', label: 'Tagline Situs', placeholder: 'Belanja Online Terpercaya' },
  { key: 'marketplace_commission_rate', label: 'Biaya Platform ke Seller (%)', placeholder: '5' },
  { key: 'contact_email', label: 'Email Kontak', placeholder: 'support@happyshoppingindo.com' },
  { key: 'contact_phone', label: 'No. Telepon / WA CS', placeholder: '08xxxxxxxxxx' },
  { key: 'shipping_origin', label: 'Origin Pengiriman Default (ID)', placeholder: '5242' },
];

export default function AdminSettings() {
  const [settings, setSettings] = useState({});

  useEffect(() => {
    get(API_ENDPOINTS.SETTINGS.LIST).then((res) => setSettings(res.data || {}));
  }, []);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      await put(API_ENDPOINTS.ADMIN.SETTINGS, settings);
      toast.success('Pengaturan situs disimpan');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      title="Pengaturan Situs"
      subtitle="Konfigurasi identitas marketplace dan rekening pembayaran manual"
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={saveSettings}
          className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-sm font-bold text-gray-900">
            Informasi Umum Marketplace
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Data yang tampil pada informasi situs dan default pengiriman.
          </p>

          <div className="mt-4 space-y-3.5">
            {SETTING_FIELDS.map(({ key, label, placeholder }) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  {label}
                </label>
                <input
                  className="input-field"
                  placeholder={placeholder}
                  value={settings[key] || ''}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, [key]: e.target.value }))
                  }
                />
              </div>
            ))}
          </div>

          <div className="mt-5 flex justify-end border-t border-gray-100 pt-4">
            <button type="submit" className="btn-primary">
              Simpan Pengaturan
            </button>
          </div>
        </form>

        <PaymentMethodManager compact />
      </div>
    </DashboardLayout>
  );
}
