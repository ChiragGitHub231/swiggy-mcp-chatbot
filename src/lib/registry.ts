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
    description:
      "Fetches the registered delivery addresses for the logged-in user. Use this tool ONLY when the user explicitly asks to view, check, list, or manage their delivery locations (e.g., 'What are my addresses?', 'Where can I deliver?'). Do NOT invoke this tool for food or restaurant searches, because the user's active delivery address is already provided in the system context.",
    schema: z.object({
      page: z
        .number()
        .optional()
        .describe("Page number for address pagination (default: 1)"),
      pageSize: z
        .number()
        .optional()
        .describe("Number of addresses per page (default: 5)"),
    }),
    fieldsToRemove: ["_meta", "content", "phoneNumber", "resolution", "jsonrpc"],
  },

  search_restaurants: {
    name: "search_restaurants",
    description:
      "Searches restaurants, food items, cuisines, and dishes on Swiggy. Invoke this tool whenever the user wants to find, order, recommend, or explore food (e.g., pizza, biryani, burgers, Chinese, desserts) or discover places to eat. The user's active delivery location is automatically applied, so you do NOT need to ask the user for an address before searching.",
    schema: z.object({
      query: z
        .string()
        .describe(
          "The clean food item, dish, cuisine, or restaurant name extracted from the user's request (e.g. 'pizza', 'biryani', 'Cheelizza', 'Domino\\'s'). If the user is asking for a restaurant menu (e.g. 'show me menu of chilliza'), extract ONLY the restaurant name (e.g. 'chilliza'). Never include conversational phrases like 'show me menu of', 'menu of', 'find restaurant for', 'places near me', 'suggest me', or 'order'."
        ),
      addressId: z
        .string()
        .optional()
        .describe(
          "Optional Swiggy address ID. Leave blank to automatically deliver to the active nearest address in the session context, unless the user explicitly requested a different saved address (e.g. 'at home' or 'to office')."
        ),
    }),
    fieldsToRemove: ["_meta", "content", "nextOffset", "jsonrpc"],
  },

  get_restaurant_menu: {
    name: "get_restaurant_menu",
    description:
      "Fetches the detailed categorized menu, food items, prices, veg/non-veg indicators, and ratings for a specific restaurant. Use this when the user asks for a restaurant's menu, food options, or what a restaurant serves (e.g. 'show me menu of Cheelizza', 'Domino's menu', 'menu of chilliza'). If the restaurantId is not known, first invoke 'search_restaurants' with the clean restaurant name to retrieve its restaurantId, then immediately invoke this tool with that restaurantId.",
    schema: z.object({
      restaurantId: z
        .string()
        .describe("The unique restaurant ID to fetch the menu for (obtained from search_restaurants or context)"),
      addressId: z
        .string()
        .optional()
        .describe(
          "Optional delivery address ID. If omitted, the active nearest address is used automatically."
        ),
      latitude: z
        .number()
        .optional()
        .describe(
          "Optional user latitude coordinate for delivery location verification."
        ),
      longitude: z
        .number()
        .optional()
        .describe(
          "Optional user longitude coordinate for delivery location verification."
        ),
      page: z
        .number()
        .optional()
        .describe("Page number for pagination (default: 1)"),
      pageSize: z
        .number()
        .optional()
        .describe("Number of categories per page (default: 5, max: 5)"),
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
} as const;

export type SwiggyToolName = keyof typeof SWIGGY_REGISTRY;

