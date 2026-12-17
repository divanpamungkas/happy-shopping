import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Search, Wallet } from 'lucide-react';
import { get, post } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { formatCurrency, formatDate } from '../../utils/api';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Pagination from '../../components/ui/Pagination';

export default function AdminBalance() {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [transactions, setTransactions] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const debouncedSearch = useDebounce(search, 300);

  const loadTransactions = () => {
    get(API_ENDPOINTS.ADMIN.BALANCE_TRANSACTIONS, { page, limit: 12 }).then(
      (res) => {
        setTransactions(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
      },
    );
  };

  useEffect(() => {
    if (debouncedSearch.length >= 2) {
      get(API_ENDPOINTS.ADMIN.BALANCE_SEARCH, { search: debouncedSearch }).then(
        (res) => setResults(res.data || []),
      );
    } else {
      setResults([]);
    }
  }, [debouncedSearch]);

  useEffect(() => {
    loadTransactions();
  }, [page]);

  const handleAdjust = async (e) => {
    e.preventDefault();
    if (!selected) return toast.error('Pilih user terlebih dahulu');
    try {
      await post(API_ENDPOINTS.ADMIN.BALANCE_ADJUST, {
        user_id: selected.id,
        amount: parseFloat(amount),
        note,
      });
      toast.success('Saldo berhasil disesuaikan');
      setAmount('');
      setNote('');
      loadTransactions();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <DashboardLayout
      title="Manajemen Saldo"
      subtitle="Penyesuaian saldo pengguna dan audit riwayat mutasi global"
    >
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm lg:col-span-5">
          <h2 className="text-sm font-bold text-gray-900">
            Penyesuaian Saldo User
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Cari seller atau pembeli untuk menambah (+) atau mengurangi (-) saldo.
          </p>

          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              size={15}
            />
            <input
              className="input-field pl-9"
              placeholder="Cari nama, username, atau email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {results.length > 0 && (
            <div className="mt-2 max-h-44 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
              {results.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => setSelected(u)}
                  className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition hover:bg-gray-50 ${
                    selected?.id === u.id ? 'bg-primary-50' : ''
                  }`}
                >
                  <div>
                    <p className="font-semibold text-gray-900">{u.name}</p>
                    <p className="text-[11px] text-gray-500">@{u.username}</p>
                  </div>
                  <span className="price-text font-bold text-primary-700">
                    {formatCurrency(u.balance)}
                  </span>
                </button>
              ))}
            </div>
          )}

          {selected && (
            <form
              onSubmit={handleAdjust}
              className="mt-4 space-y-3 border-t border-gray-100 pt-4"
            >
              <div className="flex items-center justify-between rounded-lg bg-[#F5F6F8] px-3.5 py-2.5 text-xs">
                <div>
                  <p className="font-bold text-gray-900">{selected.name}</p>
                  <p className="text-gray-500">@{selected.username}</p>
                </div>
                <p className="price-text font-bold text-primary-700">
                  {formatCurrency(selected.balance)}
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Nominal (+ untuk tambah, - untuk kurangi)
                </label>
                <input
                  type="number"
                  className="input-field price-text"
                  placeholder="Contoh: 50000 atau -25000"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-gray-700">
                  Catatan Audit
                </label>
                <input
                  className="input-field"
                  placeholder="Alasan penyesuaian saldo..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>
              <button type="submit" className="btn-primary w-full">
                <Wallet size={15} /> Proses Penyesuaian Saldo
              </button>
            </form>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-sm lg:col-span-7">
          <div className="border-b border-gray-100 px-5 py-4">
            <h2 className="text-sm font-bold text-gray-900">
              Riwayat Mutasi Saldo Global
            </h2>
          </div>

          <div className="divide-y divide-gray-100">
            {transactions.length === 0 ? (
              <p className="px-5 py-12 text-center text-xs text-gray-400">
                Belum ada riwayat mutasi saldo.
              </p>
            ) : (
              transactions.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-3 px-5 py-3 text-xs sm:text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-gray-900">
                      {t.user_name}{' '}
                      <span className="text-[11px] font-normal capitalize text-gray-400">
                        ({t.role})
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-gray-500">
                      <span className="font-medium capitalize text-gray-700">
                        {t.type}
                      </span>{' '}
                      • {formatDate(t.created_at)}
                      {t.note ? ` • ${t.note}` : ''}
                    </p>
                  </div>
                  <span
                    className={`price-text shrink-0 font-bold ${
                      Number(t.amount) >= 0
                        ? 'text-emerald-600'
                        : 'text-red-600'
                    }`}
                  >
                    {Number(t.amount) >= 0 ? '+' : ''}
                    {formatCurrency(t.amount)}
                  </span>
                </div>
              ))
            )}
          </div>

          {totalPages > 1 && (
            <div className="border-t border-gray-100 p-3">
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
