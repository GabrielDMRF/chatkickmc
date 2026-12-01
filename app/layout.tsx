import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "KickLink — conecta Minecraft con Kick",
  description: "Vincula tu cuenta de Kick y escribe en el chat desde Minecraft.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
