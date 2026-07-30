import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LUMINARC — 穿越光的边界",
  description: "沉浸式实时 3D 宇宙光束航行体验。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
