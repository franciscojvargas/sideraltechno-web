"use client";

import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import type { CSSProperties } from "react";
import { A_PORTADA } from "@/lib/transiciones";
import { EnlaceMapa } from "./EnlaceMapa";

export type Seccion = "videos" | "mapa";

export type EnlaceNav = {
  /** La sección de la web a la que lleva; sin ella (el correo), el enlace nunca es «la página actual». */
  seccion?: Seccion;
  href: string;
  texto: string;
  /** La línea de apoyo, solo en el menú del móvil. */
  apoyo?: string;
};

type Props = {
  etiqueta: string;
  enlaces: EnlaceNav[];
  /** En el menú del móvil: una fila por enlace, con el nombre en grande y su línea de apoyo. */
  enMenu?: boolean;
};

// Usa los segmentos de la ruta y no la URL, como el selector de idioma: el HTML prerenderizado coincide con el hidratado.
function useSeccion(): { seccion: Seccion | null; exacta: boolean } {
  const segmentos = useSelectedLayoutSegments().filter((s) => !/^[(_/]/.test(s));
  const [primero] = segmentos;
  if (primero === "mapa") return { seccion: "mapa", exacta: segmentos.length === 1 };
  if (primero === undefined || primero === "videos" || primero === "pagina") return { seccion: "videos", exacta: primero === undefined };
  return { seccion: null, exacta: false };
}

export function Navegacion({ etiqueta, enlaces, enMenu = false }: Props) {
  const { seccion, exacta } = useSeccion();
  return (
    <nav aria-label={etiqueta} className={enMenu ? "marco" : undefined}>
      <ul className={enMenu ? undefined : "nav-barra"}>
        {enlaces.map((e, i) => {
          const actual = e.seccion !== undefined && e.seccion === seccion ? (exacta ? "page" : "true") : undefined;
          const contenido = enMenu ? (
            <>
              <span className="titular">{e.texto}</span>
              {e.apoyo && <span className="etiqueta">{e.apoyo}</span>}
            </>
          ) : (
            <span className="enlace">{e.texto}</span>
          );
          const clase = enMenu ? "menu-enlace" : "etiqueta";
          return (
            <li key={e.href} className={enMenu ? "menu-fila" : undefined} style={enMenu ? ({ "--i": i } as CSSProperties) : undefined}>
              {e.seccion === "mapa" ? (
                <EnlaceMapa href={e.href} aria-current={actual} className={clase}>
                  {contenido}
                </EnlaceMapa>
              ) : e.seccion ? (
                <Link href={e.href} transitionTypes={A_PORTADA} aria-current={actual} className={clase}>
                  {contenido}
                </Link>
              ) : (
                <a href={e.href} className={clase}>
                  {contenido}
                </a>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
