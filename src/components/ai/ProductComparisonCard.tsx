import React, { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Loader2,
  MessageCircle,
  Plus,
  Scale,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import type { Product } from '../../types';
import type { ProductComparisonData } from '../../services/aiService';
import { ProductImage } from '../common/ProductImage';
import { formatPrice } from '../../utils/format';

interface ProductComparisonCardProps {
  comparisonData: ProductComparisonData;
  isDark: boolean;
  isBusy?: boolean;
  recentlyAddedId: string | null;
  onViewProduct: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onBuyWhatsApp: (product: Product) => void;
  onUpdateComparisonIds: (nextIds: string[]) => Promise<void>;
  onDismissComparison: () => void;
  catalogProducts: Product[];
  isLoadingCatalog: boolean;
  onEnsureCatalogLoaded: () => Promise<void>;
}

export const ProductComparisonCard: React.FC<ProductComparisonCardProps> = ({
  comparisonData,
  isDark,
  isBusy = false,
  recentlyAddedId,
  onViewProduct,
  onAddToCart,
  onBuyWhatsApp,
  onUpdateComparisonIds,
  onDismissComparison,
  catalogProducts,
  isLoadingCatalog,
  onEnsureCatalogLoaded,
}) => {
  const [pickerMode, setPickerMode] = useState<{
    action: 'replace' | 'add';
    targetProductId?: string;
    targetProductName?: string;
  } | null>(null);

  const { products, items, attributeRows, summary } = comparisonData;
  const currentIds = products.map((p) => p.id);
  const availableToPick = catalogProducts.filter(
    (p) => p.isActive !== false && !currentIds.includes(p.id)
  );

  const handleOpenPicker = async (
    action: 'replace' | 'add',
    targetProductId?: string,
    targetProductName?: string
  ) => {
    setPickerMode({ action, targetProductId, targetProductName });
    await onEnsureCatalogLoaded();
  };

  const handlePickProduct = async (pickedId: string) => {
    if (!pickerMode || isBusy) return;
    let nextIds: string[] = [];
    if (pickerMode.action === 'replace' && pickerMode.targetProductId) {
      nextIds = currentIds.map((id) => (id === pickerMode.targetProductId ? pickedId : id));
    } else if (pickerMode.action === 'add' && currentIds.length < 3) {
      nextIds = [...currentIds, pickedId];
    }
    setPickerMode(null);
    if (nextIds.length >= 2) {
      await onUpdateComparisonIds(nextIds);
    }
  };

  const handleRemoveProduct = async (removeId: string) => {
    if (isBusy) return;
    const remaining = currentIds.filter((id) => id !== removeId);
    if (remaining.length >= 2) {
      await onUpdateComparisonIds(remaining);
    } else {
      onDismissComparison();
    }
  };

  const findProductById = (id: string): Product | undefined =>
    products.find((p) => p.id === id);

  return (
    <div
      className={`rounded-2xl border overflow-hidden ${
        isDark ? 'border-neutral-800 bg-neutral-900/75' : 'border-neutral-200 bg-white'
      }`}
    >
      {/* Header Bar */}
      <div
        className={`px-3.5 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          isDark ? 'border-neutral-800 bg-neutral-900' : 'border-neutral-200 bg-neutral-50/90'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Scale className="w-4 h-4 text-[#e58400] shrink-0" />
          <span
            className={`text-xs font-semibold truncate ${
              isDark ? 'text-white' : 'text-neutral-900'
            }`}
          >
            Product Comparison ({items.length})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {items.length < 3 && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleOpenPicker('add')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                isDark
                  ? 'border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                  : 'border-neutral-200 text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              <Plus className="w-3 h-3" />
              <span>Add Product</span>
            </button>
          )}
          {isBusy && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[#e58400] font-medium">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Updating...</span>
            </span>
          )}
        </div>
      </div>

      {/* Highlights & Important Differences Strip */}
      <div
        className={`px-3.5 py-2.5 border-b space-y-1.5 text-[11.5px] ${
          isDark
            ? 'border-neutral-800 bg-neutral-950/50 text-neutral-300'
            : 'border-neutral-100 bg-neutral-50/50 text-neutral-700'
        }`}
      >
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {summary.cheaperProductName && (
            <div>
              <span className={isDark ? 'text-neutral-400' : 'text-neutral-500'}>
                Cheaper Option:{' '}
              </span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                {summary.cheaperProductName}
              </span>
              {summary.priceDifferenceInr > 0 && (
                <span className="ml-1 tabular-nums">
                  (Save {formatPrice(summary.priceDifferenceInr)})
                </span>
              )}
            </div>
          )}
          {summary.bestValueProductName && (
            <div>
              <span className={isDark ? 'text-neutral-400' : 'text-neutral-500'}>
                Best Value:{' '}
              </span>
              <span className="font-semibold text-[#e58400]">
                {summary.bestValueProductName}
              </span>
            </div>
          )}
        </div>

        {summary.budgetNote && (
          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
            {summary.budgetNote}
          </p>
        )}

        {summary.keyDifferences.length > 0 && (
          <div className="pt-0.5">
            <p
              className={`text-[10.5px] font-semibold uppercase tracking-wide mb-0.5 ${
                isDark ? 'text-neutral-400' : 'text-neutral-500'
              }`}
            >
              Important Differences
            </p>
            <ul className="space-y-0.5 list-disc pl-4 text-[11px] leading-snug">
              {summary.keyDifferences.slice(0, 3).map((diff, idx) => (
                <li key={idx}>{diff}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Replace / Add Product Picker Strip */}
      {pickerMode && (
        <div
          className={`px-3.5 py-2.5 border-b space-y-2 ${
            isDark
              ? 'border-neutral-800 bg-neutral-950/90 text-neutral-200'
              : 'border-amber-200/80 bg-amber-50/60 text-neutral-800'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] font-semibold">
              {pickerMode.action === 'replace'
                ? `Replace "${pickerMode.targetProductName}" with:`
                : 'Add another Shopcart product to compare:'}
            </span>
            <button
              type="button"
              onClick={() => setPickerMode(null)}
              aria-label="Close product picker"
              className="p-1 rounded hover:opacity-75 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {isLoadingCatalog ? (
            <div className="flex items-center gap-1.5 text-[11px] py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#e58400]" />
              <span>Loading active Shopcart products...</span>
            </div>
          ) : availableToPick.length === 0 ? (
            <p className={`text-[11px] ${isDark ? 'text-neutral-400' : 'text-neutral-600'}`}>
              No other active products are currently available in Shopcart&apos;s catalogue to add or swap.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
              {availableToPick.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handlePickProduct(candidate.id)}
                  className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50 ${
                    isDark
                      ? 'border-neutral-800 bg-neutral-900 hover:border-neutral-600'
                      : 'border-neutral-200 bg-white hover:border-[#e58400]'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg overflow-hidden shrink-0 border border-neutral-200 dark:border-neutral-700">
                    <ProductImage product={candidate} size="sm" showBadge={false} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold truncate">{candidate.name}</p>
                    <p className="text-[10.5px] tabular-nums text-neutral-500">
                      {formatPrice(candidate.price)} ·{' '}
                      {candidate.inStock ? 'In Stock' : 'Out of Stock'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Responsive Horizontally Scrollable Side-by-Side Comparison Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse min-w-[540px]">
          <thead>
            <tr
              className={
                isDark
                  ? 'border-b border-neutral-800 bg-neutral-900/60'
                  : 'border-b border-neutral-200 bg-neutral-50/40'
              }
            >
              <th
                className={`py-3 px-3 w-32 sm:w-36 align-bottom font-semibold text-[11px] sticky left-0 z-10 ${
                  isDark
                    ? 'bg-neutral-900 text-neutral-400 border-r border-neutral-800'
                    : 'bg-neutral-50 text-neutral-500 border-r border-neutral-200'
                }`}
              >
                Feature
              </th>
              {items.map((item) => {
                const fullProd = findProductById(item.id);
                const isCheaper = summary.cheaperProductId === item.id;
                const isBestVal = summary.bestValueProductId === item.id;
                return (
                  <th
                    key={item.id}
                    className={`py-3 px-3 align-top min-w-[195px] font-normal ${
                      isDark ? 'border-r last:border-r-0 border-neutral-800' : 'border-r last:border-r-0 border-neutral-100'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div
                          onClick={() => onViewProduct(item.id)}
                          className={`w-16 h-16 rounded-xl overflow-hidden shrink-0 cursor-pointer border ${
                            isDark
                              ? 'bg-neutral-800 border-neutral-700'
                              : 'bg-neutral-50 border-neutral-200'
                          }`}
                        >
                          {fullProd ? (
                            <ProductImage product={fullProd} size="sm" showBadge={false} />
                          ) : item.image ? (
                            <img
                              src={item.image}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : null}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleOpenPicker('replace', item.id, item.name)}
                            title={`Replace ${item.name}`}
                            aria-label={`Replace ${item.name}`}
                            className={`p-1 rounded-md border transition-colors cursor-pointer disabled:opacity-45 ${
                              isDark
                                ? 'border-neutral-700 text-neutral-300 hover:bg-neutral-800'
                                : 'border-neutral-200 text-neutral-600 hover:bg-neutral-100'
                            }`}
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemoveProduct(item.id)}
                            title={`Remove ${item.name} from comparison`}
                            aria-label={`Remove ${item.name} from comparison`}
                            className={`p-1 rounded-md border transition-colors cursor-pointer disabled:opacity-45 ${
                              isDark
                                ? 'border-neutral-700 text-neutral-400 hover:text-rose-400 hover:bg-neutral-800'
                                : 'border-neutral-200 text-neutral-500 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div>
                        <button
                          type="button"
                          onClick={() => onViewProduct(item.id)}
                          className={`text-left text-xs font-semibold line-clamp-2 hover:underline cursor-pointer ${
                            isDark ? 'text-white' : 'text-neutral-950'
                          }`}
                        >
                          {item.name}
                        </button>
                        {(isCheaper || isBestVal) && (
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {isCheaper && (
                              <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                Cheaper Option
                              </span>
                            )}
                            {isCheaper && isBestVal && (
                              <span className="text-[10px] text-neutral-400">·</span>
                            )}
                            {isBestVal && (
                              <span className="text-[10px] font-semibold text-[#e58400]">
                                Best Value
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className={isDark ? 'divide-y divide-neutral-800' : 'divide-y divide-neutral-100'}>
            {attributeRows.map((row) => (
              <tr
                key={row.key}
                className={
                  row.hasDifference
                    ? isDark
                      ? 'bg-amber-950/10'
                      : 'bg-amber-50/25'
                    : undefined
                }
              >
                <td
                  className={`py-2.5 px-3 font-semibold text-[11px] align-top sticky left-0 z-10 ${
                    isDark
                      ? 'bg-neutral-900 text-neutral-300 border-r border-neutral-800'
                      : 'bg-neutral-50 text-neutral-700 border-r border-neutral-200'
                  }`}
                >
                  <span>{row.label}</span>
                  {row.hasDifference && (
                    <span
                      className="block text-[9.5px] font-medium text-[#e58400] mt-0.5"
                      title="Differs between compared products"
                    >
                      Differs
                    </span>
                  )}
                </td>

                {row.values.map((val, colIdx) => {
                  const item = items[colIdx];
                  const isMissing = val === 'Information not available';
                  return (
                    <td
                      key={`${row.key}-${item?.id || colIdx}`}
                      className={`py-2.5 px-3 align-top leading-relaxed ${
                        isDark
                          ? 'border-r last:border-r-0 border-neutral-800'
                          : 'border-r last:border-r-0 border-neutral-100'
                      } ${
                        row.key === 'price'
                          ? 'font-bold tabular-nums'
                          : isMissing
                            ? isDark
                              ? 'text-neutral-500 italic'
                              : 'text-neutral-400 italic'
                            : isDark
                              ? 'text-neutral-200'
                              : 'text-neutral-800'
                      }`}
                    >
                      {row.key === 'availability' && item ? (
                        <span
                          className={
                            item.inStock
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : 'text-rose-600 dark:text-rose-400 font-semibold'
                          }
                        >
                          {val}
                        </span>
                      ) : row.key === 'price' && item ? (
                        <div>
                          <span className={isDark ? 'text-white' : 'text-neutral-950'}>
                            {formatPrice(item.price)}
                          </span>
                          {item.discountAmount > 0 && (
                            <span className="ml-1.5 text-[10.5px] font-normal text-neutral-400 line-through">
                              {formatPrice(item.originalPrice)}
                            </span>
                          )}
                          {item.discountAmount > 0 && (
                            <span className="block text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 mt-0.5">
                              Save {formatPrice(item.discountAmount)} ({item.discountPercent}% off)
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="break-words">{val}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}

            {/* Product Actions Row: View Product, Add to Cart, Buy Now (WhatsApp) */}
            <tr className={isDark ? 'bg-neutral-900/50' : 'bg-neutral-50/40'}>
              <td
                className={`py-3 px-3 font-semibold text-[11px] align-middle sticky left-0 z-10 ${
                  isDark
                    ? 'bg-neutral-900 text-neutral-300 border-r border-neutral-800'
                    : 'bg-neutral-50 text-neutral-700 border-r border-neutral-200'
                }`}
              >
                Actions
              </td>
              {items.map((item) => {
                const fullProd = findProductById(item.id);
                const isJustAdded = recentlyAddedId === item.id;
                return (
                  <td
                    key={`actions-${item.id}`}
                    className={`py-3 px-3 align-top ${
                      isDark
                        ? 'border-r last:border-r-0 border-neutral-800'
                        : 'border-r last:border-r-0 border-neutral-100'
                    }`}
                  >
                    <div className="flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => onViewProduct(item.id)}
                        className={`w-full px-2.5 py-1.5 rounded-lg border text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                          isDark
                            ? 'border-neutral-700 hover:bg-neutral-800 text-neutral-200'
                            : 'border-neutral-200 hover:bg-neutral-100 text-neutral-800'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>View Product</span>
                      </button>

                      {fullProd && (
                        <>
                          <button
                            type="button"
                            disabled={!fullProd.inStock}
                            onClick={() => onAddToCart(fullProd)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#00482b] hover:bg-[#003a22] text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-45"
                          >
                            {isJustAdded ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <ShoppingCart className="w-3.5 h-3.5" />
                            )}
                            <span>{isJustAdded ? 'Added to Cart' : 'Add to Cart'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => onBuyWhatsApp(fullProd)}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[#e58400] hover:bg-[#c76f00] text-[11px] font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Buy Now · WhatsApp</span>
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};
