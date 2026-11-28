/**
 * In-memory Address Cache with 30-minute Time-To-Live (TTL).
 * Caches ALL cleaned delivery addresses for the authenticated user to enable
 * instant partial and semantic address matching without redundant get_addresses API calls.
 */

export interface CleanedAddressItem {
  addressId: string;
  label: string;
  formattedAddress: string;
  latitude?: number;
  longitude?: number;
  isPrimary?: boolean;
}

export interface CachedAddressData {
  addresses: CleanedAddressItem[];
  primaryAddressId: string;
  timestamp: number;
}

// 30 minutes in milliseconds
export const ADDRESS_CACHE_EXPIRY_MS = 30 * 60 * 1000;

// Map of accessToken -> CachedAddressData
const addressCache = new Map<string, CachedAddressData>();

/**
 * Retrieves the cached address data for a token if within the 30-minute validity window.
 */
export function getCachedAddresses(token: string): CachedAddressData | null {
  if (!token) return null;

  const cached = addressCache.get(token);
  if (!cached) return null;

  const age = Date.now() - cached.timestamp;
  if (age > ADDRESS_CACHE_EXPIRY_MS) {
    // Expired (> 30 minutes)
    addressCache.delete(token);
    return null;
  }

  return cached;
}

/**
 * Backward-compatible single address getter (returns the primary address).
 */
export function getCachedAddress(token: string): { addressId: string; label?: string; formattedAddress?: string; timestamp: number } | null {
  const data = getCachedAddresses(token);
  if (!data || data.addresses.length === 0) return null;

  const primary = data.addresses[0];
  return {
    addressId: primary.addressId,
    label: primary.label,
    formattedAddress: primary.formattedAddress,
    timestamp: data.timestamp,
  };
}

/**
 * Extracts and stores ALL cleaned addresses from get_addresses response data
 * with a fresh 30-minute timestamp.
 */
export function updateAddressCacheFromData(
  token: string,
  data: unknown,
  userCoords?: { latitude: number; longitude: number }
): CachedAddressData | null {
  if (!token || !data) return null;

  try {
    const rawList = Array.isArray(data)
      ? data
      : (data as any)?.addresses ||
        (data as any)?.structuredContent?.addresses ||
        (data as any)?.data?.addresses ||
        (data as any)?.data ||
        [];

    if (!Array.isArray(rawList) || rawList.length === 0) {
      return null;
    }

    const cleanedAddresses: CleanedAddressItem[] = [];

    rawList.forEach((item: any, idx: number) => {
      const addressId = item.id || item.addressId || item.address_id || item.id_;
      if (addressId) {
        const label =
          item.label ||
          item.addressType ||
          item.name ||
          item.title ||
          item.tag ||
          (idx === 0 ? "Home" : "Saved Location");
        const formattedAddress =
          item.formattedAddress ||
          item.addressLine ||
          item.address ||
          item.displayAddress ||
          item.area ||
          item.landmark ||
          "";

        const rawLat =
          item.latitude ??
          item.lat ??
          item.location?.lat ??
          item.location?.latitude ??
          item.geometry?.location?.lat;
        const rawLng =
          item.longitude ??
          item.lng ??
          item.long ??
          item.location?.lng ??
          item.location?.longitude ??
          item.geometry?.location?.lng;
        const lat =
          rawLat !== undefined && rawLat !== null && !isNaN(Number(rawLat))
            ? Number(rawLat)
            : undefined;
        const lng =
          rawLng !== undefined && rawLng !== null && !isNaN(Number(rawLng))
            ? Number(rawLng)
            : undefined;

        cleanedAddresses.push({
          addressId: String(addressId),
          label: String(label),
          formattedAddress: String(formattedAddress),
          ...(lat !== undefined ? { latitude: lat } : {}),
          ...(lng !== undefined ? { longitude: lng } : {}),
          isPrimary: idx === 0,
        });
      }
    });

    if (cleanedAddresses.length > 0) {
      // If coordinates are provided, prioritize/sort the nearest delivery address first
      if (userCoords?.latitude !== undefined && userCoords?.longitude !== undefined) {
        cleanedAddresses.sort((a, b) => {
          if (a.latitude !== undefined && a.longitude !== undefined && b.latitude !== undefined && b.longitude !== undefined) {
            const distA = calculateDistanceKm(userCoords.latitude, userCoords.longitude, a.latitude, a.longitude);
            const distB = calculateDistanceKm(userCoords.latitude, userCoords.longitude, b.latitude, b.longitude);
            return distA - distB;
          }
          return 0;
        });
      }

      const cacheEntry: CachedAddressData = {
        addresses: cleanedAddresses,
        primaryAddressId: cleanedAddresses[0].addressId,
        timestamp: Date.now(),
      };
      addressCache.set(token, cacheEntry);
      return cacheEntry;
    }
  } catch (err) {
    console.warn("Failed to extract addresses for cache:", err);
  }

  return null;
}

/**
 * Calculates straight-line distance in kilometers between two coordinates using the Haversine formula.
 */
export function calculateDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * Finds the nearest saved address to given user coordinates.
 */
export function findNearestAddress(
  coords: { latitude: number; longitude: number },
  token: string
): { address: CleanedAddressItem; distanceKm: number } | null {
  const cached = getCachedAddresses(token);
  if (!cached || cached.addresses.length === 0) return null;

  let nearest: CleanedAddressItem | null = null;
  let minDistance = Infinity;

  for (const addr of cached.addresses) {
    if (addr.latitude !== undefined && addr.longitude !== undefined) {
      const dist = calculateDistanceKm(
        coords.latitude,
        coords.longitude,
        addr.latitude,
        addr.longitude
      );
      if (dist < minDistance) {
        minDistance = dist;
        nearest = addr;
      }
    }
  }

  if (nearest) {
    return {
      address: nearest,
      distanceKm: Math.round(minDistance * 10) / 10,
    };
  }

  return { address: cached.addresses[0], distanceKm: 0 };
}

/**
 * Helper to perform partial string matching or proximity matching on cached addresses.
 * 1. Matches by explicit label ("work", "office", "home") or locality keywords if specified in query.
 * 2. If no location specified in query, uses user's coordinates to select the NEAREST address automatically.
 * 3. Fallback to primary address.
 */
export function findBestMatchingAddress(
  query: string,
  token: string,
  userCoords?: { latitude: number; longitude: number }
): CleanedAddressItem | null {
  const cached = getCachedAddresses(token);
  if (!cached || cached.addresses.length === 0) return null;

  const q = query.toLowerCase();

  // 1. Check explicit label match (e.g. "office" -> Work, "home", "work")
  for (const addr of cached.addresses) {
    const label = addr.label.toLowerCase();
    if (q.includes(label)) return addr;
    if (label.includes("work") && q.includes("office")) return addr;
    if (
      label.includes("home") &&
      (q.includes("house") || q.includes("flat") || q.includes("my place"))
    ) {
      return addr;
    }
  }

  // 2. Check explicit area/locality name in query
  const words = q.split(/[\s,]+/).filter((w) => w.length > 3);
  for (const addr of cached.addresses) {
    const fullAddr = addr.formattedAddress.toLowerCase();
    if (words.some((word) => fullAddr.includes(word))) {
      return addr;
    }
  }

  // 3. Proximity check: If user coordinates provided, pick the NEAREST address automatically
  if (userCoords && userCoords.latitude && userCoords.longitude) {
    const nearest = findNearestAddress(userCoords, token);
    if (nearest?.address) {
      return nearest.address;
    }
  }

  // 4. Fallback to primary address
  return cached.addresses[0];
}

/**
 * Formats all cached addresses into clear markdown lines for the LLM prompt.
 * If user coordinates are provided, marks the nearest address as the automatic default.
 */
export function formatCachedAddressesForPrompt(
  cached: CachedAddressData,
  userCoords?: { latitude: number; longitude: number }
): string {
  let nearestAddr = cached.addresses[0];
  let nearestDistKm = 0;

  if (userCoords && userCoords.latitude && userCoords.longitude) {
    let minDist = Infinity;
    for (const a of cached.addresses) {
      if (a.latitude !== undefined && a.longitude !== undefined) {
        const d = calculateDistanceKm(
          userCoords.latitude,
          userCoords.longitude,
          a.latitude,
          a.longitude
        );
        if (d < minDist) {
          minDist = d;
          nearestAddr = a;
          nearestDistKm = Math.round(d * 10) / 10;
        }
      }
    }
  }

  const otherAddresses = cached.addresses.filter(
    (a) => a.addressId !== nearestAddr.addressId
  );
  const otherLines = otherAddresses.map(
    (a) => `- [${a.label}] (${a.addressId}): "${a.formattedAddress}"`
  );

  return (
    `### CURRENT USER LOCATION & DELIVERY CONTEXT:\n` +
    `- Nearest Delivery Address (Selected by coordinates): [${nearestAddr.label}] - "${nearestAddr.formattedAddress}"\n` +
    `- Address ID: "${nearestAddr.addressId}"${nearestDistKm ? ` (~${nearestDistKm} km away)` : ""}\n` +
    `- Status: Active delivery location for food & restaurant searches.\n` +
    (otherLines.length > 0
      ? `\n### Alternate Saved Addresses (only used if user explicitly asks for them):\n${otherLines.join("\n")}\n`
      : "")
  );
}

/**
 * Clears the cached addresses for a token.
 */
export function clearCachedAddress(token: string): void {
  if (token) {
    addressCache.delete(token);
  }
}
