import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Cuadricula } from "@/components/Cuadricula";
import { type ZonaMapa, Mapa } from "@/components/Mapa";
import { Pagina } from "@/components/Pagina";
import { enElMapa, enIdioma, hechosDeLaRuta, lugaresDelMapa, tarjeta, todosLosVideos, videosDeLaRuta, videosPublicados } from "@/lib/content";
import { idiomaActual, idiomaDesconocido } from "@/lib/idioma-actual";
import { IDIOMAS, IDIOMA_ORIGINAL, LOCALE_OG, alternativas, ruta } from "@/lib/idiomas";
import { ZONAS, cajaDeZona, dentro } from "@/lib/mapa";
import { MOSTRAR_BORRADORES, SITIO, jsonLd } from "@/lib/sitio";
import { TEXTOS } from "@/lib/textos";
import { A_FICHA } from "@/lib/transiciones";
import "./mapa.css";

// El mapa de todo lo contado. Las marcas salen de las fichas: cada vídeo con coordenadas en `lugar` aparece aquí sin
// tocar nada más, y los que llevan la etiqueta «ruta del bakalao» forman la Ruta, que es por donde se abre el mapa y por
// donde pasa el recorrido. Debajo, los vídeos de la Ruta (también los que no tienen un punto), con su portada, y el resto
// de los lugares en una lista de texto: la página pesa poco más con cada vídeo nuevo.

const CAMINO = "/mapa";

function videosDelMapa() {
  const todos = MOSTRAR_BORRADORES ? todosLosVideos() : videosPublicados();
  const deLaRuta = videosDeLaRuta(todos);
  const ruteros = new Set(deLaRuta.map((v) => v.id));
  return { todos, deLaRuta, resto: todos.filter((v) => enElMapa(v) && !ruteros.has(v.id)) };
}

export async function generateMetadata(): Promise<Metadata> {
  if (await idiomaDesconocido()) return {};
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma];
  return {
    title: t.mapa.tituloPagina,
    description: t.mapa.descripcion,
    alternates: { canonical: ruta(idioma, CAMINO), languages: alternativas(CAMINO), types: { "application/rss+xml": ruta(idioma, "/feed.xml") } },
    openGraph: {
      type: "website",
      siteName: SITIO.nombre,
      locale: LOCALE_OG[idioma],
      alternateLocale: IDIOMAS.filter((i) => i !== idioma).map((i) => LOCALE_OG[i]),
      title: t.mapa.tituloPagina,
      description: t.mapa.descripcion,
      url: ruta(idioma, CAMINO),
      images: [{ url: ruta(idioma, "/og.png"), width: 1200, height: 630, alt: t.imagen.alt }],
    },
  };
}

export default async function PaginaMapa() {
  if (await idiomaDesconocido()) notFound();
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma];
  const { todos, deLaRuta, resto } = videosDelMapa();
  const videos = [...deLaRuta, ...resto];
  const lugares = lugaresDelMapa(todos, idioma);
  const url = `${SITIO.url}${ruta(idioma, CAMINO)}`;
  // Las funciones no viajan a un componente cliente: el mapa recibe solo los textos.
  const { cuenta, ...textosMapa } = t.mapa;
  // Los accesos rápidos: solo las zonas donde ya hay algún lugar y, al final, todo.
  const zonas: ZonaMapa[] = [
    ...ZONAS.map((z) => ({ id: z.id, nombre: t.mapa.zonas[z.id], caja: cajaDeZona(z.id) })).filter((z) => lugares.some((l) => dentro(z.caja, [l.x, l.y]))),
    { id: "todo", nombre: t.mapa.zonas.todo, caja: null },
  ];
  const otros = lugares.filter((l) => !l.ruta).sort((a, b) => a.rotulo.localeCompare(b.rotulo, idioma));

  const datos = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url}#pagina`, name: t.mapa.tituloPagina, description: t.mapa.descripcion, url, inLanguage: idioma, isPartOf: { "@id": `${SITIO.url}/#web` } },
      {
        "@type": "ItemList",
        name: t.mapa.titulo,
        itemListElement: videos.map((v, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITIO.url}${ruta(idioma, `/videos/${v.id}`)}`, name: enIdioma(v, idioma).titulo })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITIO.nombre, item: `${SITIO.url}${ruta(idioma)}` },
          { "@type": "ListItem", position: 2, name: t.mapa.serie, item: url },
        ],
      },
    ],
  };

  return (
    <Pagina>
      <div className="marco">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(datos) }} />

        <header className="mapa-cabeza">
          <div>
            <p className="etiqueta flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
              <span>{t.mapa.serie}</span>
              <span>{cuenta(lugares.length, videos.length)}</span>
            </p>
            <h1 className="titular mt-5 text-[clamp(2rem,4.6vw,4.5rem)]">{t.mapa.titulo}</h1>
          </div>
          <p className="mapa-intro">{t.mapa.intro}</p>
        </header>

        <Mapa lugares={lugares} zonas={zonas} hechos={hechosDeLaRuta(todos, idioma)} idioma={idioma} textos={textosMapa} />
        <p className="mapa-sin-js">{t.mapa.sinJs}</p>
        <p className="mapa-nota">{t.mapa.aviso}</p>

        {deLaRuta.length > 0 && (
          <section aria-labelledby="videos-ruta" className="mt-20 sm:mt-28">
            <div className="mb-8 flex items-end justify-between gap-6 border-t border-linea pt-8">
              <h2 id="videos-ruta" className="etiqueta">{t.mapa.videos}</h2>
              <span className="etiqueta tabular-nums">{deLaRuta.length}</span>
            </div>
            {/* Sin nombres de transición: las miniaturas del mapa ya llevan el de su portada, y uno repetido la anularía. */}
            <Cuadricula tarjetas={deLaRuta.map((v) => tarjeta(v, idioma))} idioma={idioma} borrador={t.buscador.borrador} />
          </section>
        )}

        {otros.length > 0 && (
          <section aria-labelledby="lugares-resto" className="mt-16 sm:mt-20">
            <div className="flex items-end justify-between gap-6 border-t border-linea pt-8">
              <h2 id="lugares-resto" className="etiqueta">{t.mapa.videosResto}</h2>
              <span className="etiqueta tabular-nums">{otros.length}</span>
            </div>
            {/* Una lista de texto, compuesta con utilidades que ya existían: el lugar, dónde está y sus vídeos. */}
            <ul className="mt-2 grid gap-x-8 sm:grid-cols-2 xl:grid-cols-3">
              {otros.map((l) => (
                <li key={l.id} className="border-b border-linea pt-3">
                  {/* El sitio va como en la ficha, en español: en la página en inglés se marca su idioma. */}
                  <p className="etiqueta">{l.rotulo} · <span lang={idioma === IDIOMA_ORIGINAL ? undefined : IDIOMA_ORIGINAL}>{l.sitio}</span></p>
                  {/* Cada enlace, con su aire arriba y abajo: el dedo acierta en 48 px. */}
                  {l.videos.map((v) => (
                    <Link key={v.id} href={ruta(idioma, `/videos/${v.id}`)} transitionTypes={A_FICHA} lang={v.lang} className="enlace block pb-3 pt-3 font-bold">{v.titulo}</Link>
                  ))}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Pagina>
  );
}
