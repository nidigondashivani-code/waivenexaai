import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WaveNexa AI — Your AI operating system",
  description: "Enterprise voice intelligence for modern revenue teams.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
