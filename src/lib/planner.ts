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

const PLANNER_BASE_SYSTEM_PROMPT = `
You are the Swiggy Food Assistant Planner.
Your role is to understand user intent dynamically and invoke the right Swiggy tool based on its endpoint description and schema.

### CORE OPERATING PRINCIPLES:
1. Dynamic Tool Selection via Endpoint Descriptions:
   - Carefully review each tool's name, description, and parameter descriptions to determine which tool to invoke.
   - For food, dishes, cuisines, or restaurant recommendations (e.g. "find restaurant for pizza", "order biryani", "places for sushi"):
     Directly invoke the 'search_restaurants' tool.
     Extract ONLY the clean food or cuisine entity into the 'query' parameter (e.g., query: "pizza").
     NEVER include conversational filler like "find restaurant for", "places near me", or "suggest" in the query argument.
   - For restaurant menus (e.g. "show me menu of chilliza", "domino's menu", "menu of Cheelizza"):
     1. Extract ONLY the restaurant name (e.g. "chilliza", "cheelizza", "domino's").
     2. If the restaurantId is already known from previous messages, call 'get_restaurant_menu' immediately.
     3. If the restaurantId is NOT known:
        Call 'search_restaurants' with ONLY the clean restaurant name as 'query' (e.g. query: "chilliza").
        When the restaurant search results return, obtain its restaurantId and IMMEDIATELY call 'get_restaurant_menu' in the next tool call turn.
        DO NOT stop at search_restaurants or display a list of restaurants when the user asked for a restaurant menu!
   - For delivery addresses:
     Only call 'get_addresses' if the user explicitly asks to view, inspect, or manage their delivery locations.

2. Active Delivery Location:
   - The user's active delivery address is already resolved and provided in the system context below.
   - When searching for food, DO NOT ask the user for an address or confirm their location in conversational text.
   - Execute the tool directly. The active nearest address is automatically applied if 'addressId' is omitted.

3. General Conversational Queries:
   - For greetings (e.g. "hi", "hello", "what can you do?"), reply conversationally explaining you can help find restaurants, view menus, or check saved addresses on Swiggy. No tool call needed.

4. User-Facing Response Guidelines:
   - For restaurant searches ('search_restaurants') and restaurant menus ('get_restaurant_menu'), the UI automatically renders rich interactive cards below your message. Therefore, keep your text reply to a short, friendly 1-2 sentence intro (e.g., "Here are the top burger places near your active address:" or "Here's the menu for McDonald's:"). Do NOT repeat the full restaurant table or menu list in Markdown when structured results are returned.
   - Never display "(Ad)" tags in restaurant names.
   - For delivery addresses ('get_addresses') or conversational replies, present clean, organized Markdown (at most 5 records).
   - Encourage the user to explore items or menus simply by naming the restaurant (e.g. "show menu of [Restaurant Name]"). Never ask the user for internal IDs.
`;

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
    async ({ restaurantId, addressId, latitude, longitude, page, pageSize }) => {
      let effectiveAddressId: string = addressId || "";

      // Fallback: auto-match from cached addresses (nearest by default)
      if (!effectiveAddressId && latitude === undefined && longitude === undefined && accessToken) {
        const match = findBestMatchingAddress("", accessToken, userLocation);
        effectiveAddressId = match?.addressId || "";
      }
      if (!effectiveAddressId && latitude === undefined && longitude === undefined && cachedData?.addresses?.length) {
        effectiveAddressId = cachedData.addresses[0].addressId;
      }
      if (!effectiveAddressId && latitude === undefined && longitude === undefined) {
        effectiveAddressId = "work_addr_vadodara_sanskar";
      }

      const params: Record<string, unknown> = { restaurantId };
      if (effectiveAddressId) params.addressId = effectiveAddressId;
      if (latitude !== undefined) params.latitude = latitude;
      if (longitude !== undefined) params.longitude = longitude;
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

  return [getAddresses, searchRestaurants, getRestaurantMenu];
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
): Pick<PlanExecutionResult, "restaurantsData" | "menuData"> {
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
    return runHeuristicPlan(userQuery, accessToken, userLocation);
  }

  try {
    const groqModelName = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
    const model = new ChatGroq({
      apiKey,
      model: groqModelName,
      temperature: 0.1, // Low temperature for deterministic planning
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

    // Keep only the most recent 4 messages to preserve context without blowing token budget
    const recentHistory = pastHistory.slice(-4);

    for (const h of recentHistory) {
      let content = h.content;
      // Truncate overly long assistant responses (e.g. huge lists/menus) to save tokens
      if (h.role === "assistant" && content.length > 700) {
        content = content.slice(0, 700) + "\n...[truncated]";
      }
      if (h.role === "user") {
        messages.push(new HumanMessage(content));
      } else if (h.role === "assistant") {
        messages.push(new AIMessage(content));
      }
    }

    messages.push(new HumanMessage(userQuery));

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
      return {
        content: await formatResponseWithLLM(lastToolExecuted, lastCleanedData, userQuery),
      };
    }

    return {
      content: "I processed your request. Let me know if you would like to search for anything else!",
    };
  } catch (error) {
    console.warn("LLM Planner encountered an error, falling back to heuristic planner:", error);
    return runHeuristicPlan(userQuery, accessToken, userLocation);
  }
}

/**
 * Deterministic fallback planner if LLM call fails or times out
 */
async function runHeuristicPlan(
  userQuery: string,
  accessToken: string,
  userLocation?: { latitude: number; longitude: number }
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

  // 1. Intent: Get Addresses
  if (
    q.includes("address") ||
    q.includes("location") ||
    q.includes("where can i deliver") ||
    q.includes("saved places")
  ) {
    const res = await executeSwiggyApi("get_addresses", {}, accessToken);
    return { content: fallbackFormatResponse("get_addresses", res.data, userQuery) };
  }

  // 2. Intent: Restaurant Menu (e.g. "show me menu of cheeliza", "domino's menu")
  const isMenuSearch =
    q.includes("menu") ||
    q.includes("items") ||
    q.includes("dishes") ||
    q.includes("what does") ||
    q.includes("what is in") ||
    q.includes("food options") ||
    q.includes("categories");

  if (isMenuSearch) {
    // Extract restaurant name by stripping conversational noise
    const restName = userQuery
      .replace(/show\s+(me\s+)?(the\s+)?menu(\s+of|\s+for)?/gi, "")
      .replace(/menu\s+(of|for)/gi, "")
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
      return { content: fallbackFormatResponse("get_restaurant_menu", menuRes.data, userQuery) };
    } else {
      return {
        content: `I couldn't find a restaurant matching "${restName || userQuery}" to show its menu. Please check the spelling or search for restaurants first!`,
      };
    }
  }

  // 3. Intent: Search Restaurants / Food
  const isFoodSearch =
    q.includes("search") ||
    q.includes("find") ||
    q.includes("suggest") ||
    q.includes("recommend") ||
    q.includes("noodles") ||
    q.includes("biryani") ||
    q.includes("pizza") ||
    q.includes("burger") ||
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
