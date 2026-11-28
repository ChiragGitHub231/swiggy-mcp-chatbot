"use client";

import React, { useState } from "react";
import type { RestaurantCardItem } from "@/lib/types";

interface RestaurantListCardProps {
  restaurants: RestaurantCardItem[];
  onViewMenu?: (restaurantName: string) => void;
  disabled?: boolean;
}

function RestaurantBanner({
  imageUrl,
  name,
  rating,
}: {
  imageUrl?: string;
  name: string;
  rating?: string;
}) {
  const [imgError, setImgError] = useState(false);

  return (
    <div className="relative h-32 w-full bg-orange-50 dark:bg-zinc-800 overflow-hidden">
      {imageUrl && !imgError ? (
        <img
          src={imageUrl}
          alt={name}
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <div className="h-full w-full flex items-center justify-center text-orange-500/70 dark:text-orange-400/60">
          <svg
            className="size-10"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
            <path d="M7 2v20" />
            <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
          </svg>
        </div>
      )}

      {rating && rating !== "–" && rating !== "-" && (
        <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-white/95 dark:bg-zinc-900/95 px-2.5 py-0.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 shadow-xs border border-zinc-200/80 dark:border-zinc-700/80 tabular-nums">
          <svg
            className="size-3.5 text-emerald-600 dark:text-emerald-400 fill-current"
            viewBox="0 0 20 20"
            aria-hidden="true"
          >
            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
          </svg>
          <span>{rating}</span>
        </span>
      )}
    </div>
  );
}

export function RestaurantListCard({
  restaurants,
  onViewMenu,
  disabled,
}: RestaurantListCardProps) {
  if (!restaurants || restaurants.length === 0) return null;

  return (
    <div className="mt-3 flex flex-row gap-3.5 overflow-x-auto pb-2 snap-x snap-mandatory w-full">
      {restaurants.map((rest, idx) => {
        const cuisinesText =
          Array.isArray(rest.cuisines) && rest.cuisines.length > 0
            ? rest.cuisines.join(", ")
            : "";

        return (
          <div
            key={rest.id || `${rest.name}_${idx}`}
            className="w-64 sm:w-72 shrink-0 snap-start flex flex-col rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/40 shadow-xs hover:shadow-md transition-shadow overflow-hidden"
          >
            <RestaurantBanner
              imageUrl={rest.imageUrl}
              name={rest.name}
              rating={rest.rating}
            />

            <div className="flex flex-col flex-1 p-3.5 gap-2">
              <div>
                <h4 className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 text-balance truncate">
                  {rest.name}
                </h4>
                {cuisinesText && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                    {cuisinesText}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                {rest.deliveryTime && (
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
                    {rest.deliveryTime}
                  </span>
                )}
                {rest.costForTwo && (
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {rest.costForTwo}
                  </span>
                )}
                {rest.locality && (
                  <span className="text-zinc-500 dark:text-zinc-400 truncate">
                    {rest.locality}
                  </span>
                )}
              </div>

              {onViewMenu && (
                <div className="mt-auto pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onViewMenu(rest.name)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-orange-50 dark:bg-orange-950/40 hover:bg-orange-100 dark:hover:bg-orange-950/70 text-orange-700 dark:text-orange-300 border border-orange-200/80 dark:border-orange-900/50 px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span>View Menu</span>
                    <svg
                      className="size-3.5"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default RestaurantListCard;
