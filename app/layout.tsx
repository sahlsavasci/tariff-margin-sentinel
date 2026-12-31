import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Public_Sans } from "next/font/google";
import "./globals.css";

// globals.css (shadcn) membaca --font-sans dari sini. Font variabel, jadi bobot tidak didaftar.
const publicSans = Public_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Tariff & Margin Sentinel",
};

// Tipe props ditulis eksplisit: LayoutProps global baru ada setelah next build,
// sedangkan CI menjalankan typecheck sebelum build.
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${publicSans.variable} antialiased`}>
      <body className="min-h-dvh bg-[#F8FAFC] text-[#0F2942]">{children}</body>
    </html>
  );
}
