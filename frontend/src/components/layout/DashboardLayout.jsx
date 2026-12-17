import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  MessageCircle,
  Image,
  Users,
  Wallet,
  Settings,
  Menu,
  X,
  LogOut,
  Tags,
  Store,
  ExternalLink,
  ClipboardCheck,
  Shield,
} from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';

const adminSections = [
  {
    heading: 'Ringkasan',
    links: [
      { to: '/admin', icon: LayoutDashboard, label: 'Dashboard', end: true },
    ],
  },
  {
    heading: 'Transaksi & Keuangan',
    links: [
      { to: '/admin/orders', icon: ShoppingCart, label: 'Semua Pesanan' },
      { to: '/admin/topup', icon: ClipboardCheck, label: 'Topup & Penarikan' },
      { to: '/admin/balance', icon: Wallet, label: 'Manajemen Saldo' },
    ],
  },
  {
    heading: 'Marketplace',
    links: [
      { to: '/admin/users', icon: Users, label: 'Pengguna' },
      { to: '/admin/categories', icon: Tags, label: 'Kategori' },
      { to: '/admin/banners', icon: Image, label: 'Banner Promo' },
      { to: '/admin/settings', icon: Settings, label: 'Pengaturan' },
    ],
  },
];

const storeSections = [
  {
    heading: 'Ringkasan',
    links: [
      { to: '/seller', icon: LayoutDashboard, label: 'Dashboard Toko', end: true },
    ],
  },
  {
    heading: 'Operasional',
    links: [
      { to: '/seller/orders', icon: ShoppingCart, label: 'Pesanan Masuk' },
      { to: '/seller/products', icon: Package, label: 'Produk Toko' },
      { to: '/seller/chat', icon: MessageCircle, label: 'Chat Pembeli' },
    ],
  },
  {
    heading: 'Konfigurasi',
    links: [
      { to: '/seller/settings', icon: Store, label: 'Pengaturan Toko' },
    ],
  },
];

export default function DashboardLayout({
  role = 'admin',
  title,
  subtitle,
  actions,
  children,
}) {
  const sections = role === 'admin' ? adminSections : storeSections;
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const initials = (user?.store_name || user?.name || 'HS')
    .slice(0, 2)
    .toUpperCase();

  const SidebarContent = () => (
    <div className="flex h-full flex-col bg-slate-900 text-slate-300">
      {/* Brand header */}
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <Link
          to="/"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-2.5"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600 text-xs font-extrabold text-white">
            {role === 'admin' ? <Shield size={16} /> : <Store size={16} />}
          </div>
          <div>
            <p className="text-sm font-bold leading-tight text-white">
              Happy Shopping
            </p>
            <p className="text-[11px] font-medium text-slate-400">
              {role === 'admin' ? 'Admin Console' : 'Seller Center'}
            </p>
          </div>
        </Link>
        <button
          type="button"
          className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-label="Tutup menu"
        >
          <X size={18} />
        </button>
      </div>

      {/* Grouped nav links */}
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
        {sections.map((section) => (
          <div key={section.heading}>
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
              {section.heading}
            </p>
            <div className="space-y-0.5">
              {section.links.map(({ to, icon: Icon, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition ${
                      isActive
                        ? 'bg-primary-600 text-white shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                    }`
                  }
                >
                  <Icon size={16} className="shrink-0" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom user & storefront actions */}
      <div className="border-t border-slate-800 p-3 space-y-1.5">
        <div className="flex items-center gap-2.5 rounded-lg bg-slate-800/60 px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              {role === 'admin'
                ? user?.name || 'Administrator'
                : user?.store_name || user?.name || 'Toko Saya'}
            </p>
            <p className="truncate text-[11px] text-slate-400">
              {user?.email || user?.phone || ''}
            </p>
          </div>
        </div>

        <Link
          to="/"
          onClick={() => setSidebarOpen(false)}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
        >
          <ExternalLink size={15} /> Kembali ke Beranda Toko
        </Link>

        <button
          type="button"
          onClick={() => {
            logout();
            navigate('/');
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-red-400 transition hover:bg-red-500/10 hover:text-red-300"
        >
          <LogOut size={15} /> Keluar Akun
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F6F8]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative h-full w-64 max-w-[82vw] shadow-2xl">
            <SidebarContent />
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-gray-200 bg-white">
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                className="rounded-lg border border-gray-200 p-1.5 text-gray-600 hover:bg-gray-50 lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label="Buka menu"
              >
                <Menu size={19} />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-base font-bold text-gray-900 sm:text-lg">
                  {title}
                </h1>
                {subtitle && (
                  <p className="hidden truncate text-xs text-gray-500 sm:block">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {actions}
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:border-gray-400 hover:bg-gray-50"
              >
                <ExternalLink size={13} />
                <span className="hidden sm:inline">Lihat Website</span>
                <span className="sm:hidden">Home</span>
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
          {children}
        </main>
      </div>
    </div>
  );
}
