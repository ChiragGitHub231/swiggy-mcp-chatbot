"use client";

import React from "react";
import type { FoodCartData } from "@/lib/types";

interface FoodCartCardProps {
  cart: FoodCartData;
  onAction?: (query: string) => void;
  disabled?: boolean;
}

function isVegItem(isVeg: boolean | string | number | undefined): boolean | null {
  if (isVeg === true || isVeg === 1 || isVeg === "1" || isVeg === "true" || isVeg === "VEG") {
    return true;
  }
  if (isVeg === false || isVeg === 0 || isVeg === "0" || isVeg === "false" || isVeg === "NONVEG") {
    return false;
  }
  return null;
}

export function FoodCartCard({ cart, onAction, disabled }: FoodCartCardProps) {
  const items = Array.isArray(cart.items) ? cart.items : [];
  const pricing = cart.pricing;
  const offers = cart.offers;
  const hasCouponSavings = Boolean(offers?.coupon_applied && Number(offers?.coupon_discount) > 0);

  if (items.length === 0) {
    return (
      <div className="w-full mt-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs p-5 text-center">
        <div className="mx-auto size-10 rounded-full bg-orange-50 dark:bg-orange-950/40 text-[#FC8019] flex items-center justify-center mb-2.5">
          <svg
            className="size-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="8" cy="21" r="1" />
            <circle cx="19" cy="21" r="1" />
            <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
          </svg>
        </div>
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Your Swiggy cart is empty
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
          Search for a restaurant or dish to start adding items.
        </p>
        {onAction && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("Find popular restaurants near me")}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-[#FC8019] hover:bg-orange-600 disabled:opacity-50 text-white text-xs font-semibold px-3.5 py-2 transition-colors cursor-pointer"
          >
            Browse Restaurants
          </button>
        )}
      </div>
    );
  }

  const totalCount =
    cart.item_count ?? items.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);

  return (
    <div className="w-full mt-3 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden">
      {/* Header */}
      <div className="p-4 sm:px-5 border-b border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-6 items-center justify-center rounded-lg bg-[#FC8019]/15 text-[#FC8019] shrink-0">
              <svg
                className="size-3.5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="8" cy="21" r="1" />
                <circle cx="19" cy="21" r="1" />
                <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" />
              </svg>
            </span>
            <h3 className="font-bold text-sm sm:text-base text-zinc-900 dark:text-zinc-100 truncate">
              {cart.restaurant?.name || "Your Swiggy Cart"}
            </h3>
          </div>
          {cart.restaurant?.area && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 pl-8 truncate">
              {cart.restaurant.area}
            </p>
          )}
        </div>

        <span className="inline-flex items-center rounded-full bg-orange-50 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-900/50 px-2.5 py-1 text-xs font-semibold text-orange-700 dark:text-orange-300 shrink-0 tabular-nums">
          {totalCount} {totalCount === 1 ? "item" : "items"}
        </span>
      </div>

      {/* Modifier / Stock Warning */}
      {cart.modifier_issue && (
        <div className="px-4 sm:px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200/70 dark:border-amber-900/40 text-xs text-amber-800 dark:text-amber-200">
          {cart.modifier_issue}
        </div>
      )}

      {/* Cart Items */}
      <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
        {items.map((item, idx) => {
          const veg = isVegItem(item.is_veg);
          const variantNames = (item.variants || [])
            .map((v) => v.name)
            .filter(Boolean)
            .join(", ");
          const addonNames = (item.addons || [])
            .map((a) => a.name)
            .filter(Boolean)
            .join(", ");

          return (
            <div
              key={`${item.menu_item_id || item.name}-${idx}`}
              className="px-4 sm:px-5 py-3 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  {veg !== null && (
                    <span
                      className={`inline-flex size-3.5 items-center justify-center rounded-xs border shrink-0 ${
                        veg
                          ? "border-emerald-600 text-emerald-600"
                          : "border-rose-600 text-rose-600"
                      }`}
                      title={veg ? "Veg" : "Non-Veg"}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          veg ? "bg-emerald-600" : "bg-rose-600"
                        }`}
                      />
                    </span>
                  )}
                  <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {item.name}
                  </span>
                  {item.in_stock === false && (
                    <span className="text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400">
                      Out of stock
                    </span>
                  )}
                </div>

                {(variantNames || addonNames) && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 pl-5.5 line-clamp-2">
                    {[variantNames, addonNames].filter(Boolean).join(" • ")}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0 tabular-nums">
                <span className="inline-flex items-center justify-center rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                  x{item.quantity}
                </span>
                {item.final_price !== undefined && (
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 min-w-[3.25rem] text-right">
                    ₹{item.final_price}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Coupon Savings Banner */}
      {hasCouponSavings && (
        <div className="mx-4 sm:mx-5 my-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/40 px-3 py-2 flex items-center justify-between text-xs">
          <span className="font-medium text-emerald-700 dark:text-emerald-300">
            Coupon <span className="font-bold">{offers?.coupon_applied}</span> applied
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
            -₹{offers?.coupon_discount}
          </span>
        </div>
      )}

      {/* Bill Summary */}
      {pricing && (
        <div className="px-4 sm:px-5 py-3.5 bg-zinc-50/70 dark:bg-zinc-900/80 border-t border-zinc-200/80 dark:border-zinc-800 space-y-1.5 text-xs tabular-nums">
          {pricing.item_total !== undefined && (
            <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
              <span>Item Total</span>
              <span>₹{pricing.item_total}</span>
            </div>
          )}
          {pricing.delivery_charge !== undefined && (
            <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
              <span>Delivery Fee</span>
              <span>
                {pricing.delivery_charge === 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium">FREE</span>
                ) : (
                  `₹${pricing.delivery_charge}`
                )}
              </span>
            </div>
          )}
          {pricing.taxes_and_charges !== undefined && (
            <div className="flex justify-between text-zinc-600 dark:text-zinc-400">
              <span>Taxes &amp; Charges</span>
              <span>₹{pricing.taxes_and_charges}</span>
            </div>
          )}
          {pricing.to_pay !== undefined && (
            <div className="flex justify-between pt-2 mt-1 border-t border-zinc-200/80 dark:border-zinc-800 text-sm font-bold text-zinc-900 dark:text-white">
              <span>To Pay</span>
              <span>₹{pricing.to_pay}</span>
            </div>
          )}
        </div>
      )}

      {/* Quick Actions */}
      {onAction && (
        <div className="px-4 sm:px-5 py-2.5 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-end gap-2 bg-white dark:bg-zinc-900">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("Show my cart")}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            Refresh Cart
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction("Clear my cart")}
            className="rounded-lg border border-rose-200 dark:border-rose-900/60 px-3 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 transition-colors cursor-pointer"
          >
            Clear Cart
          </button>
        </div>
      )}
    </div>
  );
}

export default FoodCartCard;
