const LOGO_MAP = {
  // Banks
  bca: { src: '/logos/bca.svg', label: 'BCA' },
  mandiri: { src: '/logos/mandiri.svg', label: 'Mandiri' },
  bni: { src: '/logos/bni.svg', label: 'BNI' },
  bri: { src: '/logos/bri.svg', label: 'BRI' },
  bsi: { src: '/logos/bsi.svg', label: 'BSI' },
  cimb: { src: '/logos/cimb.svg', label: 'CIMB Niaga' },
  permata: { src: '/logos/permata.svg', label: 'Permata' },

  // Payment Gateways & E-Wallets
  qris: { src: '/logos/qris.svg', label: 'QRIS' },
  doku: { src: '/logos/doku.svg', label: 'DOKU' },
  gopay: { src: '/logos/gopay.svg', label: 'GoPay' },
  ovo: { src: '/logos/ovo.svg', label: 'OVO' },
  dana: { src: '/logos/dana.svg', label: 'DANA' },
  shopeepay: { src: '/logos/shopeepay.svg', label: 'ShopeePay' },
  linkaja: { src: '/logos/linkaja.svg', label: 'LinkAja' },

  // Couriers
  jne: { src: '/logos/jne.png', label: 'JNE' },
  jnt: { src: '/logos/jnt.jpg', label: 'J&T Express' },
  sicepat: { src: '/logos/sicepat.svg', label: 'SiCepat' },
};

export function resolveBrandKey(name = '') {
  const s = String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return null;
  if (s.includes('bca')) return 'bca';
  if (s.includes('mandiri')) return 'mandiri';
  if (s.includes('bni')) return 'bni';
  if (s.includes('bri')) return 'bri';
  if (s.includes('bsi') || s.includes('syariahindonesia')) return 'bsi';
  if (s.includes('cimb')) return 'cimb';
  if (s.includes('permata')) return 'permata';
  if (s.includes('qris')) return 'qris';
  if (s.includes('doku')) return 'doku';
  if (s.includes('gopay')) return 'gopay';
  if (s.includes('ovo')) return 'ovo';
  if (s.includes('dana')) return 'dana';
  if (s.includes('shopee')) return 'shopeepay';
  if (s.includes('linkaja')) return 'linkaja';
  if (s.includes('jne')) return 'jne';
  if (s.includes('jnt') || s === 'jt') return 'jnt';
  if (s.includes('sicepat')) return 'sicepat';
  return null;
}

export default function BrandLogo({
  brand,
  size = 'sm',
  boxed = true,
  className = '',
}) {
  const key = LOGO_MAP[brand] ? brand : resolveBrandKey(brand);
  const meta = key ? LOGO_MAP[key] : null;

  const sizeStyles = {
    xs: { box: 'h-6 px-1.5', img: 'h-3.5 max-w-[44px]' },
    sm: { box: 'h-7 px-2', img: 'h-4 max-w-[56px]' },
    md: { box: 'h-9 px-2.5', img: 'h-5 max-w-[72px]' },
    lg: { box: 'h-10 px-3', img: 'h-6 max-w-[88px]' },
  }[size] || { box: 'h-7 px-2', img: 'h-4 max-w-[56px]' };

  if (!meta) {
    const upper = String(brand || '').toUpperCase();
    const badgeLabel =
      upper === 'IDE' || upper === 'IDEXPRESS'
        ? 'ID Express'
        : upper === 'TRUCK' || upper === 'IDTRUCK'
          ? 'Truck / Kargo'
          : upper === 'SPX'
            ? 'SPX Express'
            : upper === 'SAP'
              ? 'SAP Express'
              : upper === 'LION'
                ? 'Lion Parcel'
                : brand;
    return (
      <span
        className={`inline-flex items-center justify-center rounded border border-orange-200 bg-orange-50 px-2 py-0.5 text-[11px] font-bold text-orange-700 ${className}`}
      >
        {badgeLabel}
      </span>
    );
  }

  if (!boxed) {
    return (
      <img
        src={meta.src}
        alt={meta.label}
        title={meta.label}
        loading="lazy"
        className={`w-auto object-contain ${sizeStyles.img} ${className}`}
      />
    );
  }

  return (
    <span
      title={meta.label}
      className={`inline-flex items-center justify-center rounded-md border border-gray-200 bg-white ${sizeStyles.box} ${className}`}
    >
      <img
        src={meta.src}
        alt={meta.label}
        loading="lazy"
        className={`w-auto object-contain ${sizeStyles.img}`}
      />
    </span>
  );
}
