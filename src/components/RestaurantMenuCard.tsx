"use client";

import React, { useState } from "react";
import type { RestaurantMenuData } from "@/lib/types";

interface RestaurantMenuCardProps {
  menu: RestaurantMenuData;
}

function MenuBannerImage({ imageUrl, name }: { imageUrl?: string; name: string }) {
  const [imgError, setImgError] = useState(false);

  if (!imageUrl || imgError) return null;

  return (
    <div className="h-32 w-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden border-b border-zinc-200/80 dark:border-zinc-800">
      <img
        src={imageUrl}
        alt={name}
        onError={() => setImgError(true)}
        className="h-full w-full object-cover"
        loading="lazy"
      />
    </div>
  );
}

function MenuItemThumbnail({ imageUrl, name }: { imageUrl?: string; name: string }) {
  const [imgError, setImgError] = useState(false);

  if (!imageUrl || imgError) return null;

  return (
    <img
      src={imageUrl}
      alt={name}
      onError={() => setImgError(true)}
      className="size-20 rounded-xl object-cover shrink-0 border border-zinc-200/80 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-800"
      loading="lazy"
    />
  );
}

export function RestaurantMenuCard({ menu }: RestaurantMenuCardProps) {
  const { restaurant, categories } = menu;
  if (!restaurant || !categories) return null;

  const hasUnavailableCategories = categories.some((cat) => !cat.items || cat.items.length === 0);

  let remaining = 5;
  const availableCategories = categories
    .filter((cat) => cat.items && cat.items.length > 0)
    .map((cat) => {
      if (remaining <= 0) return null;
      const items = cat.items.slice(0, remaining);
      remaining -= items.length;
      return { ...cat, items };
    })
    .filter((cat): cat is NonNullable<typeof cat> => cat !== null);

  const cuisinesText =
    Array.isArray(restaurant.cuisines) && restaurant.cuisines.length > 0
      ? restaurant.cuisines.join(", ")
      : "";

  return (
    <div className="w-full mt-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden">
      <MenuBannerImage imageUrl={restaurant.imageUrl} name={restaurant.name} />

      {/* Restaurant Header */}
      <div className="p-4 sm:p-5 border-b border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-bold text-base sm:text-lg text-zinc-900 dark:text-zinc-100 text-balance leading-snug">
              {restaurant.name}
            </h3>
            {cuisinesText && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                {cuisinesText}
              </p>
            )}
            {restaurant.locality && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">
                {restaurant.locality}
              </p>
            )}
          </div>

          {restaurant.rating && restaurant.rating !== "–" && restaurant.rating !== "-" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0 tabular-nums">
              <svg
                className="size-3.5 fill-current"
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
              </svg>
              <span>{restaurant.rating}</span>
            </span>
          )}
        </div>

        {(restaurant.deliveryTime || restaurant.costForTwo) && (
          <div className="flex flex-wrap items-center gap-3 mt-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 tabular-nums">
            {restaurant.deliveryTime && (
              <span className="inline-flex items-center gap-1">
                <svg
                  className="size-3.5 text-zinc-400"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                {restaurant.deliveryTime}
              </span>
            )}
            {restaurant.costForTwo && <span>{restaurant.costForTwo}</span>}
          </div>
        )}
      </div>

      {/* Categorized Menu Items */}
      <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800">
        {availableCategories.length === 0 ? (
          <div className="p-4 sm:p-5 text-sm text-zinc-500 dark:text-zinc-400 text-pretty">
            These items are not available at this moment.
          </div>
        ) : (
          <>
            {availableCategories.map((cat, catIdx) => (
              <div key={`${cat.title}_${catIdx}`} className="p-4 sm:p-5">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 text-balance">
                    {cat.title}
                  </h4>
                  <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {cat.items.length} {cat.items.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="flex flex-row gap-3 overflow-x-auto pb-2 snap-x snap-mandatory">
                  {cat.items.map((item, itemIdx) => (
                    <div
                      key={item.id || `${item.name}_${itemIdx}`}
                      className="w-64 sm:w-72 shrink-0 snap-start rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`inline-flex items-center justify-center size-3.5 border rounded-xs shrink-0 ${
                              item.isVeg
                                ? "border-emerald-600 bg-white dark:bg-zinc-800"
                                : "border-rose-600 bg-white dark:bg-zinc-800"
                            }`}
                            title={item.isVeg ? "Veg" : "Non-Veg"}
                          >
                            <span
                              className={`size-1.5 rounded-full ${
                                item.isVeg ? "bg-emerald-600" : "bg-rose-600"
                              }`}
                            />
                          </span>

                          <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100">
                            {item.name}
                          </span>

                          {item.isBestseller && (
                            <span className="inline-flex items-center rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              Bestseller
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5 mt-1 text-xs tabular-nums">
                          {item.price !== undefined && (
                            <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                              ₹{item.price}
                            </span>
                          )}
                          {item.rating && item.rating !== "–" && item.rating !== "-" && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700 dark:text-emerald-400 font-medium">
                              ★ {item.rating}
                            </span>
                          )}
                        </div>

                        {item.description && (
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 line-clamp-2 text-pretty mt-1">
                            {item.description}
                          </p>
                        )}
                      </div>

                      <MenuItemThumbnail imageUrl={item.imageUrl} name={item.name} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            {hasUnavailableCategories && (
              <div className="px-4 py-3 sm:px-5 text-xs text-zinc-500 dark:text-zinc-400 text-pretty">
                Some other items are not available at this moment.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default RestaurantMenuCard;
