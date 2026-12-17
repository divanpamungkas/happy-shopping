import { Link } from 'react-router-dom';
import BrandLogo from '../ui/BrandLogo';
import logo from '../../assets/logo.png';

const PAYMENT_BRANDS = [
  'qris',
  'bca',
  'mandiri',
  'bni',
  'bri',
  'bsi',
  'permata',
  'cimb',
  'gopay',
  'ovo',
  'dana',
  'shopeepay',
  'linkaja',
];
const COURIER_BRANDS = ['jne', 'jnt', 'sicepat'];

export default function Footer() {
  return (
    <footer className="mt-auto border-t border-gray-200 bg-white pb-16 md:pb-0">
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand */}
          <div className="space-y-3">
            <Link to="/" className="inline-block">
              <img
                src={logo}
                alt="Happy Shopping"
                className="h-10 w-auto object-contain"
              />
            </Link>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-700">
              PT SEHAT SEJAHTERA SELALU
            </p>
            <p className="text-xs leading-relaxed text-gray-500">
              Marketplace multi-seller dengan pembayaran otomatis DOKU dan pengiriman terintegrasi ke seluruh Indonesia.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <span className="text-[11px] text-gray-400">Didukung oleh</span>
              <BrandLogo brand="doku" size="xs" />
            </div>
          </div>

          {/* Belanja */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900">
              Belanja
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-gray-600">
              <li>
                <Link to="/products" className="transition hover:text-primary-600">
                  Semua Produk
                </Link>
              </li>
              <li>
                <Link to="/cart" className="transition hover:text-primary-600">
                  Keranjang Belanja
                </Link>
              </li>
              <li>
                <Link to="/buyer/orders" className="transition hover:text-primary-600">
                  Pesanan &amp; Lacak Paket
                </Link>
              </li>
              <li>
                <Link to="/buyer/balance" className="transition hover:text-primary-600">
                  Saldo &amp; Top Up
                </Link>
              </li>
            </ul>
          </div>

          {/* Penjual */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900">
              Mulai Berjualan
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-gray-600">
              <li>
                <Link to="/seller" className="transition hover:text-primary-600">
                  Dashboard Toko
                </Link>
              </li>
              <li>
                <Link to="/seller/products" className="transition hover:text-primary-600">
                  Kelola Produk
                </Link>
              </li>
              <li>
                <Link to="/seller/orders" className="transition hover:text-primary-600">
                  Pesanan Masuk
                </Link>
              </li>
              <li>
                <Link to="/seller/settings" className="transition hover:text-primary-600">
                  Pengaturan Toko
                </Link>
              </li>
            </ul>
          </div>

          {/* Pembayaran & Ekspedisi */}
          <div className="space-y-4">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900">
                Metode Pembayaran
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {PAYMENT_BRANDS.map((b) => (
                  <BrandLogo key={b} brand={b} size="sm" />
                ))}
                <span className="inline-flex h-7 items-center rounded-md border border-gray-200 bg-white px-2 text-[11px] font-bold text-gray-700">
                  COD
                </span>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-900">
                Jasa Pengiriman
              </h3>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {COURIER_BRANDS.map((c) => (
                  <BrandLogo key={c} brand={c} size="md" />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="border-t border-gray-100 bg-[#F5F6F8]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-gray-500 sm:flex-row">
          <p>
            © {new Date().getFullYear()} Happy Shopping • PT Sehat Sejahtera Selalu.
          </p>
          <p>Pembayaran diproses aman oleh DOKU • Logistik RajaOngkir / Komerce</p>
        </div>
      </div>
    </footer>
  );
}
