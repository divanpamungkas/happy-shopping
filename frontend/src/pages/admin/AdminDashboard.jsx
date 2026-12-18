import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  ShoppingCart,
  Package,
  Wallet,
  ArrowUpRight,
  ClipboardCheck,
  Tags,
  Image,
  Settings,
  DollarSign,
} from 'lucide-react';
import { get } from '../../utils/request';
import { API_ENDPOINTS } from '../../utils/endpoints';
import { formatCurrency, formatDate } from '../../utils/api';
import DashboardLayout from '../../components/layout/DashboardLayout';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

const statusBadge = {
  pending: 'border-amber-200 bg-amber-50 text-amber-700',
  processing: 'border-blue-200 bg-blue-50 text-blue-700',
  shipped: 'border-indigo-200 bg-indigo-50 text-indigo-700',
  delivered: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  cancelled: 'border-red-200 bg-red-50 text-red-700',
  returned: 'border-rose-200 bg-rose-50 text-rose-700',
};

const statusLabel = {
  pending: 'Menunggu',
  processing: 'Diproses',
  shipped: 'Dikirim',
  delivered: 'Terkirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  returned: 'Return / RTS',
};

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [pendingWithdrawals, setPendingWithdrawals] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      get(API_ENDPOINTS.ADMIN.DASHBOARD),
      get(API_ENDPOINTS.ADMIN.ORDERS, { page: 1, limit: 6 }),
      get(API_ENDPOINTS.ADMIN.WITHDRAWALS, { page: 1, limit: 1, status: 'pending' }),
    ])
      .then(([dashRes, ordRes, wdRes]) => {
        if (dashRes.status === 'fulfilled') setData(dashRes.value?.data || null);
        if (ordRes.status === 'fulfilled') setRecentOrders(ordRes.value?.data || []);
        if (wdRes.status === 'fulfilled') {
          setPendingWithdrawals(wdRes.value?.pagination?.total || 0);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <DashboardLayout title="Dashboard Admin">
        <LoadingSpinner />
      </DashboardLayout>
    );
  }

  const totalPendingRequests =
    Number(data.pending_topup || 0) + Number(pendingWithdrawals || 0);

  return (
    <DashboardLayout
      title="Dashboard Admin"
      subtitle="Ringkasan operasional, transaksi, dan persetujuan marketplace"
      actions={
        <Link
          to="/admin/topup"
          className="btn-primary !px-3 !py-1.5 text-xs"
        >
          <ClipboardCheck size={14} /> Request ({totalPendingRequests})
        </Link>
      }
    >
      {/* 4-Column Executive KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Pendapatan Fee ({data.platform_fee_percent ?? 5}%)
            </span>
            <DollarSign size={16} className="text-emerald-600" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-emerald-700 sm:text-2xl">
            {formatCurrency(data.orders?.total_platform_fee || 0)}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Omset: {formatCurrency(data.orders?.revenue || 0)} • Return: {data.returns?.total_returned || 0}
          </p>
        </div>

        <Link
          to="/admin/users"
          className="group rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm transition hover:border-gray-300"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Total Pengguna
            </span>
            <Users size={16} className="text-gray-400 group-hover:text-primary-600" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {data.users?.total || 0}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            {data.users?.sellers || 0} seller • {data.users?.buyers || 0} pembeli
          </p>
        </Link>

        <div className="rounded-xl border border-gray-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">
              Total Produk
            </span>
            <Package size={16} className="text-gray-400" />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {data.products || 0}
          </p>
          <p className="mt-1 text-[11px] text-gray-500">
            Terdaftar di seluruh toko
          </p>
        </div>

        <Link
          to="/admin/topup"
          className={`group rounded-xl border p-4 shadow-sm transition ${
            totalPendingRequests > 0
              ? 'border-amber-300 bg-amber-50/50 hover:border-amber-400'
              : 'border-gray-200/80 bg-white hover:border-gray-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-600">
              Request Menunggu
            </span>
            <Wallet
              size={16}
              className={
                totalPendingRequests > 0 ? 'text-amber-600' : 'text-gray-400'
              }
            />
          </div>
          <p className="price-text mt-2 text-xl font-extrabold text-gray-900 sm:text-2xl">
            {totalPendingRequests}
          </p>
          <p className="mt-1 text-[11px] text-gray-600">
            {data.pending_topup || 0} topup • {pendingWithdrawals} tarik saldo
          </p>
        </Link>
      </div>

      {/* Main Split: Recent Orders + Quick Actions */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Recent Orders Table */}
        <div className="overflow-hidden rounded-xl border border-gray-200/80 bg-white shadow-sm lg:col-span-8">
          <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4">
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                Pesanan Terbaru
              </h2>
              <p className="text-xs text-gray-500">
                Transaksi terbaru di seluruh toko marketplace
              </p>
            </div>
            <Link
              to="/admin/orders"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary-600 hover:underline"
            >
              Lihat Semua <ArrowUpRight size={14} />
            </Link>
          </div>

          {recentOrders.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-gray-400">
              Belum ada pesanan masuk.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="border-b border-gray-100 bg-gray-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-5 py-3">Order</th>
                    <th className="px-4 py-3">Pembeli → Toko</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-5 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {recentOrders.map((o) => (
                    <tr key={o.id} className="hover:bg-gray-50/60">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-gray-900">
                          {o.order_number}
                        </p>
                        <p className="text-[11px] text-gray-400">
                          {formatDate(o.order_date)}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        <span className="font-medium text-gray-800">
                          {o.buyer_name}
                        </span>{' '}
                        → {o.seller_name}
                      </td>
                      <td className="price-text px-4 py-3 font-bold text-gray-900">
                        {formatCurrency(o.total_amount)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span
                          className={`inline-block rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                            statusBadge[o.status] ||
                            'border-gray-200 bg-gray-100 text-gray-700'
                          }`}
                        >
                          {statusLabel[o.status] || o.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Admin Quick Actions */}
        <div className="rounded-xl border border-gray-200/80 bg-white p-5 shadow-sm lg:col-span-4">
          <h2 className="text-sm font-bold text-gray-900">Menu Operasional</h2>
          <p className="mt-0.5 text-xs text-gray-500">
            Akses cepat manajemen platform
          </p>

          <div className="mt-4 divide-y divide-gray-100 text-sm">
            {[
              {
                to: '/admin/topup',
                icon: ClipboardCheck,
                label: 'Verifikasi Topup & Penarikan',
                badge: totalPendingRequests > 0 ? totalPendingRequests : null,
              },
              {
                to: '/admin/orders',
                icon: ShoppingCart,
                label: 'Semua Pesanan Marketplace',
              },
              {
                to: '/admin/users',
                icon: Users,
                label: 'Kelola Seller & Pembeli',
              },
              {
                to: '/admin/balance',
                icon: Wallet,
                label: 'Mutasi & Penyesuaian Saldo',
              },
              {
                to: '/admin/categories',
                icon: Tags,
                label: 'Kategori Produk',
              },
              {
                to: '/admin/banners',
                icon: Image,
                label: 'Banner Promo Beranda',
              },
              {
                to: '/admin/settings',
                icon: Settings,
                label: 'Pengaturan Situs & Rekening',
              },
            ].map(({ to, icon: Icon, label, badge }) => (
              <Link
                key={to}
                to={to}
                className="flex items-center justify-between py-2.5 text-gray-700 transition hover:text-primary-700"
              >
                <span className="flex items-center gap-2.5 text-xs font-medium sm:text-sm">
                  <Icon size={16} className="text-gray-400" /> {label}
                </span>
                {badge ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">
                    {badge}
                  </span>
                ) : (
                  <ArrowUpRight size={14} className="text-gray-400" />
                )}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
