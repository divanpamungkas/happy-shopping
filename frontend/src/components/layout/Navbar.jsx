import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  MessageCircle,
  Wallet,
  Store,
  LogOut,
  Package,
  User,
  ChevronDown,
  X,
  Home,
  LayoutGrid,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { formatCurrency } from '../../utils/api';
import logo from '../../assets/logo.png';

const MEMBER_ROLES = ['pembeli', 'seller'];

export default function Navbar() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [accountOpen, setAccountOpen] = useState(false);
  const dropdownRef = useRef(null);

  const isMember = user && MEMBER_ROLES.includes(user.role);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQuery(params.get('search') || '');
  }, [location.search]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      navigate(`/products?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/products');
    }
  };

  const handleLogout = () => {
    setAccountOpen(false);
    logout();
    navigate('/');
  };

  return (
    <>
      <header className="sticky top-0 z-40 bg-white shadow-[0_1px_0_rgba(0,0,0,0.08)]">
        {/* Desktop subtle utility bar */}
        <div className="hidden border-b border-gray-100 bg-[#F5F6F8] text-xs text-gray-500 md:block">
          <div className="mx-auto flex h-8 max-w-7xl items-center justify-between px-4">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-gray-600">
                <ShieldCheck size={13} className="text-primary-600" />
                Transaksi aman via DOKU VA &amp; QRIS • Pengiriman JNE, J&amp;T, SiCepat
              </span>
            </div>
            <div className="flex items-center gap-5">
              <Link to="/products" className="transition hover:text-primary-600">
                Katalog Produk
              </Link>
              {isMember && (
                <>
                  <Link to="/buyer/orders" className="transition hover:text-primary-600">
                    Lacak Pesanan
                  </Link>
                  <Link
                    to="/seller"
                    className="font-medium text-primary-700 transition hover:text-primary-800"
                  >
                    Buka / Kelola Toko
                  </Link>
                </>
              )}
              {user?.role === 'admin' && (
                <Link
                  to="/admin"
                  className="font-medium text-primary-700 transition hover:text-primary-800"
                >
                  Admin Panel
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* Main marketplace search header */}
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-5 sm:py-3">
          {/* Logo */}
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <img
              src={logo}
              alt="Happy Shopping"
              className="h-9 w-auto object-contain sm:h-11"
            />
          </Link>

          {/* Search bar */}
          <form onSubmit={handleSearch} className="relative flex flex-1 items-center">
            <div className="relative flex w-full items-center">
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 text-gray-400"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Cari produk, obat, merek, atau nama toko..."
                className="w-full rounded-lg border border-gray-300 bg-gray-50/70 py-2 pl-10 pr-20 text-sm text-gray-900 placeholder:text-gray-400 outline-none transition focus:border-primary-600 focus:bg-white focus:ring-2 focus:ring-primary-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    if (location.pathname === '/products') navigate('/products');
                  }}
                  aria-label="Hapus pencarian"
                  className="absolute right-12 rounded p-1 text-gray-400 hover:text-gray-600"
                >
                  <X size={15} />
                </button>
              )}
              <button
                type="submit"
                aria-label="Cari"
                className="absolute right-1.5 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-primary-700"
              >
                Cari
              </button>
            </div>
          </form>

          {/* Right actions */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* Cart */}
            <Link
              to="/cart"
              aria-label="Keranjang"
              className="relative flex h-10 w-10 items-center justify-center rounded-lg text-gray-700 transition hover:bg-gray-100 hover:text-primary-600"
            >
              <ShoppingCart size={20} />
              {count > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </Link>

            {/* Chat (desktop) */}
            {isMember && (
              <Link
                to="/buyer/chat"
                aria-label="Chat"
                title="Chat Penjual"
                className="hidden h-10 w-10 items-center justify-center rounded-lg text-gray-700 transition hover:bg-gray-100 hover:text-primary-600 md:flex"
              >
                <MessageCircle size={20} />
              </Link>
            )}

            <div className="hidden h-6 w-px bg-gray-200 md:block" />

            {/* Auth / Account */}
            {user ? (
              <div className="relative hidden md:block" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setAccountOpen((o) => !o)}
                  className="flex items-center gap-2 rounded-lg border border-transparent px-2.5 py-1.5 text-left transition hover:border-gray-200 hover:bg-gray-50"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-50 text-xs font-bold text-primary-700">
                    {(user.name || user.email || 'U').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="max-w-[120px]">
                    <p className="truncate text-xs font-semibold text-gray-900">
                      {user.name}
                    </p>
                    {isMember && (
                      <p className="price-text truncate text-[11px] text-gray-500">
                        {formatCurrency(user.balance || 0)}
                      </p>
                    )}
                  </div>
                  <ChevronDown size={15} className="text-gray-400" />
                </button>

                {accountOpen && (
                  <div className="absolute right-0 mt-2 w-60 overflow-hidden rounded-xl border border-gray-200 bg-white py-1.5 shadow-lg">
                    <div className="border-b border-gray-100 px-4 py-2.5">
                      <p className="truncate text-sm font-bold text-gray-900">
                        {user.name}
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {user.email || user.phone}
                      </p>
                    </div>

                    {isMember && (
                      <div className="py-1">
                        <Link
                          to="/buyer/orders"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                        >
                          <Package size={16} className="text-gray-400" /> Pesanan Saya
                        </Link>
                        <Link
                          to="/buyer/balance"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center justify-between px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                        >
                          <span className="flex items-center gap-2.5">
                            <Wallet size={16} className="text-gray-400" /> Saldo Akun
                          </span>
                          <span className="price-text text-xs font-semibold text-primary-700">
                            {formatCurrency(user.balance || 0)}
                          </span>
                        </Link>
                        <Link
                          to="/buyer/chat"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                        >
                          <MessageCircle size={16} className="text-gray-400" /> Pesan / Chat
                        </Link>
                        <div className="my-1 border-t border-gray-100" />
                        <Link
                          to="/seller"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
                        >
                          <Store size={16} /> Dashboard Toko Saya
                        </Link>
                      </div>
                    )}

                    {user.role === 'admin' && (
                      <div className="py-1">
                        <Link
                          to="/admin"
                          onClick={() => setAccountOpen(false)}
                          className="flex items-center gap-2.5 px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
                        >
                          <ShieldCheck size={16} /> Admin Panel
                        </Link>
                      </div>
                    )}

                    <div className="border-t border-gray-100 pt-1">
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-red-600 hover:bg-red-50"
                      >
                        <LogOut size={16} /> Keluar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden items-center gap-2 md:flex">
                <Link
                  to="/login"
                  className="rounded-lg border border-primary-600 px-4 py-2 text-sm font-semibold text-primary-700 transition hover:bg-primary-50"
                >
                  Masuk
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-700"
                >
                  Daftar
                </Link>
              </div>
            )}

            {/* Mobile compact auth / profile trigger */}
            {!user && (
              <Link
                to="/login"
                className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white md:hidden"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Native-style Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi Utama Mobile"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-gray-200 bg-white md:hidden"
      >
        <div className="grid h-14 grid-cols-5">
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-primary-600' : 'text-gray-500'
              }`
            }
          >
            <Home size={19} />
            <span>Beranda</span>
          </NavLink>

          <NavLink
            to="/products"
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-primary-600' : 'text-gray-500'
              }`
            }
          >
            <LayoutGrid size={19} />
            <span>Katalog</span>
          </NavLink>

          <NavLink
            to="/cart"
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-primary-600' : 'text-gray-500'
              }`
            }
          >
            <div className="relative">
              <ShoppingCart size={19} />
              {count > 0 && (
                <span className="absolute -right-2 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold text-white">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </div>
            <span>Keranjang</span>
          </NavLink>

          <NavLink
            to={user ? (user.role === 'admin' ? '/admin/orders' : '/buyer/orders') : '/login'}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-primary-600' : 'text-gray-500'
              }`
            }
          >
            <Package size={19} />
            <span>Pesanan</span>
          </NavLink>

          <NavLink
            to={
              user
                ? user.role === 'admin'
                  ? '/admin'
                  : '/seller'
                : '/login'
            }
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                isActive ? 'text-primary-600' : 'text-gray-500'
              }`
            }
          >
            {user ? <Store size={19} /> : <User size={19} />}
            <span>{user ? (user.role === 'admin' ? 'Admin' : 'Toko') : 'Akun'}</span>
          </NavLink>
        </div>
      </nav>
    </>
  );
}
