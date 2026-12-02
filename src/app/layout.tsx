import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Swiggy MCP Chatbot — AI Food Ordering Assistant",
    template: "%s | Swiggy MCP Chatbot",
  },
  description:
    "AI-powered Swiggy food ordering assistant and Model Context Protocol (MCP) client built with Next.js 16, LangChain, Groq, and OAuth 2.1 PKCE.",
  keywords: [
    "Swiggy MCP",
    "Swiggy MCP Chatbot",
    "Model Context Protocol",
    "MCP Client",
    "Next.js AI Chatbot",
    "LangChain Groq",
    "OAuth 2.1 PKCE",
    "AI Food Assistant",
  ],
  openGraph: {
    title: "Swiggy MCP Chatbot — AI Food Ordering Assistant",
    description:
      "Search restaurants, browse categorized menus, and manage your Swiggy food cart via natural-language chat powered by MCP, LangChain, and Groq.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Swiggy MCP Chatbot — AI Food Ordering Assistant",
    description:
      "AI-powered Swiggy food ordering assistant built with Next.js 16, Model Context Protocol (MCP), LangChain, Groq, and OAuth 2.1 PKCE.",
  },
  icons: {
    icon: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}

