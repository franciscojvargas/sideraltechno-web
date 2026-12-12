import type { Idioma } from "@/lib/idiomas";
import { ruta } from "@/lib/idiomas";
import type { LugarMapa } from "@/lib/mapa";
import { TEXTOS } from "@/lib/textos";
import { EnlaceMapa } from "./EnlaceMapa";
import { Minimapa } from "./Minimapa";

type Props = {
  idioma: Idioma;
  /** Los clubes del mapa (lugaresDelMapa) y cuántos vídeos de la Ruta hay: lo mismo que cuenta la página del mapa. */
  lugares: LugarMapa[];
  videos: number;
};

/**
 * La puerta al mapa de la Ruta en la portada, entre el héroe y el índice: el texto, el botón y el minimapa con los clubes
 * (Minimapa.tsx). Toda la puerta se pulsa: el enlace del botón se extiende sobre ella.
 */
export function MapaEnPortada({ idioma, lugares, videos }: Props) {
  const t = TEXTOS[idioma];
  return (
    <section className="marco" aria-labelledby="titulo-ruta">
      {/* El minimapa va primero (en el móvil queda encima del texto) y, en pantallas anchas, a la derecha. */}
      <div className="relative grid items-center gap-10 border-t border-linea pb-14 pt-10 sm:gap-16 sm:pb-20 sm:pt-16 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <Minimapa lugares={lugares} className="lg:col-start-2 lg:row-start-1" />
        <div className="lg:col-start-1 lg:row-start-1">
          <p className="etiqueta flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
            <span>{t.portada.mapaSerie}</span>
            <span>{t.portada.mapaCuenta(lugares.length, videos)}</span>
          </p>
          <h2 id="titulo-ruta" className="titular mt-5 text-[clamp(2rem,4.6vw,4.5rem)]">{t.portada.mapaTitulo}</h2>
          <span className="regla mt-7" />
          <p className="mt-7 max-w-lg text-lg leading-relaxed text-gris">{t.portada.mapa}</p>
          <EnlaceMapa href={ruta(idioma, "/mapa")} className="puerta-enlace boton-secundario mt-8 justify-center border-blanco/35 py-[0.9rem] text-[0.8125rem] font-bold">
            {t.portada.verMapa}
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </EnlaceMapa>
        </div>
      </div>
    </section>
  );
}
