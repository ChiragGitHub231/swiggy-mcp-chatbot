import { SWIGGY_REGISTRY, SwiggyToolName } from "./registry";
import { updateAddressCacheFromData, findBestMatchingAddress } from "./address-cache";

/**
 * Recursively removes specified fields from an object or array.
 */
export function sanitizeData(
  data: unknown,
  fieldsToRemove: readonly string[] | string[] | Set<string>
): unknown {
  const removeSet = fieldsToRemove instanceof Set ? fieldsToRemove : new Set(fieldsToRemove);

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeData(item, removeSet));
  }

  if (data !== null && typeof data === "object") {
    // If it's a standard MCP wrapper with content[0].text that is a JSON string,
    // we extract the inner JSON before stripping fields
    const obj = data as Record<string, unknown>;
    
    const cleaned: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (!removeSet.has(key)) {
        cleaned[key] = sanitizeData(value, removeSet);
      }
    }
    return cleaned;
  }

  return data;
}

/**
 * Cleans leading/trailing conversational filler and menu request prefixes from the query parameter.
 */
export function cleanQuery(rawQuery: string): string {
  if (!rawQuery) return "food";
  const cleaned = rawQuery
    .trim()
    .replace(
      /^(show\s+(me\s+)?(the\s+)?menu(\s+of|\s+for)?|menu\s+(of|for)|what\s+is\s+in\s+(the\s+)?menu(\s+of|\s+for)?|view\s+menu\s+(of|for)?)\s+/i,
      ""
    )
    .replace(
      /^(i\s+(want|would\s+like|need|feel\s+like)\s+(to\s+)?(order|eat|have|get|find|try)\s+(some|a|an)?\s*|i\s+am\s+hungry,?\s*|please\s+|can\s+you\s+(find|show|suggest|recommend|get|order)\s+(me\s+)?)/i,
      ""
    )
    .replace(
      /^(place\s+(an\s+)?order\s+(of|for)\s+|(find|search|suggest|recommend|show|order|get)\s+(me\s+)?(some\s+)?(good\s+)?)/i,
      ""
    )
    .replace(
      /^(restaurants?|places?|food|dishes?)\s+(for|of|near|serving)\s+/i,
      ""
    )
    .replace(/\s+(restaurants?|places?)(\s+near\s+me|\s+nearby)?$/i, "")
    .replace(/\s+(near\s+me|nearby|please)$/i, "")
    .trim();

  return cleaned || "food";
}

// Backward-compatible export
export const extractFoodQuery = cleanQuery;

function stripAdTag(rawName: string): { cleanName: string; isAd: boolean } {
  const isAd = /\(ad\)/i.test(rawName);
  const cleanName = rawName.replace(/\s*\(ad\)\s*/gi, " ").trim();
  return { cleanName: cleanName || rawName, isAd };
}

function resolveSwiggyImageUrl(rawImage: unknown): string | undefined {
  if (typeof rawImage !== "string" || !rawImage.trim()) return undefined;
  const trimmed = rawImage.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://media-assets.swiggy.com/swiggy/image/upload/fl_lossy,f_auto,q_auto,w_660/${trimmed.replace(/^\/+/, "")}`;
}

function getQueryMatchScore(
  name: string,
  cuisines: string[] | string,
  queryTokens: string[]
): number {
  if (queryTokens.length === 0) return 0;
  const cuisineText = Array.isArray(cuisines) ? cuisines.join(" ") : String(cuisines || "");
  const haystack = `${name} ${cuisineText}`.toLowerCase();
  let score = 0;
  for (const token of queryTokens) {
    if (haystack.includes(token)) {
      score += 1;
    }
  }
  return score;
}

/**
 * Compacts tool result data to preserve only essential, user-facing attributes.
 * Strictly limits any result list to at most 5 records to prevent rate limits (429) and request payload overflows (413).
 */
export function compactToolData(toolName: SwiggyToolName, rawData: any, query?: string): any {
  if (!rawData) return rawData;

  if (toolName === "get_addresses") {
    const list = Array.isArray(rawData)
      ? rawData
      : rawData.addresses ||
        rawData.structuredContent?.addresses ||
        rawData.data?.addresses ||
        rawData.data ||
        [];
    if (!Array.isArray(list)) return rawData;
    return list.slice(0, 5).map((addr: any, idx: number) => {
      const rawLat =
        addr.latitude ??
        addr.lat ??
        addr.location?.lat ??
        addr.location?.latitude;
      const rawLng =
        addr.longitude ??
        addr.lng ??
        addr.long ??
        addr.location?.lng ??
        addr.location?.longitude;
      const lat =
        rawLat !== undefined && rawLat !== null && !isNaN(Number(rawLat))
          ? Number(rawLat)
          : undefined;
      const lng =
        rawLng !== undefined && rawLng !== null && !isNaN(Number(rawLng))
          ? Number(rawLng)
          : undefined;

      return {
        id: String(addr.id || addr.addressId || addr.address_id || `addr_${idx}`),
        label: String(
          addr.label ||
            addr.addressType ||
            addr.name ||
            addr.title ||
            (idx === 0 ? "Home" : "Saved Location")
        ),
        formattedAddress: String(
          addr.formattedAddress ||
            addr.addressLine ||
            addr.address ||
            addr.displayAddress ||
            addr.area ||
            ""
        ),
        ...(lat !== undefined ? { latitude: lat } : {}),
        ...(lng !== undefined ? { longitude: lng } : {}),
      };
    });
  }

  if (toolName === "search_restaurants") {
    let list: any[] = [];
    if (Array.isArray(rawData)) {
      list = rawData;
    } else if (Array.isArray(rawData.restaurants)) {
      list = rawData.restaurants;
    } else if (Array.isArray(rawData.data?.restaurants)) {
      list = rawData.data.restaurants;
    } else if (Array.isArray(rawData.data)) {
      list = rawData.data;
    } else if (Array.isArray(rawData.cards)) {
      list = rawData.cards
        .map((c: any) => c.card?.card?.info || c.card?.card || c)
        .filter(Boolean);
    }

    if (!Array.isArray(list) || list.length === 0) return rawData;

    const normalized = list.map((r: any) => {
      const info = r.info || r.card?.info || r;
      const rawName = String(info.name || info.restaurantName || "Restaurant");
      const { cleanName, isAd: nameHasAd } = stripAdTag(rawName);
      const isAd = nameHasAd || Boolean(info.promoted || info.adTrackingId);
      const cuisines = Array.isArray(info.cuisines)
        ? info.cuisines.slice(0, 4)
        : info.cuisines || [];

      const rawImage =
        info.imageUrl ||
        info.image ||
        info.cloudinaryImageId ||
        info.imageId ||
        info.bannerImage;

      return {
        isAd,
        item: {
          id: String(info.id || info.restaurantId || ""),
          name: cleanName,
          rating: String(info.avgRatingString || info.avgRating || info.rating || ""),
          ratingCount: String(info.totalRatingsString || ""),
          deliveryTime: String(info.sla?.slaString || info.slaString || info.deliveryTime || ""),
          costForTwo: String(info.costForTwoMessage || info.costForTwo || ""),
          cuisines,
          locality: String(info.locality || info.areaName || info.area || ""),
          imageUrl: resolveSwiggyImageUrl(rawImage),
        },
      };
    });

    const queryTokens = (query || "")
      .toLowerCase()
      .split(/\s+/)
      .map((t) => t.replace(/[^a-z0-9]/g, ""))
      .filter((t) => t.length >= 2 && t !== "food");

    const scored = normalized.map((entry) => ({
      ...entry,
      score: getQueryMatchScore(entry.item.name, entry.item.cuisines, queryTokens),
    }));

    const hasMatchingResults = queryTokens.length > 0 && scored.some((e) => e.score > 0);
    const filtered = hasMatchingResults ? scored.filter((e) => e.score > 0) : scored;

    filtered.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.isAd !== b.isAd) return a.isAd ? 1 : -1;
      return 0;
    });

    return {
      restaurants: filtered.slice(0, 5).map((e) => e.item),
    };
  }

  if (toolName === "get_restaurant_menu") {
    const rest = rawData.restaurant || rawData.info || {};
    const cats = Array.isArray(rawData.categories)
      ? rawData.categories
      : Array.isArray(rawData.data?.categories)
      ? rawData.data.categories
      : [];

    const restImage =
      rest.imageUrl || rest.image || rest.cloudinaryImageId || rest.imageId;

    const MAX_MENU_ITEMS = 5;
    let remainingItems = MAX_MENU_ITEMS;
    const limitedCategories: Array<{
      title: string;
      items: Array<{
        id: string;
        name: string;
        price: number | undefined;
        isVeg: boolean;
        rating: string;
        isBestseller: boolean;
        description: string | undefined;
        imageUrl: string | undefined;
      }>;
    }> = [];

    for (const c of cats) {
      if (remainingItems <= 0) break;
      const catInfo = c.card?.card || c;
      const rawItems = Array.isArray(catInfo.itemCards)
        ? catInfo.itemCards.map((ic: any) => ic.card?.info || ic)
        : Array.isArray(catInfo.items)
        ? catInfo.items
        : [];

      if (rawItems.length === 0) continue;

      const slicedItems = rawItems.slice(0, remainingItems).map((it: any) => ({
        id: String(it.id || ""),
        name: String(it.name || "Item"),
        price:
          it.price !== undefined
            ? it.price > 1000
              ? Math.round(it.price / 100)
              : it.price
            : it.defaultPrice
            ? Math.round(it.defaultPrice / 100)
            : undefined,
        isVeg:
          it.isVeg === 1 ||
          it.isVeg === true ||
          it.itemAttribute?.vegClassifier === "VEG",
        rating: String(it.ratings?.aggregatedRating?.rating || it.rating || ""),
        isBestseller: Boolean(
          it.isBestseller ||
            it.ribbon?.text?.toLowerCase()?.includes("bestseller")
        ),
        description:
          typeof it.description === "string" && it.description.trim()
            ? it.description.trim().slice(0, 140)
            : undefined,
        imageUrl: resolveSwiggyImageUrl(it.imageUrl || it.image || it.imageId),
      }));

      remainingItems -= slicedItems.length;
      limitedCategories.push({
        title: String(catInfo.title || catInfo.name || "Category"),
        items: slicedItems,
      });
    }

    return {
      restaurant: {
        id: String(rest.id || rest.restaurantId || ""),
        name: String(rest.name || rest.restaurantName || "Restaurant"),
        rating: String(rest.avgRating || rest.rating || rest.avgRatingString || ""),
        deliveryTime: String(rest.slaString || rest.deliveryTime || rest.sla?.slaString || ""),
        costForTwo: String(rest.costForTwoMessage || rest.costForTwo || ""),
        locality: String(rest.locality || rest.areaName || rest.area || ""),
        cuisines: Array.isArray(rest.cuisines) ? rest.cuisines.slice(0, 4) : undefined,
        imageUrl: resolveSwiggyImageUrl(restImage),
      },
      categories: limitedCategories,
    };
  }

  if (toolName === "search_menu") {
    const payload = rawData.data || rawData;
    const rawItems = Array.isArray(payload.items) ? payload.items : [];
    const compactItems = rawItems.slice(0, 5).map((it: any) => ({
      menu_item_id: it.menu_item_id || it.id,
      name: it.name,
      price: it.price,
      isVeg: it.isVeg,
      rating: it.rating,
      restaurant_id: it.restaurant_id || it.restaurantId,
      restaurant_name: it.restaurant_name || it.restaurantName,
      ...(it.inStock !== undefined ? { inStock: it.inStock } : {}),
      ...(it.hasVariants ? { hasVariants: true } : {}),
      ...(it.hasAddons ? { hasAddons: true } : {}),
      ...(it.priceModel ? { priceModel: it.priceModel } : {}),
      ...(Array.isArray(it.variations) && it.variations.length > 0
        ? {
            variations: it.variations.slice(0, 6).map((v: any) => ({
              id: v.id,
              name: v.name,
              price: v.price,
              ...(v.groupId ? { groupId: v.groupId } : {}),
            })),
          }
        : {}),
      ...(Array.isArray(it.variantsV2) && it.variantsV2.length > 0
        ? {
            variantsV2: it.variantsV2.slice(0, 3).map((g: any) => ({
              groupId: g.groupId,
              name: g.name,
              variations: Array.isArray(g.variations)
                ? g.variations.slice(0, 5).map((v: any) => ({
                    id: v.id,
                    name: v.name,
                    price: v.price,
                    ...(v.dependsOn ? { dependsOn: v.dependsOn } : {}),
                  }))
                : [],
            })),
          }
        : {}),
      ...(Array.isArray(it.addons) && it.addons.length > 0
        ? {
            addons: it.addons.slice(0, 3).map((g: any) => ({
              groupId: g.groupId,
              groupName: g.groupName,
              minAddons: g.minAddons,
              maxAddons: g.maxAddons,
              choices: Array.isArray(g.choices)
                ? g.choices.slice(0, 5).map((c: any) => ({
                    id: c.id,
                    name: c.name,
                    price: c.price,
                  }))
                : [],
            })),
          }
        : {}),
    }));

    return {
      query: payload.query,
      ...(payload.restaurantIdOfAddedItem
        ? { restaurantIdOfAddedItem: payload.restaurantIdOfAddedItem }
        : {}),
      totalItems: payload.totalItems,
      hasMore: Boolean(payload.hasMore),
      ...(payload.nextOffset !== undefined ? { nextOffset: payload.nextOffset } : {}),
      items: compactItems,
    };
  }

  if (toolName === "get_food_cart" || toolName === "update_food_cart") {
    const outer = rawData.data || rawData;
    const cart = outer.data || outer;
    const items = Array.isArray(cart.items)
      ? cart.items.slice(0, 10).map((it: any) => ({
          menu_item_id: it.menu_item_id,
          name: it.name,
          quantity: it.quantity,
          is_veg: it.is_veg,
          final_price: it.final_price ?? it.total ?? it.subtotal,
          ...(it.in_stock !== undefined ? { in_stock: it.in_stock } : {}),
          ...(Array.isArray(it.variants) && it.variants.length > 0
            ? { variants: it.variants }
            : {}),
          ...(Array.isArray(it.addons) && it.addons.length > 0
            ? { addons: it.addons }
            : {}),
          ...(Array.isArray(it.valid_addons) && it.valid_addons.length > 0
            ? {
                valid_addons: it.valid_addons.slice(0, 3).map((g: any) => ({
                  groupId: g.groupId || g.group_id,
                  name: g.name,
                  minAddons: g.minAddons,
                  maxAddons: g.maxAddons,
                  choices: (g.choices || g.addons || []).slice(0, 5).map((c: any) => ({
                    id: c.id || c.variation_id || c.variationId,
                    name: c.name,
                    price: c.price,
                  })),
                })),
              }
            : {}),
        }))
      : [];

    const offers =
      cart.offers && Number(cart.offers.coupon_discount) > 0
        ? {
            coupon_applied: cart.offers.coupon_applied,
            coupon_discount: cart.offers.coupon_discount,
            ...(cart.offers.free_delivery_applied ? { free_delivery_applied: true } : {}),
          }
        : undefined;

    return {
      ...(cart.cart_id ? { cart_id: cart.cart_id } : {}),
      ...(outer.addressId ? { addressId: outer.addressId } : {}),
      restaurant: cart.restaurant
        ? {
            id: cart.restaurant.id,
            name: cart.restaurant.name,
            ...(cart.restaurant.area ? { area: cart.restaurant.area } : {}),
          }
        : null,
      items,
      item_count: cart.item_count ?? items.length,
      ...(cart.pricing ? { pricing: cart.pricing } : {}),
      ...(offers ? { offers } : {}),
      ...(cart.modifier_issue ? { modifier_issue: cart.modifier_issue } : {}),
      ...(outer.statusMessage ? { statusMessage: outer.statusMessage } : {}),
    };
  }

  if (toolName === "flush_food_cart") {
    const payload = rawData.data || rawData;
    return {
      success: payload.success ?? true,
      message: payload.message || payload.statusMessage || "Food cart cleared.",
    };
  }

  return rawData;
}

/**
 * Extracts and parses payload from MCP response if wrapped in content[].text or structuredContent
 */
function extractMcpPayload(rawJson: any): unknown {
  if (!rawJson) return null;

  // If MCP returns structuredContent directly
  if (rawJson.result?.structuredContent) {
    return {
      ...rawJson.result,
      ...rawJson.result.structuredContent,
    };
  }

  // If MCP returns standard result.content text block
  if (rawJson.result?.content && Array.isArray(rawJson.result.content)) {
    const textItem = rawJson.result.content.find((c: any) => c.type === "text" && c.text);
    if (textItem) {
      try {
        const parsed = JSON.parse(textItem.text);
        return {
          ...rawJson.result,
          ...parsed,
        };
      } catch {
        // Not a JSON string, retain as is
      }
    }
  }

  return rawJson.result !== undefined ? rawJson.result : rawJson;
}

/**
 * Executes the Swiggy MCP API call and sanitizes the response.
 * Endpoint: POST https://mcp.swiggy.com/food
 * Headers: Accept: application/json, text/event-stream; Content-Type: application/json
 * Auth: Bearer user_access_token
 */
export async function executeSwiggyApi(
  toolName: SwiggyToolName,
  parameters: Record<string, unknown> = {},
  accessToken: string,
  userLocation?: { latitude: number; longitude: number }
): Promise<{ success: boolean; data: unknown; error?: string }> {
  const toolConfig = SWIGGY_REGISTRY[toolName];
  if (!toolConfig) {
    return {
      success: false,
      data: null,
      error: `Unknown tool in registry: ${toolName}`,
    };
  }

  const endpointUrl = process.env.SWIGGY_MCP_SERVER_URL || "https://mcp.swiggy.com/food";

  try {
    const effectiveParams = { ...parameters };
    if (toolName === "get_addresses") {
      // Swiggy MCP get_addresses strictly accepts pagination: page, pageSize.
      // Do not send latitude/longitude in the remote API arguments.
      delete effectiveParams.latitude;
      delete effectiveParams.longitude;
      if (effectiveParams.page === undefined) effectiveParams.page = 1;
      if (effectiveParams.pageSize === undefined) effectiveParams.pageSize = 5;
    }

    if (toolName === "search_restaurants" || toolName === "search_menu") {
      if (typeof effectiveParams.query === "string") {
        effectiveParams.query = cleanQuery(effectiveParams.query);
      }
    }

    if (
      (toolName === "search_restaurants" ||
        toolName === "search_menu" ||
        toolName === "get_food_cart" ||
        toolName === "update_food_cart") &&
      !effectiveParams.addressId &&
      accessToken
    ) {
      const match = findBestMatchingAddress(String(effectiveParams.query || ""), accessToken, userLocation);
      if (match?.addressId) {
        effectiveParams.addressId = match.addressId;
      }
    }

    const payload = {
      jsonrpc: "2.0",
      method: "tools/call",
      params: {
        name: toolName,
        arguments: effectiveParams,
      },
      id: 1,
    };

    const response = await fetch(endpointUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error(`Swiggy MCP [${toolName}] returned HTTP ${response.status}: ${errText}`);
      return {
        success: false,
        data: null,
        error: `Swiggy MCP API error (${response.status}): ${errText || response.statusText}`,
      };
    }

    const rawJson = await response.json();

    // 1. Extract payload from standard MCP structure if present
    const extracted = extractMcpPayload(rawJson);

    // 2. Recursively clean unnecessary fields based on registry config
    const cleaned = sanitizeData(extracted, toolConfig.fieldsToRemove);

    if (toolName === "get_addresses" && accessToken) {
      const userCoords =
        userLocation ||
        (parameters.latitude !== undefined && parameters.longitude !== undefined
          ? { latitude: Number(parameters.latitude), longitude: Number(parameters.longitude) }
          : undefined);
      updateAddressCacheFromData(accessToken, cleaned, userCoords);
    }

    const queryForCompaction =
      toolName === "search_restaurants" && typeof effectiveParams.query === "string"
        ? effectiveParams.query
        : undefined;
    const compacted = compactToolData(toolName, cleaned, queryForCompaction);

    return {
      success: true,
      data: compacted,
    };
  } catch (error: any) {
    console.error(`Swiggy MCP [${toolName}] request failed: ${error?.message}`);
    return {
      success: false,
      data: null,
      error: error?.message || "Failed to communicate with Swiggy MCP server",
    };
  }
}
