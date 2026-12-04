import type { Metadata } from "next";
import localFont from "next/font/local";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import { Analytics } from "@vercel/analytics/react";

const bricolage = localFont({
  src: "./fonts/BricolageGrotesqueLatin.woff2",
  weight: "400 700",
  variable: "--font-bricolage",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "VedaAI",
  description: "AI Assessment Creator",
};

// Nonce-based CSP requires every page to be rendered per request.
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${bricolage.variable} ${inter.variable}`}>
      <body className="min-h-screen">
        {children}
        <Toaster position="top-right" />
        <Analytics />
      </body>
    </html>
  );
}
