import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Cuadricula } from "@/components/Cuadricula";
import { Mapa } from "@/components/Mapa";
import { Pagina } from "@/components/Pagina";
import { enIdioma, lugaresDelMapa, tarjeta, todosLosVideos, videosDeLaRuta, videosPublicados } from "@/lib/content";
import { idiomaActual, idiomaDesconocido } from "@/lib/idioma-actual";
import { IDIOMAS, LOCALE_OG, alternativas, ruta } from "@/lib/idiomas";
import { MOSTRAR_BORRADORES, SITIO, jsonLd } from "@/lib/sitio";
import { TEXTOS } from "@/lib/textos";
import "./mapa.css";

// El mapa de la Ruta del Bakalao. Las marcas salen de las fichas: cada vídeo con la etiqueta «ruta del bakalao» y
// coordenadas en `lugar` aparece aquí sin tocar nada más. Debajo, todos los vídeos de la Ruta (también sin JS).

const CAMINO = "/mapa";

function videosRuta() {
  return videosDeLaRuta(MOSTRAR_BORRADORES ? todosLosVideos() : videosPublicados());
}

export async function generateMetadata(): Promise<Metadata> {
  if (await idiomaDesconocido()) return {};
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma];
  return {
    title: t.mapa.titulo,
    description: t.mapa.descripcion,
    alternates: { canonical: ruta(idioma, CAMINO), languages: alternativas(CAMINO), types: { "application/rss+xml": ruta(idioma, "/feed.xml") } },
    openGraph: {
      type: "website",
      siteName: SITIO.nombre,
      locale: LOCALE_OG[idioma],
      alternateLocale: IDIOMAS.filter((i) => i !== idioma).map((i) => LOCALE_OG[i]),
      title: t.mapa.titulo,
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
  const videos = videosRuta();
  const lugares = lugaresDelMapa(videos, idioma);
  const url = `${SITIO.url}${ruta(idioma, CAMINO)}`;
  // Las funciones no viajan a un componente cliente: el mapa recibe solo los textos.
  const { cuenta, ...textosMapa } = t.mapa;

  const datos = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": `${url}#pagina`, name: t.mapa.titulo, description: t.mapa.descripcion, url, inLanguage: idioma, isPartOf: { "@id": `${SITIO.url}/#web` } },
      {
        "@type": "ItemList",
        name: t.mapa.videos,
        itemListElement: videos.map((v, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITIO.url}${ruta(idioma, `/videos/${v.id}`)}`, name: enIdioma(v, idioma).titulo })),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITIO.nombre, item: `${SITIO.url}${ruta(idioma)}` },
          { "@type": "ListItem", position: 2, name: t.mapa.titulo, item: url },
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

        <Mapa lugares={lugares} idioma={idioma} textos={textosMapa} />
        <p className="mapa-sin-js">{t.mapa.sinJs}</p>
        <p className="mapa-nota">{t.mapa.aviso}</p>

        {videos.length > 0 && (
          <section aria-labelledby="videos-ruta" className="mt-20 sm:mt-28">
            <div className="mb-8 flex items-end justify-between gap-6 border-t border-linea pt-8">
              <h2 id="videos-ruta" className="etiqueta">{t.mapa.videos}</h2>
              <span className="etiqueta tabular-nums">{videos.length}</span>
            </div>
            {/* Sin nombres de transición: las miniaturas del mapa ya llevan el de su portada, y uno repetido la anularía. */}
            <Cuadricula tarjetas={videos.map((v) => tarjeta(v, idioma))} idioma={idioma} borrador={t.buscador.borrador} />
          </section>
        )}
      </div>
    </Pagina>
  );
}
