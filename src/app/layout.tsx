import type { Metadata } from "next";
import "./globals.css";

// System fonts only: no Google Fonts download, so the build and the demo
// also work on unreliable venue Wi-Fi.

export const metadata: Metadata = {
  title: "Reinventing Networking",
  description: "Nova × Claude Code Hackathon, Madrid 2026",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
