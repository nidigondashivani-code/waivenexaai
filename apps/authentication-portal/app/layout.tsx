import type { Metadata } from "next";
import { DM_Mono, Manrope } from "next/font/google";
import { ThemeProvider, Toaster } from "@wavenexa/ui-components";
import { AuthProvider } from "@/lib/auth/auth-provider";
import "./globals.css";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope", display: "swap" });
const dmMono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-dm-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "WaveNexa AI", template: "%s · WaveNexa AI" },
  description: "Enterprise voice intelligence for modern revenue teams.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${manrope.variable} ${dmMono.variable}`}>
      <body>
        <ThemeProvider config={{ defaultMode: "light" }}>
          <AuthProvider>{children}</AuthProvider>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
