import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Cuadricula } from "@/components/Cuadricula";
import { Pagina } from "@/components/Pagina";
import { pagina, paginasVisibles, totalPaginas } from "@/lib/catalogo";
import { tarjeta, todosLosVideos, videosPublicados } from "@/lib/content";
import { idiomaActual, idiomaDesconocido } from "@/lib/idioma-actual";
import { IDIOMAS, type Idioma, alternativas, ruta } from "@/lib/idiomas";
import { MOSTRAR_BORRADORES } from "@/lib/sitio";
import { TEXTOS } from "@/lib/textos";
import { A_PORTADA } from "@/lib/transiciones";
import "../../indice.css";

// El índice por páginas, estático: lo que sigue a la portada sin JS y lo que recorren los buscadores.
// Con JS, «Ver más» añade las tarjetas en la propia portada y nadie llega aquí. La página 1 es la portada (next.config.ts).

function tarjetas(idioma: Idioma) {
  return (MOSTRAR_BORRADORES ? todosLosVideos() : videosPublicados()).map((v) => tarjeta(v, idioma));
}

/** El número de la URL si es una página que existe (de la 2 a la última); si no, null. */
function numero(n: string, total: number): number | null {
  if (!/^[1-9]\d{0,3}$/.test(n)) return null;
  const p = Number(n);
  return p >= 2 && p <= total ? p : null;
}

export const instant = false;

export function generateStaticParams() {
  const total = totalPaginas(tarjetas(IDIOMAS[0]).length);
  return Array.from({ length: total - 1 }, (_, i) => ({ n: String(i + 2) }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/pagina/[n]">): Promise<Metadata> {
  const { n } = await params;
  const idioma = await idiomaActual();
  const p = numero(n, totalPaginas(tarjetas(idioma).length));
  if ((await idiomaDesconocido()) || !p) return {};
  const camino = `/pagina/${p}`;
  return {
    title: TEXTOS[idioma].paginacion.tituloPagina(p),
    alternates: { canonical: ruta(idioma, camino), languages: alternativas(camino) },
    // Las fichas están en el sitemap: estas páginas solo sirven para llegar a ellas.
    robots: { index: false, follow: true },
  };
}

export default async function PaginaDelIndice({ params }: PageProps<"/[lang]/pagina/[n]">) {
  const { n } = await params;
  if (await idiomaDesconocido()) notFound();
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma];
  const todas = tarjetas(idioma);
  const total = totalPaginas(todas.length);
  const p = numero(n, total);
  if (!p) notFound();
  const enlace = (k: number) => (k === 1 ? `${ruta(idioma)}#videos` : ruta(idioma, `/pagina/${k}`));

  return (
    <Pagina>
      <section className="marco" aria-labelledby="titulo-pagina">
        <nav aria-label={t.video.migas} className="etiqueta pb-8 pt-6 sm:pb-10 sm:pt-4">
          <Link href={ruta(idioma)} transitionTypes={A_PORTADA} className="enlace">{t.video.videos}</Link>
          <span className="px-2 text-gris-2">/</span>
          <span className="text-blanco/80">{t.paginacion.pagina(p, total)}</span>
        </nav>

        <div className="mb-8 flex flex-col gap-6 border-t border-linea pt-8 sm:flex-row sm:items-end sm:justify-between">
          <h1 id="titulo-pagina" className="titular text-[clamp(2rem,4.6vw,4rem)]">{t.buscador.todos}</h1>
          <Link href={`${ruta(idioma)}#videos`} transitionTypes={A_PORTADA} className="etiqueta enlace text-blanco/80">{t.paginacion.buscarEnTodos}</Link>
        </div>

        <Cuadricula tarjetas={pagina(todas, p)} idioma={idioma} borrador={t.buscador.borrador} nombres arriba />

        <nav aria-label={t.paginacion.paginas} className="paginacion mt-14 border-t border-linea pt-8 sm:mt-20">
          <Link href={enlace(p - 1)} transitionTypes={A_PORTADA} rel="prev" className="paso">
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
            <span>{t.paginacion.anterior}</span>
          </Link>
          <ol className="paginas">
            {paginasVisibles(p, total).map((k, i) =>
              k === null ? (
                <li key={`salto-${i}`} aria-hidden="true" className="salto">…</li>
              ) : (
                <li key={k}>
                  <Link href={enlace(k)} transitionTypes={A_PORTADA} aria-current={k === p ? "page" : undefined}>{k}</Link>
                </li>
              ),
            )}
          </ol>
          {p < total ? (
            <Link href={enlace(p + 1)} transitionTypes={A_PORTADA} rel="next" className="paso">
              <span>{t.paginacion.siguiente}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
            </Link>
          ) : (
            <span aria-hidden="true" className="paso hueco">{t.paginacion.siguiente}</span>
          )}
        </nav>
      </section>
    </Pagina>
  );
}
