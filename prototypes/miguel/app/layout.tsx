import "./globals.css";
import Link from "next/link";
import type { ReactNode } from "react";

export const metadata = { title: "Llamada de 20 minutos · prototipo Miguel" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="top">
          <strong>Llamada de 20 minutos</strong>
          <Link href="/">Busco</Link>
          <Link href="/guia">Ser guía</Link>
          <Link href="/cadena">Cadena</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
