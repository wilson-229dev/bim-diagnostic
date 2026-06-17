import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Visualiseur de Diagnostic BIM — Ex-CNCB",
  description:
    "Consultation des pathologies du bâtiment sur maquette numérique IFC (niveau de gravité, fiches de diagnostic).",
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
