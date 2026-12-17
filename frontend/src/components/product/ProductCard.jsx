import { Link } from 'react-router-dom';
import { Package, Search, Store } from 'lucide-react';
import { formatCurrency, assetUrl } from '../../utils/api';

export default function ProductCard({ product }) {
  const img = product.images?.[0];
  const sold = Number(product.sold_count || 0);

  return (
    <Link
      to={`/products/${product.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-gray-200/80 bg-white transition hover:border-gray-300 hover:shadow-md"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-gray-100">
        {img ? (
          <img
            src={assetUrl(img)}
            alt={product.name}
            loading="lazy"
            className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-gray-300">
            <Package size={36} />
          </div>
        )}
        {product.category_name && (
          <span className="absolute left-2 top-2 max-w-[85%] truncate rounded bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-gray-700 backdrop-blur-sm">
            {product.category_name}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3">
        <h3 className="line-clamp-2 min-h-[2.4rem] text-[13px] font-medium leading-snug text-gray-800 group-hover:text-primary-700 sm:text-sm">
          {product.name}
        </h3>

        <p className="price-text mt-1.5 text-[15px] font-extrabold text-gray-900 sm:text-base">
          {formatCurrency(product.price)}
        </p>

        <div className="mt-auto pt-2.5">
          <div className="flex items-center justify-between gap-2 border-t border-gray-100 pt-2 text-[11px] text-gray-500">
            <span className="flex min-w-0 items-center gap-1 truncate">
              <Store size={12} className="shrink-0 text-primary-600" />
              <span className="truncate">{product.seller_name || 'Toko'}</span>
            </span>
            <span className="price-text shrink-0 text-[11px] text-gray-400">
              {sold > 0 ? `${sold} terjual` : 'Baru'}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200/80 bg-white">
      <div className="aspect-square w-full animate-pulse bg-gray-200/70" />
      <div className="space-y-2 p-3">
        <div className="h-3.5 w-full animate-pulse rounded bg-gray-200/70" />
        <div className="h-3.5 w-2/3 animate-pulse rounded bg-gray-200/70" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-gray-200/80 pt-1" />
        <div className="h-3 w-3/4 animate-pulse rounded bg-gray-100 pt-2" />
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon = Search, title, desc }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 text-center">
      <div className="mb-3 rounded-full bg-gray-100 p-3.5 text-gray-400">
        <Icon size={28} />
      </div>
      <h3 className="text-sm font-bold text-gray-800 sm:text-base">{title}</h3>
      {desc && <p className="mt-1 max-w-sm text-xs text-gray-500 sm:text-sm">{desc}</p>}
    </div>
  );
}
