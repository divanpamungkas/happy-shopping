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

const COURIER_URL_FIELDS = [
  {
    key: 'tracking_url_ide',
    label: 'URL Pelacakan ID Express',
    placeholder: 'https://idexpress.com/lacak-paket/?waybill={awb}',
  },
  {
    key: 'tracking_url_truck',
    label: 'URL Pelacakan Jasa Kirim Truck / Kargo',
    placeholder: 'https://idexpress.com/lacak-paket/?waybill={awb}',
  },
  {
    key: 'tracking_url_spx',
    label: 'URL Pelacakan SPX Express',
    placeholder: 'https://spx.co.id/track?{awb}',
  },
  {
    key: 'tracking_url_jne',
    label: 'URL Pelacakan JNE',
    placeholder: 'https://www.jne.co.id/tracking-package?awb={awb}',
  },
  {
    key: 'tracking_url_jnt',
    label: 'URL Pelacakan J&T Express',
    placeholder: 'https://jet.co.id/track?awb={awb}',
  },
  {
    key: 'tracking_url_sicepat',
    label: 'URL Pelacakan SiCepat',
    placeholder: 'https://www.sicepat.com/checkAwb/{awb}',
  },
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
      toast.success('Pengaturan situs & URL jasa kirim disimpan');
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      title="Pengaturan Situs"
      subtitle="Konfigurasi identitas marketplace, URL jasa kirim, dan rekening pembayaran"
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

          <div className="mt-6 border-t border-gray-100 pt-5">
            <h3 className="text-sm font-bold text-gray-900">
              URL Jasa Kirim (ID Express, Truck, SPX &amp; Lainnya)
            </h3>
            <p className="mt-0.5 text-xs text-gray-500">
              Gunakan <code className="rounded bg-gray-100 px-1 py-0.5 text-[11px]">{'{awb}'}</code> sebagai placeholder nomor resi. Kosongkan untuk memakai URL resmi default.
            </p>
            <div className="mt-3.5 space-y-3">
              {COURIER_URL_FIELDS.map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="mb-1 block text-xs font-semibold text-gray-700">
                    {label}
                  </label>
                  <input
                    className="input-field font-mono text-xs"
                    placeholder={placeholder}
                    value={settings[key] || ''}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, [key]: e.target.value }))
                    }
                  />
                </div>
              ))}
            </div>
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
