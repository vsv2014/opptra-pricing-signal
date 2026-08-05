import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Opptra Pricing Signal",
  description: "A decision-support workspace for marketplace pricing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
