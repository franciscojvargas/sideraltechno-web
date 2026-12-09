import Image from "next/image";
import Link from "next/link";
import { type CSSProperties, ViewTransition } from "react";
import type { Tarjeta } from "@/lib/catalogo";
import { type Idioma, ruta } from "@/lib/idiomas";
import { A_FICHA, COMPARTE, portada } from "@/lib/transiciones";

type Props = {
  tarjetas: Tarjeta[];
  idioma: Idioma;
  borrador: string;
  /** Portadas con nombre de transición (se convierten en la de la ficha). Nunca en los relacionados: ver transiciones.ts. */
  nombres?: boolean;
  /** La que ya lleva el nombre en el héroe: repetido, anularía la transición. */
  excepto?: string;
  /** Tarjetas que esconder al final con 5 columnas, para no dejar una fila coja antes de «Ver más». */
  resto?: number;
  /** Las tarjetas nuevas entran con un fundido escalonado; `desde` es la primera nueva. Solo tras un gesto. */
  entra?: boolean;
  desde?: number;
  /** Cuando la rejilla abre la página (/pagina/n): la primera fila se pide enseguida y la primera portada, antes que nada. */
  arriba?: boolean;
};

// También se pinta en el cliente (buscador): los textos llegan por props.
export function Cuadricula({ tarjetas, idioma, borrador, nombres = false, excepto, resto = 0, entra = false, desde = 0, arriba = false }: Props) {
  const rotulo = (t: Tarjeta) => [t.serie, t.borrador && borrador].filter(Boolean).join(", ");
  return (
    <ul
      className="reja grid grid-cols-2 gap-x-2 gap-y-1 sm:grid-cols-3 sm:gap-1 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6"
      data-resto={resto || undefined}
      data-entra={entra || undefined}
    >
      {tarjetas.map((t, i) => {
        const imagen = (
          <Image
            src={`/portadas/${t.id}.webp`}
            alt={t.titulo}
            width={720}
            height={1280}
            sizes="(min-width: 1536px) 17vw, (min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
            quality={70}
            {...(arriba && i < 6 ? { loading: "eager" as const, ...(i === 0 && { fetchPriority: "high" as const }) } : {})}
            className="aspect-[9/16] h-auto w-full object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.2,0.7,0.2,1)] group-hover:scale-[1.05]"
          />
        );
        return (
          <li key={t.id} className="celda" lang={t.lang} style={entra ? ({ "--i": Math.max(0, i - desde) } as CSSProperties) : undefined}>
            <Link href={ruta(idioma, `/videos/${t.id}`)} transitionTypes={A_FICHA} className="group relative block overflow-hidden bg-carbon-2">
              {nombres && t.id !== excepto ? (
                // El nombre va en un marco que recorta: la foto ampliada por el hover no asoma al empezar el vuelo.
                <ViewTransition name={portada(t.id)} share={COMPARTE} default="none">
                  <span className="block overflow-hidden">{imagen}</span>
                </ViewTransition>
              ) : (
                imagen
              )}
              <span aria-hidden="true" className="velo absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-carbon via-carbon/70 via-30% to-transparent to-65% p-4 sm:p-5">
                <span className="etiqueta">{rotulo(t)}</span>
                <span className="titular mt-2 text-base leading-[1.08] sm:text-lg">{t.titulo}</span>
                <span className="regla mt-3 w-8" />
              </span>
              <span className="rotulo flex-col gap-1.5 bg-carbon px-0.5 pb-4 pt-3" aria-hidden="true">
                <span className="etiqueta">{rotulo(t)}</span>
                <span className="line-clamp-2 min-h-[2.5em] text-[0.8125rem] font-bold uppercase leading-[1.25]">{t.titulo}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
