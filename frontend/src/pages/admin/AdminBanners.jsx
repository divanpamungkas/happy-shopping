import { useEffect, useState } from 'react';
import { Plus, Trash2, Pencil, Image as ImageIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { get, post, put, del } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { assetUrl } from '../../utils/api';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Modal from '../../components/ui/Modal';

export default function AdminBanners() {
  const [banners, setBanners] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({
    title: '',
    subtitle: '',
    link_url: '',
    sort_order: 0,
    is_active: 1,
  });
  const [editId, setEditId] = useState(null);
  const [file, setFile] = useState(null);

  const load = () =>
    get(API_ENDPOINTS.BANNERS.LIST, { all: 1 }).then((res) =>
      setBanners(res.data || []),
    );
  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(form).forEach(([k, v]) => fd.append(k, v));
    if (file) fd.append('image', file);
    try {
      if (editId) {
        await put(`${API_ENDPOINTS.BANNERS.LIST}/${editId}`, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      } else {
        await post(API_ENDPOINTS.BANNERS.LIST, fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        });
      }
      toast.success('Banner disimpan');
      setModal(false);
      setFile(null);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('Hapus banner ini?')) return;
    await del(`${API_ENDPOINTS.BANNERS.LIST}/${id}`);
    toast.success('Banner dihapus');
    load();
  };

  return (
    <DashboardLayout
      title="Banner Promo"
      subtitle="Kelola slide banner utama di halaman beranda marketplace"
      actions={
        <button
          type="button"
          onClick={() => {
            setEditId(null);
            setFile(null);
            setForm({
              title: '',
              subtitle: '',
              link_url: '',
              sort_order: 0,
              is_active: 1,
            });
            setModal(true);
          }}
          className="btn-primary !px-3.5 !py-1.5 text-xs"
        >
          <Plus size={14} /> Tambah Banner
        </button>
      }
    >
      {banners.length === 0 ? (
        <div className="rounded-xl border border-gray-200/80 bg-white p-14 text-center shadow-sm">
          <ImageIcon size={34} className="mx-auto mb-3 text-gray-300" />
          <p className="text-sm font-bold text-gray-800">Belum ada banner promo</p>
          <p className="mt-1 text-xs text-gray-500">
            Tambahkan banner agar muncul pada carousel halaman beranda.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {banners.map((b) => (
            <div
              key={b.id}
              className="overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-sm"
            >
              <div className="relative h-40 bg-slate-900">
                {b.image || b.image_url ? (
                  <img
                    src={assetUrl(b.image || b.image_url)}
                    alt={b.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full flex-col justify-end p-4 text-white">
                    <h3 className="font-bold">{b.title}</h3>
                    {b.subtitle && (
                      <p className="text-xs text-slate-300">{b.subtitle}</p>
                    )}
                  </div>
                )}
                <span className="absolute right-2.5 top-2.5 rounded-md bg-black/60 px-2 py-0.5 text-[10px] font-semibold text-white">
                  Urutan #{b.sort_order ?? 0}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-gray-900">
                    {b.title}
                  </p>
                  {b.link_url && (
                    <p className="truncate text-xs text-gray-500">
                      Link: {b.link_url}
                    </p>
                  )}
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditId(b.id);
                      setForm(b);
                      setModal(true);
                    }}
                    className="rounded-lg border border-gray-200 p-1.5 text-gray-700 hover:bg-gray-50"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(b.id)}
                    className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editId ? 'Edit Banner' : 'Tambah Banner Baru'}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Judul Banner *
            </label>
            <input
              className="input-field"
              placeholder="Contoh: Promo Akhir Tahun"
              required
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Subjudul
            </label>
            <input
              className="input-field"
              placeholder="Deskripsi singkat promo"
              value={form.subtitle || ''}
              onChange={(e) =>
                setForm((f) => ({ ...f, subtitle: e.target.value }))
              }
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Link Tujuan
              </label>
              <input
                className="input-field"
                placeholder="/products"
                value={form.link_url || ''}
                onChange={(e) =>
                  setForm((f) => ({ ...f, link_url: e.target.value }))
                }
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-gray-700">
                Urutan Tampil
              </label>
              <input
                type="number"
                className="input-field"
                value={form.sort_order}
                onChange={(e) =>
                  setForm((f) => ({ ...f, sort_order: e.target.value }))
                }
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Gambar Banner (Rasio 16:5 disarankan)
            </label>
            <input
              type="file"
              accept="image/*"
              className="block w-full text-xs text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-primary-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-primary-700 hover:file:bg-primary-100"
              onChange={(e) => setFile(e.target.files[0])}
            />
          </div>
          <button type="submit" className="btn-primary w-full">
            Simpan Banner
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
