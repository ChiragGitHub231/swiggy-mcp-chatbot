import React, { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { AgentMessage } from "@/lib/ai-agent";
import { OrderStatusCard } from "./OrderStatusCard";
import { RestaurantListCard } from "./RestaurantListCard";
import { RestaurantMenuCard } from "./RestaurantMenuCard";
import { FoodCartCard } from "./FoodCartCard";

export function PersonIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
      <circle cx="12" cy="7" r="4" />
    </svg>
  );
}

export function BotIcon({ className = "w-4 h-4" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 8V4H8" />
      <rect width="16" height="12" x="4" y="8" rx="2" />
      <path d="M2 14h2" />
      <path d="M20 14h2" />
      <path d="M15 13v2" />
      <path d="M9 13v2" />
    </svg>
  );
}

interface ChatMessageProps {
  message: AgentMessage;
  isLastBotResponse?: boolean;
  onRepeat?: () => void;
  onSelectAction?: (query: string) => void;
  isLoading?: boolean;
}

const markdownComponents = {
  table: ({ ...props }: React.HTMLAttributes<HTMLTableElement>) => (
    <div className="overflow-x-auto my-3 rounded-xl border border-zinc-200/80 dark:border-zinc-800 shadow-2xs">
      <table className="min-w-full text-xs md:text-sm border-collapse" {...props} />
    </div>
  ),
  thead: ({ ...props }: React.HTMLAttributes<HTMLTableSectionElement>) => (
    <thead className="bg-zinc-100/90 dark:bg-zinc-800/90 font-semibold text-zinc-800 dark:text-zinc-100 border-b border-zinc-200/80 dark:border-zinc-800" {...props} />
  ),
  th: ({ ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
    <th
      className="px-3.5 py-2.5 text-left text-xs font-semibold text-zinc-700 dark:text-zinc-200 whitespace-nowrap tracking-wide"
      {...props}
    />
  ),
  td: ({ ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
    <td
      className="border-b border-zinc-100 dark:border-zinc-800/50 px-3.5 py-2.5 text-left text-zinc-700 dark:text-zinc-300 tabular-nums"
      {...props}
    />
  ),
  tr: ({ ...props }: React.HTMLAttributes<HTMLTableRowElement>) => (
    <tr
      className="even:bg-zinc-50/60 dark:even:bg-zinc-800/30 hover:bg-orange-50/50 dark:hover:bg-zinc-800/60 transition-colors"
      {...props}
    />
  ),
  h1: ({ ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h1 className="text-lg md:text-xl font-bold mt-3 mb-2 text-zinc-900 dark:text-white tracking-tight" {...props} />
  ),
  h2: ({ ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h2 className="text-base md:text-lg font-bold mt-3 mb-2 text-zinc-900 dark:text-white flex items-center gap-1.5 tracking-tight" {...props} />
  ),
  h3: ({ ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className="text-sm md:text-base font-semibold mt-2.5 mb-1.5 text-zinc-900 dark:text-zinc-100 tracking-tight" {...props} />
  ),
  p: ({ ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
    <p className="mb-2 last:mb-0 leading-relaxed text-zinc-800 dark:text-zinc-200 text-pretty" {...props} />
  ),
  ul: ({ ...props }: React.HTMLAttributes<HTMLUListElement>) => (
    <ul className="list-disc pl-5 my-2 space-y-1 text-zinc-800 dark:text-zinc-200" {...props} />
  ),
  ol: ({ ...props }: React.HTMLAttributes<HTMLOListElement>) => (
    <ol className="list-decimal pl-5 my-2 space-y-1 text-zinc-800 dark:text-zinc-200 tabular-nums" {...props} />
  ),
  li: ({ ...props }: React.LiHTMLAttributes<HTMLLIElement>) => (
    <li className="leading-relaxed" {...props} />
  ),
  strong: ({ ...props }: React.HTMLAttributes<HTMLElement>) => (
    <strong className="font-semibold text-zinc-900 dark:text-white" {...props} />
  ),
  code: ({ ...props }: React.HTMLAttributes<HTMLElement>) => (
    <code className="bg-orange-50 dark:bg-orange-950/40 border border-orange-200/50 dark:border-orange-900/40 px-1.5 py-0.5 rounded-md text-xs font-mono text-orange-600 dark:text-orange-400" {...props} />
  ),
  hr: ({ ...props }: React.HTMLAttributes<HTMLHRElement>) => (
    <hr className="my-3 border-zinc-200 dark:border-zinc-800" {...props} />
  ),
};

export function ChatMessage({
  message,
  isLastBotResponse,
  onRepeat,
  onSelectAction,
  isLoading,
}: ChatMessageProps) {
  const isUser = message.role === "user";
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message.content);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = message.content;
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.warn("Failed to copy message:", err);
    }
  };

  return (
    <div
      className={`flex w-full mb-4 ${
        isUser ? "justify-end" : "justify-start"
      }`}
    >
      <div
        className={`flex items-start gap-3 max-w-[92%] md:max-w-[80%] ${
          isUser ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {/* Avatar */}
        <div
          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 shadow-2xs ${
            isUser
              ? "bg-zinc-800 text-white dark:bg-zinc-700"
              : "bg-[#FC8019] text-white ring-2 ring-orange-500/20"
          }`}
          aria-label={isUser ? "You" : "Assistant"}
        >
          {isUser ? (
            <PersonIcon className="w-4 h-4 text-white" />
          ) : (
            <BotIcon className="w-4.5 h-4.5 text-white" />
          )}
        </div>

        {/* Message Content */}
        <div className={`flex flex-col min-w-0 ${!isUser ? "w-full" : ""}`}>
          <div
            className={`px-4.5 py-3.5 rounded-2xl text-sm leading-relaxed shadow-xs ${
              isUser
                ? "bg-zinc-900 dark:bg-orange-600 text-white rounded-tr-xs whitespace-pre-wrap font-medium"
                : "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 rounded-tl-xs border border-zinc-200/80 dark:border-zinc-800"
            }`}
          >
            {isUser ? (
              message.content
            ) : (
              <>
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={markdownComponents}
                >
                  {message.content}
                </ReactMarkdown>

                {/* Render OrderStatusCard if present */}
                {message.orderData && (
                  <OrderStatusCard order={message.orderData} />
                )}

                {/* Render Restaurant Cards if present */}
                {message.restaurantsData && message.restaurantsData.length > 0 && (
                  <RestaurantListCard
                    restaurants={message.restaurantsData}
                    onViewMenu={(name) => onSelectAction?.(`show menu of ${name}`)}
                    disabled={isLoading}
                  />
                )}

                {/* Render Restaurant Menu UI if present */}
                {message.menuData && (
                  <RestaurantMenuCard menu={message.menuData} />
                )}

                {/* Render Food Cart UI if present */}
                {message.cartData && (
                  <FoodCartCard
                    cart={message.cartData}
                    onAction={(query) => onSelectAction?.(query)}
                    disabled={isLoading}
                  />
                )}
              </>
            )}
          </div>

          {/* Timestamp and Action Row */}
          <div
            className={`flex items-center gap-2 mt-1.5 px-1 ${
              isUser ? "flex-row-reverse" : "flex-row"
            }`}
          >
            <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
              {message.timestamp}
            </span>

            {/* Copy button */}
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? "Copied to clipboard!" : "Copy message"}
              aria-label={copied ? "Copied" : "Copy message"}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors px-1.5 py-0.5 rounded hover:bg-zinc-200/60 dark:hover:bg-zinc-800 cursor-pointer"
            >
              {copied ? (
                <>
                  <svg
                    className="w-3.5 h-3.5 text-emerald-500"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-medium">
                    Copied
                  </span>
                </>
              ) : (
                <>
                  <svg
                    className="w-3.5 h-3.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
                    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                  </svg>
                  <span className="text-[10px] opacity-70 hover:opacity-100 transition-opacity hidden sm:inline">
                    Copy
                  </span>
                </>
              )}
            </button>

            {/* Repeat / Ask Again button on last recent bot response */}
            {!isUser && isLastBotResponse && onRepeat && (
              <button
                type="button"
                onClick={onRepeat}
                title="Ask this question again"
                aria-label="Ask this question again"
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-orange-600 dark:hover:text-orange-400 transition-colors px-1.5 py-0.5 rounded hover:bg-orange-50 dark:hover:bg-zinc-800 cursor-pointer group"
              >
                <svg
                  className="w-3.5 h-3.5 group-hover:-rotate-90 transition-transform duration-200"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                  <path d="M16 21h5v-5" />
                </svg>
                <span className="text-[10px] font-medium text-orange-600 dark:text-orange-400">
                  Ask again
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ChatMessage;
