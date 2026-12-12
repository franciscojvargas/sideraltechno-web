import Image from "next/image";
import type { CSSProperties } from "react";
import { type LugarMapa, CAJA_MINIMAPA, URL_MINIMAPA, dentro } from "@/lib/mapa";
import "./minimapa.css";

// El club de la página: su punto en rojo, por encima de los demás, y su nombre en caja, como las marcas del mapa.
// En línea y no en minimapa.css: así solo pesa en las fichas que lo llevan (ver el comentario de ese fichero).
const ESTE: CSSProperties = { zIndex: 1, background: "var(--rojo)" };
const ROTULO: CSSProperties = {
  position: "absolute",
  top: "50%",
  transform: "translateY(-50%)",
  padding: "0.3125rem 0.4375rem",
  border: "1px solid var(--linea)",
  borderRadius: 2,
  background: "var(--carbon)",
  fontSize: "0.6875rem",
  lineHeight: 1,
  letterSpacing: "0.04em",
  textTransform: "uppercase",
  whiteSpace: "nowrap",
  color: "var(--blanco)",
};
const SEPARACION = "calc(100% + 0.5rem)";

type Props = {
  /** Los clubes del mapa (lugaresDelMapa). Los que caen fuera del encuadre del minimapa no se pintan. */
  lugares: LugarMapa[];
  /** El club del que habla la página: su punto va en rojo y con su nombre. */
  destacado?: string;
  className?: string;
};

/**
 * El minimapa de la Ruta: un SVG estático (lo genera `npm run mapa` y solo se descarga al acercarse) con los puntos de
 * los clubes encima. Los puntos salen de las fichas, como en el mapa de verdad, y se colocan con el mismo encuadre que
 * el dibujo (CAJA_MINIMAPA). Es decorativo: quien lo usa le pone el enlace y el texto.
 */
export function Minimapa({ lugares, destacado, className = "" }: Props) {
  const [x0, y0, x1, y1] = CAJA_MINIMAPA;
  const puntos = lugares.filter((l) => dentro(CAJA_MINIMAPA, [l.x, l.y]));
  return (
    <div className={`minimapa relative overflow-hidden rounded-sm border border-linea ${className}`} aria-hidden="true">
      <Image src={URL_MINIMAPA} alt="" width={800} height={500} unoptimized loading="lazy" className="block h-full w-full" />
      {puntos.map((l) => {
        const izquierda = ((l.x - x0) / (x1 - x0)) * 100;
        const este = l.id === destacado;
        return (
          <span key={l.id} style={{ left: `${izquierda.toFixed(2)}%`, top: `${(((l.y - y0) / (y1 - y0)) * 100).toFixed(2)}%`, ...(este && ESTE) }}>
            {/* El nombre va a la derecha del punto; si el club queda muy al este, a la izquierda, para que no se salga. */}
            {este && <b style={{ ...ROTULO, ...(izquierda > 68 ? { right: SEPARACION } : { left: SEPARACION }) }}>{l.rotulo}</b>}
          </span>
        );
      })}
    </div>
  );
}
