import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "InsightPeer | Company Intelligence",
  description: "InsightPeer helps you explore data, understand performance, and ask better questions.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
