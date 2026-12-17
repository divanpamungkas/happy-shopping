import { useEffect, useState } from 'react';
import { Store, MapPin, Phone, CheckCircle, XCircle, Clock, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { get, patch } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function AdminStoreApplications() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(null);
  const [notes, setNotes] = useState({});

  const loadApplications = async () => {
    setLoading(true);
    try {
      const res = await get(API_ENDPOINTS.ADMIN.STORE_APPLICATIONS);
      setApplications(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      toast.error(err.message || 'Gagal memuat pengajuan toko.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApplications();
  }, []);

  const reviewApplication = async (id, status) => {
    const action = status === 'approved' ? 'menyetujui' : 'menolak';
    if (!window.confirm(`Yakin ingin ${action} pengajuan toko ini?`)) return;

    setProcessing(id);
    try {
      await patch(API_ENDPOINTS.ADMIN.STORE_APPLICATION_ACTION(id), {
        status,
        admin_note: notes[id] || ''
      });
      toast.success(status === 'approved'
        ? 'Pengajuan toko berhasil disetujui.'
        : 'Pengajuan toko berhasil ditolak.');
      await loadApplications();
    } catch (err) {
      toast.error(err.message || 'Gagal memproses pengajuan.');
    } finally {
      setProcessing(null);
    }
  };

  const statusInfo = {
    pending: { label: 'Menunggu Persetujuan', color: 'bg-amber-100 text-amber-700', icon: Clock },
    approved: { label: 'Disetujui', color: 'bg-green-100 text-green-700', icon: CheckCircle },
    rejected: { label: 'Ditolak', color: 'bg-red-100 text-red-700', icon: XCircle }
  };

  return (
    <DashboardLayout title="Pengajuan Toko">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-gray-800">Pengajuan Toko Penjual</h2>
          <p className="mt-1 text-sm text-gray-500">
            Periksa data calon penjual sebelum memberikan akses Dashboard Seller.
          </p>
        </div>
        <button
          onClick={loadApplications}
          disabled={loading}
          className="flex items-center gap-2 rounded-xl border bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw size={16} /> Muat Ulang
        </button>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : applications.length === 0 ? (
        <div className="card p-8 text-center">
          <Store className="mx-auto mb-3 text-gray-300" size={42} />
          <p className="font-semibold text-gray-700">Belum ada pengajuan toko</p>
          <p className="mt-1 text-sm text-gray-500">Pengajuan dari calon penjual akan tampil di sini.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map(item => {
            const status = statusInfo[item.status] || statusInfo.pending;
            const StatusIcon = status.icon;

            return (
              <div key={item.id} className="card p-5">
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-gray-800">{item.store_name}</h3>
                    <p className="mt-1 text-sm text-gray-500">
                      Pemohon: {item.name || item.username || item.email || `Pengguna #${item.user_id}`}
                    </p>
                    {item.email && <p className="text-sm text-gray-500">{item.email}</p>}
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${status.color}`}>
                    <StatusIcon size={14} /> {status.label}
                  </span>
                </div>

                <div className="grid gap-3 rounded-xl bg-gray-50 p-4 text-sm sm:grid-cols-2">
                  <div className="flex items-start gap-2">
                    <Phone size={17} className="mt-0.5 shrink-0 text-gray-400" />
                    <div>
                      <p className="text-xs text-gray-500">Nomor HP</p>
                      <p className="font-medium text-gray-800">{item.phone || '-'}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin size={17} className="mt-0.5 shrink-0 text-gray-400" />
                    <div>
                      <p className="text-xs text-gray-500">Lokasi Asal Pengiriman</p>
                      <p className="font-medium text-gray-800">{item.store_origin_label || '-'}</p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 sm:col-span-2">
                    <Store size={17} className="mt-0.5 shrink-0 text-gray-400" />
                    <div>
                      <p className="text-xs text-gray-500">Alamat Pickup Lengkap</p>
                      <p className="font-medium text-gray-800">{item.pickup_address || '-'}</p>
                    </div>
                  </div>
                </div>

                {item.admin_note && (
                  <p className="mt-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
                    Catatan admin: {item.admin_note}
                  </p>
                )}

                {item.status === 'pending' && (
                  <div className="mt-4">
                    <label className="mb-1 block text-sm font-medium text-gray-700">
                      Catatan Admin (opsional)
                    </label>
                    <textarea
                      rows={2}
                      value={notes[item.id] || ''}
                      onChange={e => setNotes(prev => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="Tulis catatan untuk pemohon..."
                      className="w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-primary-500"
                    />
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        onClick={() => reviewApplication(item.id, 'approved')}
                        disabled={processing === item.id}
                        className="inline-flex items-center gap-2 rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        <CheckCircle size={16} /> Setujui Toko
                      </button>
                      <button
                        onClick={() => reviewApplication(item.id, 'rejected')}
                        disabled={processing === item.id}
                        className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        <XCircle size={16} /> Tolak Pengajuan
                      </button>
                    </div>
                  </div>
                )}

                <p className="mt-3 text-xs text-gray-400">
                  Tanggal pengajuan: {item.created_at ? new Date(item.created_at).toLocaleString('id-ID') : '-'}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </DashboardLayout>
  );
}
