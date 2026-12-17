import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
  Wallet, ArrowDownLeft, ArrowUpRight, Search, RefreshCw,
  CalendarDays, Filter
} from 'lucide-react';
import { get } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { formatCurrency, formatDate } from '../../utils/api';
import useDebounce from '../../hooks/useDebounce';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import Pagination from '../../components/ui/Pagination';

const CATEGORY_LABELS = {
  commission: "Komisi Admin",
  shipping: "Dana Ongkir",
  cod: "Dana COD",
  seller: "Dana Seller",
  tax: "Dana Pajak",
  gateway: "Biaya Payment Gateway",
  administration: "Biaya Administrasi",
  other: "Dana Lainnya",
  buyer_funds: "Dana Titipan Pembeli",
  order_held: "Dana Pesanan Tertahan"
};

const REFERENCE_LABELS = {
  topup: "Isi Saldo"
};

const translateCategory = (code, accountName) =>
  CATEGORY_LABELS[code] || accountName || code || "-";

const translateReference = value =>
  REFERENCE_LABELS[value] || value || "-";

export default function AdminWallet() {
  const [wallets, setWallets] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [loadingWallets, setLoadingWallets] = useState(true);
  const [loadingTransactions, setLoadingTransactions] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [category, setCategory] = useState('all');
  const [direction, setDirection] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);

  const loadWallets = async () => {
    setLoadingWallets(true);
    try {
      const res = await get(API_ENDPOINTS.ADMIN.DASHBOARD);
      setWallets(res.data?.wallets || []);
    } catch (err) {
      toast.error(err.message || 'Gagal memuat ringkasan dompet');
    } finally {
      setLoadingWallets(false);
    }
  };

  useEffect(() => {
    loadWallets();
  }, []);

  useEffect(() => {
    let active = true;

    const loadTransactions = async () => {
      setLoadingTransactions(true);
      try {
        const params = {
          page,
          limit: 10,
          category,
          direction,
          date_from: dateFrom,
          date_to: dateTo,
          search: debouncedSearch
        };

        Object.keys(params).forEach(key => {
          if (params[key] === '' || params[key] === 'all') {
            delete params[key];
          }
        });

        const res = await get(
          API_ENDPOINTS.ADMIN.WALLET_TRANSACTIONS,
          params
        );

        if (!active) return;

        setTransactions(res.data || []);
        setTotalPages(res.pagination?.totalPages || 1);
      } catch (err) {
        if (active) {
          setTransactions([]);
          setTotalPages(1);
          toast.error(err.message || 'Gagal memuat riwayat transaksi');
        }
      } finally {
        if (active) setLoadingTransactions(false);
      }
    };

    loadTransactions();

    return () => {
      active = false;
    };
  }, [page, category, direction, dateFrom, dateTo, debouncedSearch]);

  const resetFilters = () => {
    setCategory('all');
    setDirection('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  const changeFilter = (setter, value) => {
    setter(value);
    setPage(1);
  };

  const totalIn = wallets.reduce(
    (sum, wallet) => sum + Number(wallet.total_in || 0), 0
  );

  const totalOut = wallets.reduce(
    (sum, wallet) => sum + Number(wallet.total_out || 0), 0
  );

  return (
    <DashboardLayout title="Dompet Admin">
      <div className="mb-6 rounded-2xl bg-gradient-to-r from-slate-800 via-slate-700 to-teal-800 p-6 text-white shadow-lg">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-white/15 p-3">
            <Wallet size={28} />
          </div>
          <div>
            <h2 className="text-xl font-bold">Pusat Keuangan Marketplace</h2>
            <p className="mt-1 text-sm text-white/80">
              Pantau saldo dan seluruh arus dana HappyShopping.
            </p>
          </div>
        </div>
        <p className="mt-4 text-xs text-white/70">
          Setiap kategori dana ditampilkan terpisah. Total dana terkelola
          bukan berarti keuntungan admin.
        </p>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <div className="mb-2 flex items-center gap-2 text-green-600">
            <ArrowDownLeft size={20} />
            <span className="text-sm font-medium">Total Dana Masuk</span>
          </div>
          {loadingWallets ? (
            <p className="text-gray-400">Memuat...</p>
          ) : (
            <p className="text-2xl font-bold">{formatCurrency(totalIn)}</p>
          )}
          <p className="mt-1 text-xs text-gray-400">
            Akumulasi transaksi masuk seluruh kategori
          </p>
        </div>

        <div className="card p-5">
          <div className="mb-2 flex items-center gap-2 text-red-600">
            <ArrowUpRight size={20} />
            <span className="text-sm font-medium">Total Dana Keluar</span>
          </div>
          {loadingWallets ? (
            <p className="text-gray-400">Memuat...</p>
          ) : (
            <p className="text-2xl font-bold">{formatCurrency(totalOut)}</p>
          )}
          <p className="mt-1 text-xs text-gray-400">
            Akumulasi transaksi keluar seluruh kategori
          </p>
        </div>
      </div>

      <div className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-bold">Saldo Setiap Kategori Dana</h3>
          <button
            type="button"
            onClick={loadWallets}
            disabled={loadingWallets}
            className="btn-secondary flex items-center gap-2 !px-3 !py-2 text-sm"
          >
            <RefreshCw size={15} />
            Muat Ulang
          </button>
        </div>

        {loadingWallets ? (
          <div className="card p-8"><LoadingSpinner /></div>
        ) : wallets.length === 0 ? (
          <div className="card p-6 text-center text-sm text-gray-500">
            Belum ada data kategori dompet dari server.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {wallets.map((wallet, index) => (
              <div
                key={wallet.category || index}
                className="card border-l-4 border-teal-500 p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-gray-700">
                      {translateCategory(wallet.category, wallet.account_name)}
                    </p>
                    <p className="mt-1 text-xs text-gray-400">
                      {wallet.category}
                    </p>
                  </div>
                  <Wallet size={20} className="text-teal-600" />
                </div>

                <p className="mt-4 text-xl font-bold text-gray-900">
                  {formatCurrency(wallet.balance || 0)}
                </p>

                <div className="mt-4 grid grid-cols-2 gap-2 border-t pt-3">
                  <div>
                    <p className="text-xs text-gray-400">Dana Masuk</p>
                    <p className="mt-1 text-sm font-semibold text-green-600">
                      {formatCurrency(wallet.total_in || 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400">Dana Keluar</p>
                    <p className="mt-1 text-sm font-semibold text-red-600">
                      {formatCurrency(wallet.total_out || 0)}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex justify-between text-xs text-gray-400">
                  <span>{wallet.transaction_count || 0} transaksi</span>
                  <span>{Number(wallet.is_active) === 1 ? 'Aktif' : 'Nonaktif'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card p-5">
        <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-lg font-bold">Riwayat Transaksi Dompet</h3>
            <p className="mt-1 text-xs text-gray-500">
              Catatan dana masuk dan keluar seluruh kategori marketplace.
            </p>
          </div>
          <span className="text-xs text-gray-400">10 data per halaman</span>
        </div>

        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Kategori Dana
            </label>
            <select
              className="input-field"
              value={category}
              onChange={e => changeFilter(setCategory, e.target.value)}
            >
              <option value="all">Semua Kategori</option>
              {wallets.map(wallet => (
                <option key={wallet.category} value={wallet.category}>
                  {translateCategory(wallet.category, wallet.account_name)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Arah Transaksi
            </label>
            <select
              className="input-field"
              value={direction}
              onChange={e => changeFilter(setDirection, e.target.value)}
            >
              <option value="all">Semua Transaksi</option>
              <option value="in">Dana Masuk</option>
              <option value="out">Dana Keluar</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              Pencarian
            </label>
            <div className="relative">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                className="input-field pl-9"
                placeholder="Cari keterangan atau referensi..."
                value={search}
                onChange={e => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              <CalendarDays size={13} className="mr-1 inline" />
              Tanggal Mulai
            </label>
            <input
              type="date"
              className="input-field"
              value={dateFrom}
              onChange={e => changeFilter(setDateFrom, e.target.value)}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-600">
              <CalendarDays size={13} className="mr-1 inline" />
              Tanggal Akhir
            </label>
            <input
              type="date"
              className="input-field"
              min={dateFrom || undefined}
              value={dateTo}
              onChange={e => changeFilter(setDateTo, e.target.value)}
            />
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={resetFilters}
              className="btn-secondary flex w-full items-center justify-center gap-2"
            >
              <Filter size={15} />
              Atur Ulang Filter
            </button>
          </div>
        </div>

        {loadingTransactions ? (
          <div className="py-8"><LoadingSpinner /></div>
        ) : transactions.length === 0 ? (
          <div className="rounded-xl bg-gray-50 p-8 text-center text-sm text-gray-500">
            Tidak ada transaksi yang sesuai dengan filter.
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead>
                  <tr className="border-b bg-gray-50 text-xs text-gray-500">
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Kategori</th>
                    <th className="p-3">Keterangan</th>
                    <th className="p-3">Arah</th>
                    <th className="p-3 text-right">Jumlah</th>
                    <th className="p-3 text-right">Saldo Sebelum</th>
                    <th className="p-3 text-right">Saldo Sesudah</th>
                  </tr>
                </thead>
                <tbody>
                  {transactions.map(transaction => (
                    <tr key={transaction.id} className="border-b last:border-0 hover:bg-gray-50">
                      <td className="whitespace-nowrap p-3 text-gray-600">
                        {formatDate(transaction.created_at)}
                      </td>
                      <td className="p-3">
                        <span className="font-medium">
                          {translateCategory(transaction.category)}
                        </span>
                      </td>
                      <td className="max-w-[240px] p-3">
                        <p className="break-words text-gray-700">
                          {transaction.description || '-'}
                        </p>
                        {transaction.reference_type && (
                          <p className="mt-1 text-xs text-gray-400">
                            {translateReference(transaction.reference_type)}
                            {transaction.reference_id
                              ? ` #${transaction.reference_id}` : ''}
                          </p>
                        )}
                      </td>
                      <td className="p-3">
                        {transaction.direction === 'in' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-1 text-xs font-semibold text-green-700">
                            <ArrowDownLeft size={13} /> Masuk
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">
                            <ArrowUpRight size={13} /> Keluar
                          </span>
                        )}
                      </td>
                      <td className={`whitespace-nowrap p-3 text-right font-bold ${
                        transaction.direction === 'in'
                          ? 'text-green-600' : 'text-red-600'
                      }`}>
                        {transaction.direction === 'in' ? '+' : '-'}
                        {formatCurrency(transaction.amount || 0)}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right text-gray-600">
                        {formatCurrency(transaction.balance_before || 0)}
                      </td>
                      <td className="whitespace-nowrap p-3 text-right font-semibold text-gray-800">
                        {formatCurrency(transaction.balance_after || 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              page={page}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </DashboardLayout>
  );
}
