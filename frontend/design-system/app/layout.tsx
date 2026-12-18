import type { Metadata } from "next";
import "../../src/assets/styles/fonts.css";
import { ThemeProvider, Toaster } from "@wavenexa/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "WaveNexa Design System",
  description: "Tokens, theme and components for WaveNexa AI.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <ThemeProvider>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
