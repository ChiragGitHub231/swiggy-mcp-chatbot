# Swiggy MCP Chatbot

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://www.typescriptlang.org/)
[![MCP](https://img.shields.io/badge/Protocol-MCP-orange)](https://modelcontextprotocol.io/)
[![LangChain](https://img.shields.io/badge/AI-LangChain%20%2B%20Groq-green)](https://js.langchain.com/)
[![OAuth 2.1](https://img.shields.io/badge/Auth-OAuth%202.1%20PKCE-purple)](https://oauth.net/2.1/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

An AI-powered **Swiggy food ordering assistant and MCP client** built with **Next.js 16 (App Router)**, **Model Context Protocol (MCP)**, **LangChain & Groq**, and **OAuth 2.1 (PKCE)**. Search restaurants, browse categorized menus, and manage your Swiggy food cart through natural-language chat with live interactive UI cards.

## Table of Contents

- [Demo & Screenshots](#demo--screenshots)
- [Features](#features)
- [Tech Stack](#tech-stack)
- [Example Prompts & Use Cases](#example-prompts--use-cases)
- [Agent Architecture Flow](#agent-architecture-flow)
- [Project Structure](#project-structure)
- [Available Swiggy MCP Tools](#available-swiggy-mcp-tools)
- [Environment Configuration](#environment-configuration)
- [Getting Started](#getting-started)
- [Frequently Asked Questions (FAQ)](#frequently-asked-questions-faq)
- [Learning Purpose & Groq Free Tier (8k TPM Limit)](#learning-purpose--groq-free-tier-8k-tpm-limit)
- [License](#license)

---

## Demo & Screenshots

### Home Page
Landing screen featuring the **Connect with Swiggy** OAuth button and optional phone number prefill.

<img width="959" height="503" alt="Swiggy MCP Chatbot landing page with Connect with Swiggy OAuth 2.1 login button" src="./docs/screenshots/Home.png" />

### Swiggy OAuth Login Page
Centered popup dialog where users sign in and authorize access through Swiggy's OAuth 2.1 PKCE flow.

<img width="959" height="503" alt="Swiggy OAuth 2.1 PKCE popup login screen for authorizing the MCP chatbot" src="./docs/screenshots/Login.png" />

### Chatbot Page
Authenticated chat workspace showing a personalized greeting, cycling prompt suggestions, and the message input bar.

<img width="959" height="503" alt="Swiggy AI food assistant chat workspace with prompt suggestions and message input" src="./docs/screenshots/ChatSection.png" />

### Conversation Demo (Video)
End-to-end walkthrough of searching restaurants, viewing categorized menus, and managing the Swiggy food cart in real time.

https://github.com/user-attachments/assets/c28cd7a1-f6b2-43f8-8da9-520e7fec8726

---

## Features

### AI Agent & MCP Integration
- **Planner → Executor → Formatter Pipeline**: Uses LangChain and Groq to understand user intent, run Swiggy MCP tools with Zod-validated schemas, and format results into clean Markdown.
- **Smart Address Caching**: Caches saved addresses in-session and matches labels like `"Home"` or `"Work"` to avoid redundant lookups.
- **Relevant & Compact Results**: Cleans query prefixes, strips `(Ad)` tags, ranks restaurants by relevance, and caps menu responses to 5 items at a time.

### Authentication & Security
- **OAuth 2.1 with PKCE**: Secures login with `code_verifier`, SHA-256 `code_challenge`, and CSRF `state` validation.
- **Seamless Popup Flow**: Opens Swiggy login in a centered popup window, then auto-closes and redirects to `/chat` once authenticated.
- **Dynamic Profile Resolution**: Fetches the user's verified name and masked contact number upon login, with optional `login_hint` phone prefill.
- **Silent Token Refresh**: Automatically refreshes expired access tokens and clears cookies if the refresh token expires or is revoked.

### Interactive Chat UI
- **Personalized Empty State**: Displays the user's name alongside cycling question suggestions.
- **Rich Markdown & Cards**: Renders GFM Markdown and interactive cards inside unified message bubbles with horizontal scrolling.
- **Restaurant, Menu & Cart Cards**:
  - **Restaurants**: Banner images, ratings, cuisines, delivery time, cost for two, and a **View Menu** action.
  - **Menus**: Up to 5 categorized items with veg/non-veg indicators, bestseller badges, prices, and descriptions.
  - **Cart**: Live items, variant/addon selections, coupon savings, itemized bill (`To Pay`), and **Refresh Cart** / **Clear Cart** actions.
- **Smooth Chat Controls**: Includes a minimalist typing indicator, frosted under-scroll input blur, a floating scroll-to-bottom button, and an **Ask again** control on the latest reply.

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Framework** | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 |
| **AI & Orchestration** | LangChain (`@langchain/core`, `@langchain/groq`), Groq LLM |
| **Protocol & Validation** | Model Context Protocol (MCP) JSON-RPC, Zod |
| **Authentication** | OAuth 2.1 with PKCE (`SHA-256`), HTTP-only session cookies |
| **Styling & Rendering** | Tailwind CSS v4, `react-markdown`, `remark-gfm` |

---

## Example Prompts & Use Cases

- **Restaurant Discovery:** *"Find paneer biryani near Work"* or *"Show top-rated South Indian restaurants near Home"*
- **Menu & Dish Search:** *"Show the menu for Meghana Foods"* or *"Find veg starters under ₹300"*
- **Cart Management:** *"Add 2 Chicken Dum Biryani to my cart"*, *"Show my Swiggy cart"*, or *"Clear my cart"*

---

## Agent Architecture Flow

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant ChatUI as Chat Window (UI)
    participant ChatAPI as /api/chat
    participant Planner as LangChain Planner (Groq)
    participant Cache as Address Cache
    participant Executor as MCP Executor
    participant SwiggyMCP as Swiggy MCP Server (/food)
    participant Formatter as LLM Formatter (Groq)

    User->>ChatUI: "Find paneer biryani near Work"
    ChatUI->>ChatAPI: POST query + session token
    ChatAPI->>Planner: planAndExecuteQuery()
    Planner->>Cache: Check cached delivery addresses
    alt Cached addresses found
        Cache-->>Planner: Returns matching addressId for "Work"
    else No cached addresses
        Planner->>Executor: Call get_addresses
        Executor->>SwiggyMCP: JSON-RPC get_addresses
        SwiggyMCP-->>Executor: User addresses
        Executor-->>Planner: Store in cache & select addressId
    end
    Planner->>Executor: Call search_restaurants(query, addressId)
    Executor->>SwiggyMCP: JSON-RPC search_restaurants
    SwiggyMCP-->>Executor: Raw restaurant data
    Executor-->>Planner: Cleaned data
    Planner->>Formatter: formatResponseWithLLM()
    Formatter-->>ChatAPI: Polished Markdown response
    ChatAPI-->>ChatUI: Render Markdown & live order cards
```

---

## Project Structure

```text
swiggy-mcp-chatbot/
├── docs/
│   ├── screenshots/
│   │   ├── Home.png                        # Home landing page screenshot
│   │   ├── Login.png                       # Swiggy OAuth login popup screenshot
│   │   └── ChatSection.png                 # Authenticated chatbot UI screenshot
│   └── videos/
│       └── ChatbotConversation-compressed.mp4 # End-to-end conversation demo video
├── src/
│   ├── app/
│   │   ├── page.tsx                        # Landing page with Swiggy connect button
│   │   ├── layout.tsx                      # Root HTML layout, metadata & favicon
│   │   ├── icon.svg                        # Swiggy-themed SVG favicon
│   │   ├── globals.css                     # Tailwind CSS global styles
│   │   ├── chat/
│   │   │   └── page.tsx                    # Protected chat page with profile resolver
│   │   ├── auth/callback/
│   │   │   ├── page.tsx                    # OAuth popup callback status UI
│   │   │   └── CallbackClientHandler.tsx   # Notifies parent window & closes popup
│   │   ├── callback/
│   │   │   └── route.ts                    # Alias forwarding to /api/auth/callback
│   │   └── api/
│   │       ├── auth/
│   │       │   ├── login/route.ts          # Initiates PKCE flow & temp cookies
│   │       │   ├── callback/route.ts       # Exchanges code for tokens & sets session
│   │       │   ├── logout/route.ts         # Clears session cookies & redirects home
│   │       │   └── profile/route.ts        # Fetches/updates session user profile
│   │       └── chat/route.ts               # Orchestrates LLM planner & Swiggy MCP
│   ├── components/
│   │   ├── LoginButton.tsx                 # Popup OAuth sign-in button with phone prefill
│   │   ├── ChatWindow.tsx                  # Main chat container & scroll controls
│   │   ├── ChatEmptyState.tsx              # Greeting & cycling prompt suggestions
│   │   ├── ChatMessage.tsx                 # Unified Markdown + card message bubble
│   │   ├── ChatInput.tsx                   # Message input with Enter-to-send
│   │   ├── RestaurantListCard.tsx          # Scrollable restaurant cards
│   │   ├── RestaurantMenuCard.tsx          # Categorized menu card (max 5 items)
│   │   ├── FoodCartCard.tsx                # Live cart card with bill & quick actions
│   │   └── OrderStatusCard.tsx             # Live delivery tracking card
│   └── lib/
│       ├── ai-agent.ts                     # Agent entry point delegating to planner
│       ├── planner.ts                      # LangChain multi-step MCP planner
│       ├── registry.ts                     # Swiggy MCP tool catalog & Zod schemas
│       ├── executor.ts                     # MCP JSON-RPC caller & response cleaner
│       ├── formatter.ts                    # LLM Markdown response formatter
│       ├── address-cache.ts                # In-session address cache & label matcher
│       ├── oauth.ts                        # OAuth 2.1 PKCE & token exchange helpers
│       ├── auth.ts                         # Session cookies, JWT & profile resolver
│       ├── token-manager.ts                # Token expiry check, refresh & logout
│       ├── swiggy-mcp.ts                   # Legacy Swiggy MCP client types
│       └── types.ts                        # Shared restaurant, menu & cart interfaces
├── .env.example                            # Environment variable template
├── eslint.config.mjs                       # ESLint configuration
├── next.config.ts                          # Next.js 16 & Turbopack configuration
├── package.json                            # Dependencies & npm scripts
├── tsconfig.json                           # TypeScript config with @/* alias
└── README.md                               # Project documentation
```

---

## Available Swiggy MCP Tools

The assistant coordinates calls to 7 Swiggy Food MCP endpoints (`POST https://mcp.swiggy.com/food`):

| Tool Name | Parameters | Description |
|---|---|---|
| `get_addresses` | `page`, `pageSize` | Fetches saved delivery addresses and resolves location labels. |
| `search_restaurants` | `query`, `addressId` | Searches restaurants, dishes, and cuisines near the active address. |
| `get_restaurant_menu` | `restaurantId`, `addressId`, `page`, `pageSize` | Fetches categorized menu items, prices, veg/non-veg tags, and ratings. |
| `search_menu` | `query`, `addressId`, `restaurantIdOfAddedItem`, `vegFilter`, `offset` | Searches dishes across restaurants or within a single restaurant. |
| `get_food_cart` | `addressId`, `restaurantName` | Fetches the current cart with items, quantities, pricing, and `valid_addons`. |
| `update_food_cart` | `restaurantId`, `cartItems`, `addressId`, `restaurantName`, `cutleryOptIn` | Adds items or updates quantities and customizations (`variants`, `addons`). |
| `flush_food_cart` | *None* | Clears all items from the current food delivery cart. |

---

## Environment Configuration

Copy `.env.example` to `.env.local` and fill in your credentials:

```bash
cp .env.example .env.local
```

```env
# Swiggy OAuth 2.1 Credentials (Required)
SWIGGY_CLIENT_ID=your_client_id
SWIGGY_CLIENT_SECRET=your_client_secret_if_required
SWIGGY_REDIRECT_URI=http://localhost:3000/api/auth/callback

# Swiggy MCP & OAuth Endpoints (Defaults)
SWIGGY_MCP_SERVER_URL=https://mcp.swiggy.com/food
SWIGGY_AUTH_URL=https://mcp.swiggy.com/auth/authorize
SWIGGY_TOKEN_URL=https://mcp.swiggy.com/auth/token

# Groq LLM Configuration (Required)
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=openai/gpt-oss-120b
```

---

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Configure environment variables**:
   Set up `.env.local` using the [Environment Configuration](#environment-configuration) section above.

3. **Run lint and type checks**:
   ```bash
   npm run lint
   npx tsc --noEmit
   ```

4. **Start the development server**:
   ```bash
   npm run dev
   ```

5. **Open in browser**:
   Visit [http://localhost:3000](http://localhost:3000).

---

## Frequently Asked Questions (FAQ)

### What is Swiggy MCP Chatbot?
Swiggy MCP Chatbot is an open-source Next.js web application and Model Context Protocol (MCP) client that connects to Swiggy's Food MCP server (`https://mcp.swiggy.com/food`) so users can search restaurants, browse menus, and manage their food cart using natural language.

### How does Swiggy OAuth 2.1 PKCE authentication work here?
The app generates a cryptographic `code_verifier`, SHA-256 `code_challenge`, and CSRF `state` token in `/api/auth/login`, opens Swiggy's authorization endpoint in a popup, exchanges the authorization code for tokens in `/api/auth/callback`, and stores session tokens securely with automatic refresh handling.

### Why use a Planner → Executor → Formatter pipeline?
Separating intent planning (`planner.ts`), Zod-validated MCP JSON-RPC execution (`executor.ts`), and Markdown response formatting (`formatter.ts`) keeps tool calls deterministic, cleans noisy restaurant/menu payloads, and stays within Groq's free-tier token-per-minute limits.

---

## Learning Purpose & Groq Free Tier (8k TPM Limit)

> **Note:** Built for **learning and demonstration**, this app uses **Groq's free tier** (`openai/gpt-oss-120b`), which enforces an **8,000 tokens-per-minute (TPM)** rate limit.

To stay within this limit:
- Tool schemas are kept concise and results are capped to the top 5 items.
- Outputs are bounded (`maxTokens: 350`, `<=80`-word comparison summaries) and history is trimmed to the last exchange (`slice(-2)`).
- Single-step UI card queries skip the second LLM formatting call.
- Heavy back-to-back queries within 60 seconds may briefly hit a `429` rate limit and fall back to the deterministic handler (`runHeuristicPlan`) until the limit resets.

---

## License

This project is licensed under the [MIT License](./LICENSE).
