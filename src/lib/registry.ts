import { z } from "zod";

export interface SwiggyApiToolConfig<TSchema extends z.ZodTypeAny = z.ZodTypeAny> {
  name: string;
  description: string;
  schema: TSchema;
  fieldsToRemove: string[];
}

/**
 * Swiggy MCP API Registry
 * Declarative catalog containing rich endpoint metadata, Zod schemas, and descriptions.
 * The planner LLM reads these descriptions to dynamically detect user intent and extract clean parameters.
 */
export const SWIGGY_REGISTRY = {
  get_addresses: {
    name: "get_addresses",
    description: "List saved delivery addresses. Use only when user asks to view/change addresses.",
    schema: z.object({
      page: z.number().optional().describe("Page (default 1)"),
      pageSize: z.number().optional().describe("Page size (default 5)"),
    }),
    fieldsToRemove: ["_meta", "content", "phoneNumber", "resolution", "jsonrpc"],
  },

  search_restaurants: {
    name: "search_restaurants",
    description: "Search restaurants or cuisines. Pass clean food/restaurant name in query.",
    schema: z.object({
      query: z.string().describe("Clean food, cuisine, or restaurant name (no filler)."),
      addressId: z.string().optional().describe("Optional address ID."),
    }),
    fieldsToRemove: ["_meta", "content", "nextOffset", "jsonrpc"],
  },

  get_restaurant_menu: {
    name: "get_restaurant_menu",
    description: "Get menu for a restaurantId. If unknown, call search_restaurants first.",
    schema: z.object({
      restaurantId: z.string().describe("Restaurant ID"),
      addressId: z.string().optional().describe("Optional address ID"),
      page: z.number().optional().describe("Page (default 1)"),
      pageSize: z.number().optional().describe("Categories per page (max 5)"),
    }),
    fieldsToRemove: [
      "_meta",
      "content",
      "totalCategories",
      "page",
      "pageSize",
      "jsonrpc",
    ],
  },

  search_menu: {
    name: "search_menu",
    description: "Search specific dishes across restaurants or within restaurantIdOfAddedItem.",
    schema: z.object({
      query: z.string().describe("Dish name"),
      addressId: z.string().optional(),
      restaurantIdOfAddedItem: z.string().optional().describe("Scope to restaurant ID"),
      vegFilter: z.union([z.literal(0), z.literal(1)]).optional().describe("1 for veg only"),
      offset: z.number().optional(),
    }),
    fieldsToRemove: [
      "_meta",
      "content",
      "jsonrpc",
      "imageUrl",
      "totalRatings",
    ],
  },

  get_food_cart: {
    name: "get_food_cart",
    description: "Get current food delivery cart items and totals.",
    schema: z.object({
      addressId: z.string().optional(),
      restaurantName: z.string().optional(),
    }),
    fieldsToRemove: [
      "_meta",
      "content",
      "jsonrpc",
      "imageUrl",
      "iconUrl",
      "markdown",
      "gpoError",
      "availablePaymentMethods",
      "paymentOptions",
    ],
  },

  update_food_cart: {
    name: "update_food_cart",
    description: "Add/update cart items. Use exact restaurantId, menu_item_id, and variants or variantsV2.",
    schema: z.object({
      restaurantId: z.string(),
      cartItems: z.array(
        z.object({
          menu_item_id: z.string(),
          quantity: z.number(),
          variants: z.array(z.record(z.string(), z.unknown())).optional(),
          variantsV2: z.array(z.record(z.string(), z.unknown())).optional(),
          addons: z.array(z.record(z.string(), z.unknown())).optional(),
        })
      ),
      addressId: z.string().optional(),
      restaurantName: z.string().optional(),
      cutleryOptIn: z.boolean().optional(),
    }),
    fieldsToRemove: [
      "_meta",
      "content",
      "jsonrpc",
      "imageUrl",
      "iconUrl",
      "availablePaymentMethods",
      "paymentOptions",
    ],
  },

  flush_food_cart: {
    name: "flush_food_cart",
    description: "Clear all items from the food cart.",
    schema: z.object({}),
    fieldsToRemove: ["_meta", "content", "jsonrpc"],
  },
} as const;

export type SwiggyToolName = keyof typeof SWIGGY_REGISTRY;

