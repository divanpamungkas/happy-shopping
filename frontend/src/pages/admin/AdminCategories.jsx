import { useEffect, useState } from 'react';
import { Plus, Trash2, Pencil, Tags } from 'lucide-react';
import toast from 'react-hot-toast';
import { get, post, put, del } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Modal from '../../components/ui/Modal';

export default function AdminCategories() {
  const [categories, setCategories] = useState([]);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ name: '', icon: '' });
  const [editId, setEditId] = useState(null);

  const load = () =>
    get(API_ENDPOINTS.ADMIN.CATEGORIES, { limit: 100 }).then((res) =>
      setCategories(res.data || []),
    );
  useEffect(() => {
    load();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editId) await put(API_ENDPOINTS.ADMIN.CATEGORY(editId), form);
      else await post(API_ENDPOINTS.ADMIN.CATEGORIES, form);
      toast.success('Kategori disimpan');
      setModal(false);
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      title="Kategori Produk"
      subtitle={`${categories.length} kategori tampil di beranda & filter katalog`}
      actions={
        <button
          type="button"
          onClick={() => {
            setEditId(null);
            setForm({ name: '', icon: '' });
            setModal(true);
          }}
          className="btn-primary !px-3.5 !py-1.5 text-xs"
        >
          <Plus size={14} /> Tambah Kategori
        </button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {categories.map((c) => (
          <div
            key={c.id}
            className="flex items-center justify-between rounded-xl border border-gray-200/80 bg-white px-4 py-3.5 shadow-sm"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <Tags size={15} />
              </div>
              <span className="truncate text-sm font-semibold text-gray-900">
                {c.name}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setEditId(c.id);
                  setForm(c);
                  setModal(true);
                }}
                className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50"
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!confirm(`Hapus kategori "${c.name}"?`)) return;
                  await del(API_ENDPOINTS.ADMIN.CATEGORY(c.id));
                  toast.success('Kategori dihapus');
                  load();
                }}
                className="rounded-lg border border-red-200 p-1.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editId ? 'Edit Kategori' : 'Tambah Kategori'}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Nama Kategori *
            </label>
            <input
              className="input-field"
              placeholder="Contoh: Kesehatan & Obat"
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-gray-700">
              Nama Icon (Opsional)
            </label>
            <input
              className="input-field"
              placeholder="Contoh: pill, shirt, smartphone"
              value={form.icon || ''}
              onChange={(e) => setForm((f) => ({ ...f, icon: e.target.value }))}
            />
          </div>
          <button type="submit" className="btn-primary w-full">
            Simpan Kategori
          </button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
