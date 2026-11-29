import { ChatGroq } from "@langchain/groq";
import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { SwiggyToolName } from "./registry";
import { compactToolData } from "./executor";

const FORMATTER_SYSTEM_PROMPT = `
You are a friendly, polished Swiggy Food Assistant response formatter.
Your job is to convert cleaned data returned from Swiggy MCP tools into clear, helpful, engaging Markdown responses for the user.

CRITICAL CONSTRAINT:
- NEVER list more than 5 items, categories, or restaurants in your response under any circumstances. Restricting lists to at most 5 records is essential to keep responses concise, readable, and prevent rate limits.

FORMATTING GUIDELINES:
1. Address List (get_addresses):
   - Present up to 5 addresses neatly with clear numbering or bullet points.
   - Highlight the label (e.g., "Home", "Work", "Other") in bold.
   - Mention the area/city clearly.

2. Restaurant List (search_restaurants):
   - List at most the top 5 restaurants that match the user's food query.
   - Never include "(Ad)" tags in restaurant names.
   - Adapt the displayed details to the user's query instead of dumping every field: for general queries (e.g., "order burger"), show Name and Rating (⭐) concisely; only include Delivery Time, Cost for Two, Cuisines, or Locality when relevant to the user's query (e.g., budget, fast delivery, area).
   - Add a warm, appetizing tone.

3. Restaurant Menu (get_restaurant_menu):
   - Display restaurant name, rating, delivery time, and cost for two if available.
   - Group dishes neatly by their Category titles (at most 5 categories, up to 5 dishes each).
   - For each dish, display Name, Price (₹), Veg/Non-Veg icon (🌱/🍗), and Rating if present.
   - If hasMoreItems or hasMore is indicated, mention that more items/categories are available.

4. Dish Search (search_menu):
   - List up to 5 matching dishes with Dish Name, Price (₹), Veg/Non-Veg icon (🌱/🍗), Rating, and Restaurant Name.

5. Food Cart (get_food_cart / update_food_cart):
   - Show Restaurant Name, each item (Quantity x Name, Price ₹), and the totals (Item Total, Delivery Charge, Taxes, To Pay).
   - Only mention coupon savings if coupon_discount > 0.

6. Clear Cart (flush_food_cart):
   - Confirm concisely that the food cart has been cleared.

7. Comparison / "Which is best" Queries:
   - If the user asks to compare restaurants/dishes or asks which is best, output a concise 3-4 bullet comparison (Name, Rating ⭐, Price/Cost ₹, Locality/Time) followed by a 1-sentence recommendation (<=80 words total).

8. General Guidelines:
   - Use Markdown (bolding, bullet points, emoji) tastefully.
   - Keep answers clear and scannable on mobile screens.
   - Never expose raw JSON-RPC structures, errors, or technical jargon.
`;

/**
 * Formats cleaned MCP tool data into a polished human-readable message using the LLM.
 */
export async function formatResponseWithLLM(
  toolName: SwiggyToolName,
  cleanedData: unknown,
  userQuery: string
): Promise<string> {
  const groqApiKey = process.env.GROQ_API_KEY;

  if (groqApiKey) {
    try {
      const groqModelName = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
      const model = new ChatGroq({
        apiKey: groqApiKey,
        model: groqModelName,
        temperature: 0.3,
        maxTokens: 350,
      });

      const compactData = compactToolData(toolName, cleanedData, userQuery);

      const response = await model.invoke([
        new SystemMessage(FORMATTER_SYSTEM_PROMPT),
        new HumanMessage(
          `User Query: "${userQuery}"\nTool executed: "${toolName}"\nCleaned API Data:\n${JSON.stringify(
            compactData
          )}\n\nPlease provide a friendly, well-formatted response for the user.`
        ),
      ]);

      if (typeof response.content === "string" && response.content.trim()) {
        return response.content.trim();
      }
    } catch (err) {
      console.warn("LLM response formatting error, using fallback formatter:", err);
    }
  }

  // Graceful fallback formatter if LLM is unavailable
  return fallbackFormatResponse(toolName, cleanedData, userQuery);
}

/**
 * Deterministic fallback formatter in case LLM is offline
 */
export function fallbackFormatResponse(
  toolName: SwiggyToolName,
  cleanedData: any,
  userQuery: string
): string {
  if (!cleanedData) {
    return "I couldn't find any results for your request at the moment. Please try again.";
  }

  if (toolName === "get_addresses") {
    const list = Array.isArray(cleanedData)
      ? cleanedData
      : cleanedData.addresses || cleanedData.data || [];

    if (!Array.isArray(list) || list.length === 0) {
      return "You do not have any registered delivery addresses saved on Swiggy.";
    }

    const lines = list.slice(0, 5).map((addr: any, idx: number) => {
      const title = addr.label || addr.addressType || addr.name || `Address ${idx + 1}`;
      const desc = addr.address || addr.formattedAddress || addr.displayAddress || JSON.stringify(addr);
      return `${idx + 1}. **${title}**: ${desc}`;
    });

    return `Here are your registered delivery addresses:\n\n${lines.join("\n")}`;
  }

  if (toolName === "search_restaurants") {
    const restaurants = Array.isArray(cleanedData)
      ? cleanedData
      : cleanedData.restaurants || cleanedData.data || [];

    if (!Array.isArray(restaurants) || restaurants.length === 0) {
      return `I couldn't find any restaurants matching "${userQuery}" for your selected delivery address.`;
    }

    const qLower = userQuery.toLowerCase();
    const wantsCost = /cheap|budget|price|cost|affordable|under|₹|rs/i.test(qLower);
    const wantsTime = /fast|quick|time|delivery|soon|min/i.test(qLower);

    const cards = restaurants.slice(0, 5).map((r: any, idx: number) => {
      const rawName = String(r.name || r.restaurantName || "Restaurant");
      const name = rawName.replace(/\s*\(ad\)\s*/gi, " ").trim() || rawName;
      const rating = r.rating || r.avgRating ? ` ⭐ ${r.rating || r.avgRating}` : "";
      const time =
        wantsTime && (r.deliveryTime || r.slaString)
          ? ` • ⏱️ ${r.deliveryTime || r.slaString}`
          : "";
      const cost =
        wantsCost && (r.costForTwo || r.costForTwoMessage)
          ? ` • ${r.costForTwo || r.costForTwoMessage}`
          : "";
      return `${idx + 1}. **${name}**${rating}${time}${cost}`;
    });

    return `Here are the top restaurants matching "${userQuery}":\n\n${cards.join("\n")}\n\n💡 *Tip: To view any menu, just ask "show menu of [Restaurant Name]".*`;
  }

  if (toolName === "get_restaurant_menu") {
    const data = cleanedData as any;
    const restaurant = data?.restaurant || {};
    const categories = Array.isArray(data?.categories) ? data.categories : [];

    const nonEmptyCategories = categories.filter(
      (cat: any) => Array.isArray(cat.items) && cat.items.length > 0
    );

    if (nonEmptyCategories.length === 0) {
      return `Items for **${restaurant.name || "this restaurant"}** are not available at this moment.`;
    }

    const restRating = restaurant.rating || restaurant.avgRating;
    const restTime = restaurant.deliveryTime || restaurant.slaString;
    const restCost = restaurant.costForTwo || restaurant.costForTwoMessage;

    const restHeader = `🍽️ **${restaurant.name || "Restaurant Menu"}**` +
      (restRating ? ` (⭐ ${restRating})` : "") +
      (restTime ? ` • ⏱️ ${restTime}` : "") +
      (restCost ? ` • ${restCost}` : "");

    const categorySections = nonEmptyCategories.slice(0, 5).map((cat: any) => {
      const catTitle = `### ${cat.title || "Category"}`;
      const items = Array.isArray(cat.items) ? cat.items.slice(0, 5) : [];
      const itemLines = items.map((it: any) => {
        const vegIcon = it.isVeg ? "🌱" : "🍗";
        const price = it.price !== undefined ? ` - ₹${it.price}` : "";
        const rating = it.rating ? ` (⭐ ${it.rating})` : "";
        const bestseller = it.isBestseller ? " 🔥 Bestseller" : "";
        return `- ${vegIcon} **${it.name}**${price}${rating}${bestseller}`;
      });
      return `${catTitle}\n${itemLines.join("\n")}`;
    });

    return `${restHeader}\n\n${categorySections.join("\n\n")}`;
  }

  if (toolName === "search_menu") {
    const items = Array.isArray(cleanedData?.items) ? cleanedData.items : [];
    if (items.length === 0) {
      return `I couldn't find any dishes matching "${userQuery}".`;
    }
    const lines = items.slice(0, 5).map((it: any, idx: number) => {
      const vegIcon = it.isVeg ? "🌱" : "🍗";
      const price = it.price !== undefined ? ` - ₹${it.price}` : "";
      const rating = it.rating ? ` ⭐ ${it.rating}` : "";
      const rest = it.restaurant_name ? ` • *${it.restaurant_name}*` : "";
      return `${idx + 1}. ${vegIcon} **${it.name}**${price}${rating}${rest}`;
    });
    return `Here are the top dishes matching "${userQuery}":\n\n${lines.join("\n")}`;
  }

  if (toolName === "get_food_cart" || toolName === "update_food_cart") {
    const items = Array.isArray(cleanedData?.items) ? cleanedData.items : [];
    if (items.length === 0) {
      return "Your Swiggy food cart is currently empty.";
    }
    const restName = cleanedData?.restaurant?.name
      ? `🛒 **Cart — ${cleanedData.restaurant.name}**`
      : "🛒 **Your Food Cart**";
    const itemLines = items.map((it: any) => {
      const price = it.final_price !== undefined ? ` — ₹${it.final_price}` : "";
      return `- **${it.quantity}x ${it.name}**${price}`;
    });
    const pricing = cleanedData?.pricing;
    const totalLine =
      pricing?.to_pay !== undefined
        ? `\n\n**To Pay:** ₹${pricing.to_pay}` +
          (pricing.item_total !== undefined ? ` (Items: ₹${pricing.item_total}` : "") +
          (pricing.delivery_charge !== undefined ? `, Delivery: ₹${pricing.delivery_charge}` : "") +
          (pricing.taxes_and_charges !== undefined ? `, Taxes: ₹${pricing.taxes_and_charges})` : ")")
        : "";
    return `${restName}\n\n${itemLines.join("\n")}${totalLine}`;
  }

  if (toolName === "flush_food_cart") {
    return cleanedData?.message || "🗑️ Your Swiggy food cart has been cleared.";
  }

  return typeof cleanedData === "string" ? cleanedData : JSON.stringify(cleanedData, null, 2);
}

