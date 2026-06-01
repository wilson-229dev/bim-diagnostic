import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Gloria BIM Diagnostic Viewer",
  description: "Interactive BIM viewer for IFC diagnostic workflows.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}
