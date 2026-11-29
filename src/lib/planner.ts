import { ChatGroq } from "@langchain/groq";
import { tool } from "@langchain/core/tools";
import {
  SystemMessage,
  HumanMessage,
  AIMessage,
  ToolMessage,
  BaseMessage,
} from "@langchain/core/messages";

import { SWIGGY_REGISTRY, SwiggyToolName } from "./registry";
import { executeSwiggyApi, cleanQuery } from "./executor";
import { formatResponseWithLLM, fallbackFormatResponse } from "./formatter";
import type {
  PlanExecutionResult,
  RestaurantCardItem,
  RestaurantMenuData,
  FoodCartData,
} from "./types";
import {
  getCachedAddresses,
  findBestMatchingAddress,
  formatCachedAddressesForPrompt,
  calculateDistanceKm,
  CachedAddressData,
} from "./address-cache";

export interface ChatHistoryItem {
  role: "user" | "assistant" | "system";
  content: string;
}

const PLANNER_BASE_SYSTEM_PROMPT = `Swiggy Food Assistant Planner. Pick the right tool and extract clean arguments.
Rules:
- Restaurant/cuisine search -> 'search_restaurants' with clean query (no filler).
- Restaurant menu / options / dish price at a restaurant -> 'get_restaurant_menu' or 'search_menu' (with restaurantIdOfAddedItem). If restaurantId unknown, call 'search_restaurants' with clean restaurant name first, then fetch the menu/dish.
- Specific dish search -> 'search_menu' (vegFilter=1 if veg-only).
- Order / add dish to cart (e.g. "add X", "place order of X from Y", or replying with a dish/quantity after assistant asked which item to add):
  1. If restaurantId is unknown, call 'search_restaurants' with the restaurant name to get restaurantId.
  2. Call 'search_menu' with query=<dish> and restaurantIdOfAddedItem=<restaurantId> (do NOT use 'get_restaurant_menu' for dish lookup) to get menu_item_id.
  3. Call 'update_food_cart' with exact restaurantId, menu_item_id, quantity (default 1), and variants/variantsV2 if required.
- Cart: 'get_food_cart' to view, 'flush_food_cart' to clear.
- Addresses: 'get_addresses' only when user asks to view/change delivery locations. Active address is applied automatically.
- Comparison / recommendation questions (e.g. "compare A and B", "which one is best") -> if details are not in chat text, call 'search_restaurants' (not 'search_menu') to get ratings, cost for two, and locality for the restaurants, then reply in 3-4 short bullets + a 1-line recommendation (<=80 words).
- Greetings/general questions -> reply briefly without tools.
- Never display "(Ad)" tags or ask for internal IDs.`;

/**
 * Builds LangChain dynamic tools from the Registry, bound to the provided accessToken.
 */
export function buildLangChainTools(
  accessToken: string,
  cachedData?: CachedAddressData | null,
  userLocation?: { latitude: number; longitude: number }
) {
  const getAddresses = tool(
    async ({ page, pageSize }: { page?: number; pageSize?: number } = {}) => {
      const params: Record<string, unknown> = {
        page: page || 1,
        pageSize: pageSize || 5,
      };

      const result = await executeSwiggyApi("get_addresses", params, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to fetch addresses" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.get_addresses.name,
      description: SWIGGY_REGISTRY.get_addresses.description,
      schema: SWIGGY_REGISTRY.get_addresses.schema,
    }
  );

  const searchRestaurants = tool(
    async ({ query, addressId }) => {
      let effectiveAddressId: string = addressId || "";

      // Fallback: auto-match from cached addresses (nearest by default based on coordinates)
      if (!effectiveAddressId && accessToken) {
        const match = findBestMatchingAddress(query, accessToken, userLocation);
        effectiveAddressId = match?.addressId || "";
      }
      if (!effectiveAddressId && cachedData?.addresses?.length) {
        effectiveAddressId = cachedData.addresses[0].addressId;
      }
      if (!effectiveAddressId) {
        effectiveAddressId = "work_addr_vadodara_sanskar";
      }

      const cleanFoodQuery = (query || "").trim();
      const result = await executeSwiggyApi(
        "search_restaurants",
        { query: cleanFoodQuery, addressId: effectiveAddressId },
        accessToken,
        userLocation
      );
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to search restaurants" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.search_restaurants.name,
      description: SWIGGY_REGISTRY.search_restaurants.description,
      schema: SWIGGY_REGISTRY.search_restaurants.schema,
    }
  );

  const getRestaurantMenu = tool(
    async ({ restaurantId, addressId, page, pageSize }) => {
      let effectiveAddressId: string = addressId || "";

      // Fallback: auto-match from cached addresses (nearest by default)
      if (!effectiveAddressId && accessToken) {
        const match = findBestMatchingAddress("", accessToken, userLocation);
        effectiveAddressId = match?.addressId || "";
      }
      if (!effectiveAddressId && cachedData?.addresses?.length) {
        effectiveAddressId = cachedData.addresses[0].addressId;
      }
      if (!effectiveAddressId) {
        effectiveAddressId = "work_addr_vadodara_sanskar";
      }

      const params: Record<string, unknown> = { restaurantId };
      if (effectiveAddressId) params.addressId = effectiveAddressId;
      if (page !== undefined) params.page = page;
      if (pageSize !== undefined) params.pageSize = pageSize;

      const result = await executeSwiggyApi("get_restaurant_menu", params, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to fetch restaurant menu" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.get_restaurant_menu.name,
      description: SWIGGY_REGISTRY.get_restaurant_menu.description,
      schema: SWIGGY_REGISTRY.get_restaurant_menu.schema,
    }
  );

  const resolveAddressId = (addressId?: string, queryText = "") => {
    if (addressId) return addressId;
    if (accessToken) {
      const match = findBestMatchingAddress(queryText, accessToken, userLocation);
      if (match?.addressId) return match.addressId;
    }
    return cachedData?.primaryAddressId || cachedData?.addresses?.[0]?.addressId || "";
  };

  const searchMenu = tool(
    async ({ query, addressId, restaurantIdOfAddedItem, vegFilter, offset }) => {
      const params: Record<string, unknown> = { query: (query || "").trim() };
      const effectiveAddressId = resolveAddressId(addressId, query);
      if (effectiveAddressId) params.addressId = effectiveAddressId;
      if (restaurantIdOfAddedItem) params.restaurantIdOfAddedItem = restaurantIdOfAddedItem;
      if (vegFilter !== undefined) params.vegFilter = vegFilter;
      if (offset !== undefined) params.offset = offset;

      const result = await executeSwiggyApi("search_menu", params, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to search menu items" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.search_menu.name,
      description: SWIGGY_REGISTRY.search_menu.description,
      schema: SWIGGY_REGISTRY.search_menu.schema,
    }
  );

  const getFoodCart = tool(
    async ({ addressId, restaurantName } = {}) => {
      const params: Record<string, unknown> = {};
      const effectiveAddressId = resolveAddressId(addressId);
      if (effectiveAddressId) params.addressId = effectiveAddressId;
      if (restaurantName) params.restaurantName = restaurantName;

      const result = await executeSwiggyApi("get_food_cart", params, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to fetch food cart" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.get_food_cart.name,
      description: SWIGGY_REGISTRY.get_food_cart.description,
      schema: SWIGGY_REGISTRY.get_food_cart.schema,
    }
  );

  const updateFoodCart = tool(
    async ({ restaurantId, cartItems, addressId, restaurantName, cutleryOptIn }) => {
      const params: Record<string, unknown> = { restaurantId, cartItems };
      const effectiveAddressId = resolveAddressId(addressId);
      if (effectiveAddressId) params.addressId = effectiveAddressId;
      if (restaurantName) params.restaurantName = restaurantName;
      if (cutleryOptIn !== undefined) params.cutleryOptIn = cutleryOptIn;

      const result = await executeSwiggyApi("update_food_cart", params, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to update food cart" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.update_food_cart.name,
      description: SWIGGY_REGISTRY.update_food_cart.description,
      schema: SWIGGY_REGISTRY.update_food_cart.schema,
    }
  );

  const flushFoodCart = tool(
    async () => {
      const result = await executeSwiggyApi("flush_food_cart", {}, accessToken, userLocation);
      if (!result.success) {
        return JSON.stringify({ error: result.error || "Failed to clear food cart" });
      }
      return JSON.stringify(result.data);
    },
    {
      name: SWIGGY_REGISTRY.flush_food_cart.name,
      description: SWIGGY_REGISTRY.flush_food_cart.description,
      schema: SWIGGY_REGISTRY.flush_food_cart.schema,
    }
  );

  return [
    getAddresses,
    searchRestaurants,
    getRestaurantMenu,
    searchMenu,
    getFoodCart,
    updateFoodCart,
    flushFoodCart,
  ];
}

/**
 * Orchestrates planning, tool selection, multi-turn tool calling, and formatting.
 * Optimizations:
 * 1. Checks 30-min cached addresses (all cleaned locations) to enable partial/semantic matching & avoid redundant get_addresses.
 * 2. Uses the turn's generated content directly to eliminate redundant 4th formatting calls.
 */
function extractStructuredData(
  toolName: SwiggyToolName | null,
  data: unknown
): Pick<PlanExecutionResult, "restaurantsData" | "menuData" | "cartData"> {
  if (!toolName || !data || typeof data !== "object") return {};

  if (toolName === "search_restaurants") {
    const restaurants = (data as { restaurants?: RestaurantCardItem[] }).restaurants;
    if (Array.isArray(restaurants) && restaurants.length > 0) {
      return { restaurantsData: restaurants.slice(0, 5) };
    }
  }

  if (toolName === "get_restaurant_menu") {
    const menu = data as RestaurantMenuData;
    if (menu.restaurant && Array.isArray(menu.categories)) {
      return { menuData: menu };
    }
  }

  if (toolName === "get_food_cart" || toolName === "update_food_cart") {
    const cart = data as FoodCartData;
    if (Array.isArray(cart.items)) {
      return { cartData: cart };
    }
  }

  return {};
}

export async function planAndExecuteQuery(
  userQuery: string,
  history: ChatHistoryItem[] = [],
  accessToken: string = "",
  userLocation?: { latitude: number; longitude: number }
): Promise<PlanExecutionResult> {
  const apiKey = process.env.GROQ_API_KEY;

  // Rule-based heuristic fallback if no Groq API Key is configured
  if (!apiKey) {
    return runHeuristicPlan(userQuery, accessToken, userLocation, history);
  }

  try {
    const groqModelName = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
    const model = new ChatGroq({
      apiKey,
      model: groqModelName,
      temperature: 0.1, // Low temperature for deterministic planning
      maxTokens: 350, // Cap output tokens to stay well within 8k TPM
    });

    // Ensure user's delivery addresses are pre-loaded from endpoint with coordinates
    let cachedData = getCachedAddresses(accessToken);
    if (!cachedData && accessToken) {
      const addrRes = await executeSwiggyApi("get_addresses", { page: 1, pageSize: 5 }, accessToken, userLocation);
      if (addrRes.success) {
        cachedData = getCachedAddresses(accessToken);
      }
    }

    // If cachedData exists and userLocation coordinates are available, sort by proximity
    if (cachedData && userLocation?.latitude !== undefined && userLocation?.longitude !== undefined) {
      cachedData.addresses.sort((a, b) => {
        if (a.latitude !== undefined && a.longitude !== undefined && b.latitude !== undefined && b.longitude !== undefined) {
          const distA = calculateDistanceKm(userLocation.latitude, userLocation.longitude, a.latitude, a.longitude);
          const distB = calculateDistanceKm(userLocation.latitude, userLocation.longitude, b.latitude, b.longitude);
          return distA - distB;
        }
        return 0;
      });
      cachedData.primaryAddressId = cachedData.addresses[0].addressId;
    }

    const tools = buildLangChainTools(accessToken, cachedData, userLocation);
    const modelWithTools = model.bindTools(tools);

    // Build dynamic system prompt injecting all cached addresses with nearest pre-selected
    let dynamicSystemPrompt = PLANNER_BASE_SYSTEM_PROMPT;
    if (cachedData && cachedData.addresses.length > 0) {
      dynamicSystemPrompt += `\n\n${formatCachedAddressesForPrompt(cachedData, userLocation)}`;
    } else {
      dynamicSystemPrompt += `\n\n### CURRENT USER LOCATION & DELIVERY CONTEXT:\n- Active Delivery Location: Registered user address (nearest coordinates).\n- Address ID: "work_addr_vadodara_sanskar"\n- Status: Active delivery location for food & restaurant searches. Search restaurants immediately without asking for an address.\n`;
    }

    // Convert conversation history into LangChain messages
    const messages: BaseMessage[] = [new SystemMessage(dynamicSystemPrompt)];

    // Exclude the current query from history if it was already appended at the tail by the client
    const pastHistory = history.filter((h, idx) => {
      if (idx === history.length - 1 && h.role === "user" && h.content.trim() === userQuery.trim()) {
        return false;
      }
      return true;
    });

    // Keep only the most recent 2 messages (last exchange) with 250-char assistant cap to stay under 8k TPM
    const recentHistory = pastHistory.slice(-2);

    for (const h of recentHistory) {
      let content = h.content;
      if (h.role === "assistant" && content.length > 250) {
        content = content.slice(0, 250) + "...";
      }
      if (h.role === "user") {
        messages.push(new HumanMessage(content));
      } else if (h.role === "assistant") {
        messages.push(new AIMessage(content));
      }
    }

    messages.push(new HumanMessage(userQuery));

    const lastAssistantMsg =
      [...pastHistory].reverse().find((h) => h.role === "assistant")?.content || "";
    const isQuestionOrComparison =
      /\?|\b(compare|which|best|better|vs|versus|tell me|price|cost|how much|menu|options)\b/i.test(
        userQuery
      );
    const isShortReply = userQuery.trim().split(/\s+/).length <= 5;
    const isFollowUpCartSelection =
      !isQuestionOrComparison &&
      isShortReply &&
      /which one|add (it )?to your (order|cart)|what quantity|let me know the name/i.test(
        lastAssistantMsg
      );

    // Tool calling execution loop (supports up to 4 iterations for chained tools)
    let maxTurns = 4;
    let lastToolExecuted: SwiggyToolName | null = null;
    let lastCleanedData: unknown = null;

    while (maxTurns > 0) {
      maxTurns--;

      const response = await modelWithTools.invoke(messages);
      messages.push(response);

      // Check if the LLM decided to call any tools
      if (!response.tool_calls || response.tool_calls.length === 0) {
        const content = typeof response.content === "string" ? response.content.trim() : "";

        // Chaining guard: If the user explicitly asked for a restaurant menu, but the last tool executed was search_restaurants,
        // automatically proceed to fetch the restaurant's menu using the matching restaurant ID from the search results!
        if (
          userQuery.toLowerCase().includes("menu") &&
          lastToolExecuted === "search_restaurants" &&
          lastCleanedData
        ) {
          const list =
            (lastCleanedData as any)?.restaurants ||
            (Array.isArray(lastCleanedData) ? lastCleanedData : []);
          if (list.length > 0 && (list[0].id || list[0].restaurantId)) {
            const restId = list[0].id || list[0].restaurantId;
            const menuRes = await executeSwiggyApi(
              "get_restaurant_menu",
              { restaurantId: restId, pageSize: 5 },
              accessToken,
              userLocation
            );
            if (menuRes.success && menuRes.data) {
              const structured = extractStructuredData("get_restaurant_menu", menuRes.data);
              if (structured.menuData) {
                return {
                  content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
                  ...structured,
                };
              }
              return {
                content: await formatResponseWithLLM("get_restaurant_menu", menuRes.data, userQuery),
              };
            }
          }
        }

        const structured = extractStructuredData(lastToolExecuted, lastCleanedData);

        // If the model generated a response directly, return it with any structured cards
        if (content) {
          return { content, ...structured };
        }

        // If response content was empty despite executing a tool, fallback to formatter
        if (lastToolExecuted && lastCleanedData) {
          const isAnalytical =
            /\b(compare|which|best|better|vs|versus|price|cost|how\s+much|cheapest|recommend)\b/i.test(
              userQuery
            );
          if (isAnalytical) {
            return {
              content: await formatResponseWithLLM(lastToolExecuted, lastCleanedData, userQuery),
              ...structured,
            };
          }
          if (structured.restaurantsData) {
            return {
              content: `Here are the top places matching "${cleanQuery(userQuery)}":`,
              ...structured,
            };
          }
          if (structured.menuData) {
            return {
              content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
              ...structured,
            };
          }
          if (structured.cartData) {
            const isEmpty = structured.cartData.items.length === 0;
            return {
              content: isEmpty
                ? "Your Swiggy food cart is currently empty."
                : "Here is your current Swiggy food cart:",
              ...structured,
            };
          }
          return {
            content: await formatResponseWithLLM(lastToolExecuted, lastCleanedData, userQuery),
          };
        }

        return { content: "How else can I assist you with your Swiggy order today?" };
      }

      // Execute each tool call generated by the planner
      for (const call of response.tool_calls) {
        const toolName = call.name as SwiggyToolName;
        const toolArgs = call.args;

        const result = await executeSwiggyApi(toolName, toolArgs, accessToken, userLocation);
        lastToolExecuted = toolName;
        lastCleanedData = result.data;

        if (result.success && result.data) {
          // Only short-circuit single-step display tools when the user is NOT asking for a multi-step chain
          const qLower = userQuery.toLowerCase();
          const wantsCartAdd =
            isFollowUpCartSelection ||
            (/\b(add|order|place\s+order|buy)\b/i.test(qLower) &&
              !qLower.includes("show") &&
              !qLower.includes("view") &&
              !qLower.includes("clear"));
          const wantsCartModify =
            /\b(add|remove|delete|increase|decrease|change|update|set|more|less)\b/i.test(qLower) &&
            !/\b(clear|empty|flush)\b/i.test(qLower);
          const wantsFollowUpFromSearch =
            /\b(menu|options|dishes|items|price|cost|how\s+much|rate|available|have|serve|cheap|cheapest|best|which|recommend|addon|customiz)\b/i.test(
              qLower
            );
          const wantsFoodOrCartAfterAddress =
            /\b(pizza|biryani|burger|noodles|thali|food|restaurant|menu|dish|cart|order|find|search)\b/i.test(
              qLower
            );

          if (toolName === "get_addresses" && !wantsFoodOrCartAfterAddress) {
            return {
              content: fallbackFormatResponse(toolName, result.data, userQuery),
            };
          }

          if (toolName === "search_restaurants" && !wantsFollowUpFromSearch && !wantsCartAdd) {
            const structured = extractStructuredData("search_restaurants", result.data);
            if (structured.restaurantsData) {
              return {
                content: `Here are the top places matching "${cleanQuery(userQuery)}":`,
                ...structured,
              };
            }
          }

          if (
            toolName === "get_restaurant_menu" &&
            !wantsCartAdd &&
            !/\b(price|cost|how\s+much|cheapest|best|which|recommend|compare)\b/i.test(qLower)
          ) {
            const structured = extractStructuredData("get_restaurant_menu", result.data);
            if (structured.menuData) {
              return {
                content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
                ...structured,
              };
            }
          }

          if (toolName === "get_food_cart" && !wantsCartModify) {
            const structured = extractStructuredData("get_food_cart", result.data);
            if (structured.cartData) {
              return {
                content:
                  structured.cartData.items.length === 0
                    ? "Your Swiggy food cart is currently empty."
                    : "Here is your current Swiggy food cart:",
                ...structured,
              };
            }
          }

          if (toolName === "update_food_cart") {
            // Auto-fetch live cart immediately without another LLM round-trip
            const cartRes = await executeSwiggyApi(
              "get_food_cart",
              { addressId: toolArgs?.addressId, restaurantName: toolArgs?.restaurantName },
              accessToken,
              userLocation
            );
            const finalData = cartRes.success && cartRes.data ? cartRes.data : result.data;
            const structured = extractStructuredData("get_food_cart", finalData);
            if (structured.cartData) {
              return {
                content: "Updated your Swiggy food cart:",
                ...structured,
              };
            }
          }

          if (toolName === "flush_food_cart" && !wantsCartAdd) {
            return {
              content: fallbackFormatResponse(toolName, result.data, userQuery),
            };
          }

          if (
            toolName === "search_menu" &&
            !wantsCartAdd &&
            !/\b(cheapest|best|which|recommend|compare|addon|customiz|price|cost|how\s+much)\b/i.test(
              qLower
            )
          ) {
            return {
              content: fallbackFormatResponse(toolName, result.data, userQuery),
            };
          }
        }

        // Feed cleaned data or error back to model as ToolMessage
        messages.push(
          new ToolMessage({
            tool_call_id: call.id || `call_${Date.now()}`,
            content: JSON.stringify(result.success ? result.data : { error: result.error }),
          })
        );
      }
    }

    // Fallback if loop ended after tool execution without text
    if (lastToolExecuted && lastCleanedData) {
      if (
        userQuery.toLowerCase().includes("menu") &&
        lastToolExecuted === "search_restaurants"
      ) {
        const list =
          (lastCleanedData as any)?.restaurants ||
          (Array.isArray(lastCleanedData) ? lastCleanedData : []);
        if (list.length > 0 && (list[0].id || list[0].restaurantId)) {
          const restId = list[0].id || list[0].restaurantId;
          const menuRes = await executeSwiggyApi(
            "get_restaurant_menu",
            { restaurantId: restId, pageSize: 5 },
            accessToken,
            userLocation
          );
          if (menuRes.success && menuRes.data) {
            const structured = extractStructuredData("get_restaurant_menu", menuRes.data);
            if (structured.menuData) {
              return {
                content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
                ...structured,
              };
            }
            return {
              content: await formatResponseWithLLM("get_restaurant_menu", menuRes.data, userQuery),
            };
          }
        }
      }
      const structured = extractStructuredData(lastToolExecuted, lastCleanedData);
      const isAnalytical =
        /\b(compare|which|best|better|vs|versus|price|cost|how\s+much|cheapest|recommend)\b/i.test(
          userQuery
        );
      if (isAnalytical) {
        return {
          content: await formatResponseWithLLM(lastToolExecuted, lastCleanedData, userQuery),
          ...structured,
        };
      }
      if (structured.restaurantsData) {
        return {
          content: `Here are the top places matching "${cleanQuery(userQuery)}":`,
          ...structured,
        };
      }
      if (structured.menuData) {
        return {
          content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
          ...structured,
        };
      }
      if (structured.cartData) {
        const isEmpty = structured.cartData.items.length === 0;
        return {
          content: isEmpty
            ? "Your Swiggy food cart is currently empty."
            : "Here is your current Swiggy food cart:",
          ...structured,
        };
      }
      return {
        content: await formatResponseWithLLM(lastToolExecuted, lastCleanedData, userQuery),
      };
    }

    return {
      content: "I processed your request. Let me know if you would like to search for anything else!",
    };
  } catch (error) {
    console.warn("LLM Planner encountered an error, falling back to heuristic planner:", error);
    return runHeuristicPlan(userQuery, accessToken, userLocation, history);
  }
}

/**
 * Deterministic fallback planner if LLM call fails or times out
 */
async function runHeuristicPlan(
  userQuery: string,
  accessToken: string,
  userLocation?: { latitude: number; longitude: number },
  history: ChatHistoryItem[] = []
): Promise<PlanExecutionResult> {
  // Ensure delivery addresses are loaded in cache with coordinates
  let cachedData = getCachedAddresses(accessToken);
  if (!cachedData && accessToken) {
    const addrRes = await executeSwiggyApi("get_addresses", { page: 1, pageSize: 5 }, accessToken, userLocation);
    if (addrRes.success) {
      cachedData = getCachedAddresses(accessToken);
    }
  }

  const q = userQuery.toLowerCase().trim();

  // 0. Intent: Follow-up dish selection after assistant asked which item to add
  const lastAssistantMsg =
    [...history].reverse().find((h) => h.role === "assistant")?.content || "";
  const isQuestionOrComparison =
    /\?|\b(compare|which|best|better|vs|versus|tell me|price|cost|how much|menu|options)\b/i.test(
      userQuery
    );
  const isShortReply = userQuery.trim().split(/\s+/).length <= 5;
  const isFollowUpSelection =
    !isQuestionOrComparison &&
    isShortReply &&
    /which one|add (it )?to your (order|cart)|what quantity|let me know the name/i.test(
      lastAssistantMsg
    );

  if (isFollowUpSelection && q.length > 0) {
    const dishQuery = cleanQuery(userQuery);
    const searchRes = await executeSwiggyApi(
      "search_menu",
      { query: dishQuery },
      accessToken,
      userLocation
    );
    const items = Array.isArray((searchRes.data as any)?.items)
      ? (searchRes.data as any).items
      : [];
    const matchedItem = items.find((it: any) =>
      String(it.name || "").toLowerCase().includes(dishQuery.toLowerCase())
    );

    if (matchedItem?.restaurant_id && matchedItem?.menu_item_id) {
      await executeSwiggyApi(
        "update_food_cart",
        {
          restaurantId: matchedItem.restaurant_id,
          restaurantName: matchedItem.restaurant_name,
          cartItems: [{ menu_item_id: matchedItem.menu_item_id, quantity: 1 }],
        },
        accessToken,
        userLocation
      );
      const cartRes = await executeSwiggyApi(
        "get_food_cart",
        { restaurantName: matchedItem.restaurant_name },
        accessToken,
        userLocation
      );
      const structured = extractStructuredData("get_food_cart", cartRes.data);
      if (structured.cartData) {
        return {
          content: `Added **${matchedItem.name}** to your Swiggy cart:`,
          ...structured,
        };
      }
      return { content: fallbackFormatResponse("get_food_cart", cartRes.data, userQuery) };
    }
  }

  // 1. Intent: Cart Actions (clear / view)
  if (q.includes("cart")) {
    if (q.includes("clear") || q.includes("empty") || q.includes("delete") || q.includes("flush")) {
      const res = await executeSwiggyApi("flush_food_cart", {}, accessToken, userLocation);
      return { content: fallbackFormatResponse("flush_food_cart", res.data, userQuery) };
    }
    const res = await executeSwiggyApi("get_food_cart", {}, accessToken, userLocation);
    const structured = extractStructuredData("get_food_cart", res.data);
    if (structured.cartData) {
      return {
        content:
          structured.cartData.items.length === 0
            ? "Your Swiggy food cart is currently empty."
            : "Here is your current Swiggy food cart:",
        ...structured,
      };
    }
    return { content: fallbackFormatResponse("get_food_cart", res.data, userQuery) };
  }

  // 2. Intent: Get Addresses
  if (
    q.includes("address") ||
    q.includes("location") ||
    q.includes("where can i deliver") ||
    q.includes("saved places")
  ) {
    const res = await executeSwiggyApi("get_addresses", {}, accessToken);
    return { content: fallbackFormatResponse("get_addresses", res.data, userQuery) };
  }

  // 3. Intent: Restaurant Menu or Comparison (e.g. "show me menu of cheeliza", "compare Akshardham or Kheteshwar")
  if (q.includes("compare") || /\b(which|best|better|vs|versus)\b/i.test(q)) {
    const cleanTopic = q
      .replace(/compare\s+(and\s+)?(tell\s+me\s+)?/gi, "")
      .replace(/\b(which\s+(one\s+)?is\s+(the\s+)?(best|better)|vs|versus)\b/gi, "")
      .replace(/[?!.]/g, " ")
      .trim();
    const searchRes = await executeSwiggyApi(
      "search_restaurants",
      { query: cleanTopic || "food" },
      accessToken,
      userLocation
    );
    const structured = extractStructuredData("search_restaurants", searchRes.data);
    if (structured.restaurantsData && structured.restaurantsData.length > 0) {
      const top = structured.restaurantsData[0];
      const listSummary = structured.restaurantsData
        .slice(0, 3)
        .map(
          (r, i) =>
            `${i + 1}. **${r.name}**${r.rating ? ` (⭐ ${r.rating})` : ""}${r.costForTwo ? ` • ${r.costForTwo}` : ""}${r.deliveryTime ? ` • ${r.deliveryTime}` : ""}`
        )
        .join("\n");
      return {
        content: `Based on ratings and value, **${top.name}** is a great pick:\n\n${listSummary}`,
        ...structured,
      };
    }
  }

  const isMenuSearch =
    q.includes("menu") ||
    q.includes("items") ||
    q.includes("dishes") ||
    q.includes("what does") ||
    q.includes("what is in") ||
    q.includes("options") ||
    q.includes("categories");

  if (isMenuSearch) {
    // Extract restaurant name by stripping conversational noise
    const restName = userQuery
      .replace(/show\s+(me\s+)?(the\s+)?menu(\s+of|\s+for)?/gi, "")
      .replace(/menu\s+(of|for)/gi, "")
      .replace(/^(okay\s+)?what\s+(are|is)\s+(the\s+)?(other\s+|food\s+)?options\s+(in|at|for|from)\s+/gi, "")
      .replace(/what\s+does|have\s+in\s+menu|in\s+the\s+menu|items\s+of|dishes\s+at/gi, "")
      .replace(/get|see|view|menu|please/gi, "")
      .trim();

    // Resolve address (respects user's nearest coordinates automatically)
    const matchedAddr = findBestMatchingAddress(userQuery, accessToken, userLocation);
    let addressId = matchedAddr?.addressId;
    if (!addressId) {
      const cached = getCachedAddresses(accessToken);
      addressId = cached?.primaryAddressId || cached?.addresses[0]?.addressId;
    }
    if (!addressId) {
      addressId = "d1bu54dmjkg6s26hc3r0__AVSXwARcyWwZ8RcH_m9-WH";
    }

    let restaurantId = "";
    if (restName) {
      // First search for the restaurant to find its restaurantId
      const searchRes = await executeSwiggyApi(
        "search_restaurants",
        { query: restName, addressId },
        accessToken,
        userLocation
      );

      if (searchRes.success && searchRes.data) {
        const list = Array.isArray(searchRes.data)
          ? searchRes.data
          : (searchRes.data as any).restaurants || [];

        if (list.length > 0) {
          // Fuzzy match name (e.g. "cheeliza" matches "Cheelizza – India Ka Pizza")
          const cleanTarget = restName.toLowerCase().replace(/[^a-z0-9]/g, "");
          const found =
            list.find((r: any) => {
              const cleanName = (r.name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
              return (
                cleanName.includes(cleanTarget) ||
                cleanTarget.includes(cleanName) ||
                (cleanTarget.length >= 4 && cleanName.startsWith(cleanTarget.slice(0, 4)))
              );
            }) || list[0];

          restaurantId = found?.id || found?.restaurantId || "";
        }
      }
    }

    if (restaurantId) {
      const menuRes = await executeSwiggyApi(
        "get_restaurant_menu",
        { restaurantId, addressId, pageSize: 5 },
        accessToken,
        userLocation
      );
      const structured = extractStructuredData("get_restaurant_menu", menuRes.data);
      if (structured.menuData) {
        return {
          content: `Here's the menu for **${structured.menuData.restaurant.name}**:`,
          ...structured,
        };
      }
      if (structured.cartData) {
        const isEmpty = structured.cartData.items.length === 0;
        return {
          content: isEmpty
            ? "Your Swiggy food cart is currently empty."
            : "Here is your current Swiggy food cart:",
          ...structured,
        };
      }
      return { content: fallbackFormatResponse("get_restaurant_menu", menuRes.data, userQuery) };
    } else {
      return {
        content: `I couldn't find a restaurant matching "${restName || userQuery}" to show its menu. Please check the spelling or search for restaurants first!`,
      };
    }
  }

  // 5. Intent: Search Restaurants / Order Food (e.g. "place an order of Akshardham Gujarati Thali")
  const isFoodSearch =
    q.includes("search") ||
    q.includes("find") ||
    q.includes("suggest") ||
    q.includes("recommend") ||
    /\b(order|eat|buy)\b/.test(q) ||
    q.includes("noodles") ||
    q.includes("biryani") ||
    q.includes("pizza") ||
    q.includes("burger") ||
    q.includes("thali") ||
    q.includes("paneer") ||
    q.includes("restaurant") ||
    q.includes("food") ||
    q.includes("hungry") ||
    q.includes("kitchen");

  if (isFoodSearch) {
    // Check partial string matching from cached addresses first (auto-matches nearest address if no location mentioned)
    const matchedAddr = findBestMatchingAddress(userQuery, accessToken, userLocation);
    let addressId = matchedAddr?.addressId;

    if (!addressId) {
      const addrRes = await executeSwiggyApi("get_addresses", {}, accessToken);
      if (addrRes.success && addrRes.data) {
        const list = Array.isArray(addrRes.data)
          ? addrRes.data
          : (addrRes.data as any).addresses || [];
        if (list.length > 0 && list[0].id) {
          addressId = list[0].id;
        }
      }
    }

    if (!addressId) {
      addressId = "d1bu54dmjkg6s26hc3r0__AVSXwARcyWwZ8RcH_m9-WH";
    }

    // Simple fallback entity extraction for offline/error handling
    const cleanedQuery = cleanQuery(userQuery);

    // Search restaurants with extracted query and resolved addressId
    const res = await executeSwiggyApi(
      "search_restaurants",
      { query: cleanedQuery, addressId },
      accessToken
    );

    const structured = extractStructuredData("search_restaurants", res.data);
    if (structured.restaurantsData) {
      return {
        content: `Here are the top places matching "${cleanedQuery}":`,
        ...structured,
      };
    }
    return { content: fallbackFormatResponse("search_restaurants", res.data, cleanedQuery) };
  }

  return {
    content: "👋 Hi! I can help you check your registered Swiggy delivery addresses, search restaurants, or explore menus. What would you like to do?",
  };
}
