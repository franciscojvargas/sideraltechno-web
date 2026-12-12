import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ViewTransition } from "react";
import { Markdown } from "@/components/Markdown";
import { Pagina } from "@/components/Pagina";
import { ListaFuentes } from "@/components/Fuentes";
import { Cuadricula } from "@/components/Cuadricula";
import { EnlaceMapa } from "@/components/EnlaceMapa";
import { Minimapa } from "@/components/Minimapa";
import { IconoInstagram, SeguirInstagram } from "@/components/Redes";
import { enElMapa, enIdioma, lugaresDelMapa, tarjeta, todosLosVideos, urlInstagram, urlTiktok, videoPorId, videosDeLaRuta, videosPublicados } from "@/lib/content";
import { fechaISO, fechaLarga } from "@/lib/fechas";
import { idiomaActual, idiomaDesconocido } from "@/lib/idioma-actual";
import { IDIOMAS, IDIOMA_ORIGINAL, LOCALE_OG, alternativas, ruta } from "@/lib/idiomas";
import { PARAMETRO_LUGAR, cercanos } from "@/lib/mapa";
import { MOSTRAR_BORRADORES, SITIO, mailto, jsonLd } from "@/lib/sitio";
import { TEXTOS } from "@/lib/textos";
import { A_FICHA, A_PORTADA, COMPARTE, portada as nombrePortada } from "@/lib/transiciones";

function visibles() {
  return MOSTRAR_BORRADORES ? todosLosVideos() : videosPublicados();
}

function columnasCifras(n: number) {
  if (n === 1) return "";
  if (n === 3) return "md:grid-cols-3";
  if (n === 4) return "sm:grid-cols-2 2xl:grid-cols-4";
  if (n > 4) return "sm:grid-cols-2 xl:grid-cols-3";
  return "sm:grid-cols-2";
}

// Se prerenderizan enteras (ensureStatic en el layout); no necesitan esqueleto de carga.
export const instant = false;

export function generateStaticParams() {
  return visibles().map((v) => ({ id: v.id }));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/videos/[id]">): Promise<Metadata> {
  const { id } = await params;
  const original = videoPorId(id);
  if ((await idiomaDesconocido()) || !original || (original.estado !== "publicado" && !MOSTRAR_BORRADORES)) return {};
  const idioma = await idiomaActual();
  const v = enIdioma(original, idioma);
  const camino = `/videos/${v.id}`;
  // Las etiquetas solo existen en español: en otro idioma la ficha hereda las palabras clave del sitio.
  const etiquetas = idioma === IDIOMA_ORIGINAL ? v.etiquetas : undefined;
  return {
    title: v.titulo,
    description: v.resumen,
    alternates: { canonical: ruta(idioma, camino), languages: alternativas(camino), types: { "application/rss+xml": ruta(idioma, "/feed.xml") } },
    ...(etiquetas && { keywords: etiquetas }),
    openGraph: {
      type: "article",
      siteName: SITIO.nombre,
      locale: LOCALE_OG[idioma],
      alternateLocale: IDIOMAS.filter((i) => i !== idioma).map((i) => LOCALE_OG[i]),
      title: v.titulo,
      description: v.resumen,
      url: ruta(idioma, camino),
      publishedTime: fechaISO(v.publicado),
      modifiedTime: fechaISO(v.actualizado),
      section: v.serie,
      ...(etiquetas && { tags: etiquetas }),
      images: [{ url: ruta(idioma, `${camino}/og.png`), width: 1200, height: 630, alt: v.titulo }],
    },
    robots: v.estado === "publicado" ? undefined : { index: false, follow: false },
  };
}

export default async function PaginaVideo({ params }: PageProps<"/[lang]/videos/[id]">) {
  const { id } = await params;
  const original = videoPorId(id);
  if ((await idiomaDesconocido()) || !original || (original.estado !== "publicado" && !MOSTRAR_BORRADORES)) notFound();
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma].video;
  const v = enIdioma(original, idioma);
  // Solo un borrador sin traducir se lee en otro idioma que la página.
  const langContenido = v.idiomaFicha === idioma ? undefined : v.idiomaFicha;

  const ig = urlInstagram(v);
  const tt = urlTiktok(v);
  const url = `${SITIO.url}${ruta(idioma, `/videos/${v.id}`)}`;
  const fuentesPorClave = new Map(v.fuentes.map((f, i) => [f.clave, i + 1]));
  const creditos = [...(v.creditos.imagenes ?? []), v.creditos.musica, v.creditos.mapa, ...(v.creditos.otros ?? []), v.creditos.voz].filter(Boolean);
  const otros = visibles()
    .filter((x) => x.id !== v.id)
    .map((x) => tarjeta(x, idioma));
  const mas = [...otros.filter((x) => v.relacionados.includes(x.id)), ...otros.filter((x) => !v.relacionados.includes(x.id))].slice(0, 6);
  // Si el vídeo es de un club del mapa de la Ruta: su sitio en el minimapa y los clubes que tiene más cerca.
  const clubes = enElMapa(original) ? lugaresDelMapa(videosDeLaRuta(visibles()), idioma) : [];
  const club = clubes.find((l) => l.videos.some((x) => x.id === v.id));
  const cerca = club ? cercanos(club, clubes) : [];
  const km = new Intl.NumberFormat(idioma === IDIOMA_ORIGINAL ? "es-ES" : "en-GB", { maximumFractionDigits: 1 });

  const datos = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        headline: v.titulo,
        description: v.resumen,
        inLanguage: v.idiomaFicha,
        datePublished: fechaISO(v.publicado),
        dateModified: fechaISO(v.actualizado ?? v.publicado),
        author: { "@id": `${SITIO.url}/#marca` },
        publisher: { "@type": "Organization", "@id": `${SITIO.url}/#marca`, name: SITIO.nombre, url: SITIO.url, sameAs: [SITIO.instagram, SITIO.tiktok] },
        mainEntityOfPage: url,
        image: `${SITIO.url}/portadas/${v.id}.jpg`,
        articleSection: v.serie,
        ...(idioma === IDIOMA_ORIGINAL && { keywords: v.etiquetas.join(", ") }),
        citation: v.fuentes.filter((f) => f.url).map((f) => ({ "@type": "CreativeWork", name: f.titulo ?? f.medio, url: f.url, publisher: f.medio })),
        ...(ig && {
          video: {
            "@type": "VideoObject",
            name: v.titulo,
            description: v.resumen,
            inLanguage: "es",
            thumbnailUrl: `${SITIO.url}/portadas/${v.id}.jpg`,
            uploadDate: fechaISO(v.publicado),
            duration: v.duracion ? `PT${Math.round(v.duracion)}S` : undefined,
            embedUrl: `${ig}embed/`,
            url: ig,
          },
        }),
        ...(v.lugar && { contentLocation: { "@type": "Place", name: v.lugar.nombre, address: [v.lugar.municipio, v.lugar.provincia, v.lugar.pais].filter(Boolean).join(", "), ...(v.lugar.lat ? { geo: { "@type": "GeoCoordinates", latitude: v.lugar.lat, longitude: v.lugar.lon } } : {}) } }),
      },
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITIO.nombre, item: `${SITIO.url}${ruta(idioma)}` },
          { "@type": "ListItem", position: 2, name: v.titulo, item: url },
        ],
      },
    ],
  };

  // La portada de la tarjeta pulsada se convierte en esta (transiciones.ts). Es la imagen LCP: nunca se anima al cargar.
  const portada = (
    <ViewTransition name={nombrePortada(v.id)} share={COMPARTE} default="none">
      <span className="block overflow-hidden">
        <Image src={`/portadas/${v.id}.webp`} alt={v.titulo} lang={langContenido} width={720} height={1280} loading="eager" fetchPriority="high" quality={70} sizes="(min-width: 1024px) 26rem, 90vw" className="aspect-[9/16] h-auto w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]" />
      </span>
    </ViewTransition>
  );

  return (
    <Pagina>
      <article className="marco">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(datos) }} />

        <nav aria-label={t.migas} className="etiqueta pb-8 pt-6 sm:pb-10 sm:pt-4">
          <Link href={ruta(idioma)} transitionTypes={A_PORTADA} className="enlace">{t.videos}</Link>
          <span className="px-2 text-gris-2">/</span>
          <span className="text-blanco/80" lang={langContenido}>{v.serie ?? v.titulo}</span>
        </nav>

        <div className="grid gap-10 sm:gap-12 lg:grid-cols-[minmax(17rem,26rem)_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-20 lg:gap-y-0 xl:gap-x-28">
          <header className="min-w-0 lg:col-start-2 lg:row-start-1">
            <p className="etiqueta flex flex-wrap gap-x-5 gap-y-2 tabular-nums">
              {v.serie && <span lang={langContenido}>{v.serie}</span>}
              {v.publicado && <time dateTime={fechaISO(v.publicado)}>{fechaLarga(v.publicado, idioma)}</time>}
              {v.lugar && <span lang={idioma === IDIOMA_ORIGINAL ? undefined : IDIOMA_ORIGINAL}>{[v.lugar.municipio ?? v.lugar.nombre, v.lugar.provincia].filter(Boolean).join(", ")}</span>}
              {/* Los clubes de la Ruta con coordenadas están en el mapa: el enlace lo abre en este. */}
              {enElMapa(original) && <EnlaceMapa href={`${ruta(idioma, "/mapa")}?${PARAMETRO_LUGAR}=${v.id}`} fuera={!club} className="enlace toque text-blanco/80">{t.enMapa}</EnlaceMapa>}
              {v.estado === "borrador" && <span className="text-blanco/60">{t.borrador}</span>}
            </p>
            <h1 className="titular mt-5 max-w-5xl text-[clamp(2.1rem,4.6vw,5.25rem)]" lang={langContenido}>{v.titulo}</h1>
            <span className="regla mt-7" />
            <p className="mt-7 max-w-3xl text-lg leading-relaxed text-blanco/90 sm:mt-8 sm:text-xl" lang={langContenido}>{v.resumen}</p>
          </header>

          <div className="mx-auto w-full max-w-[20rem] sm:max-w-[24rem] lg:sticky lg:top-28 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mx-0 lg:max-w-none lg:self-start">
            {ig ? (
              <a href={ig} target="_blank" rel="noopener noreferrer" className="group relative block overflow-hidden rounded-sm bg-carbon-2" aria-label={t.verTitulo(v.titulo)}>
                {portada}
                <span className="absolute bottom-5 right-5 flex h-16 w-16 items-center justify-center rounded-full bg-blanco text-carbon shadow-2xl shadow-black/60 transition-transform duration-300 group-hover:scale-110">
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="ml-1 h-7 w-7" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z" /></svg>
                </span>
              </a>
            ) : (
              <div className="overflow-hidden rounded-sm">{portada}</div>
            )}
            {ig && (
              <a href={ig} target="_blank" rel="noopener noreferrer" className="boton mt-4 w-full justify-center">
                <IconoInstagram /> {t.verInstagram}
              </a>
            )}
            {tt && <p className="mt-3 text-center text-xs text-gris">{t.tambienEn} <a href={tt} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-blanco">TikTok</a></p>}
          </div>

          <div className="min-w-0 lg:col-start-2 lg:row-start-2" lang={langContenido}>
            <div className="lg:mt-10">
              <Markdown texto={v.cuerpo} />
            </div>

            {v.cifras.length > 0 && (
              <section aria-label={t.cifras} className="mt-14">
                {/* El dato se mide con su caja (cqi): las palabras largas caben en columnas estrechas sin partirse. */}
                <ol className={`grid overflow-hidden rounded-sm border-l border-t border-linea ${columnasCifras(v.cifras.length)}`}>
                  {v.cifras.map((c, i) => (
                    <li key={i} className="@container border-b border-r border-linea p-5 transition-colors duration-300 hover:bg-carbon-2 sm:p-6">
                      <p className="titular text-[clamp(1.4rem,16cqi,2.6rem)] hyphens-auto break-words">{c.dato}</p>
                      <p className="mt-3 text-sm leading-relaxed text-blanco/85">{c.texto}</p>
                      <p className="mt-3 text-xs text-gris-2" lang={idioma}>
                        {c.fuentes.length > 1 ? t.fuentes : t.fuente}{" "}
                        {[...c.fuentes].sort((a, b) => (fuentesPorClave.get(a) ?? 0) - (fuentesPorClave.get(b) ?? 0)).map((k, j) => (
                          <a key={k} href={`#fuentes-${k}`} className="tabular-nums underline decoration-gris-2 underline-offset-4 hover:text-blanco">
                            {j > 0 && ", "}
                            {String(fuentesPorClave.get(k)).padStart(2, "0")}
                          </a>
                        ))}
                      </p>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {v.correcciones.length > 0 && (
              <section aria-labelledby="correcciones" className="mt-14 border-l-2 border-rojo pl-5">
                <h2 className="etiqueta mb-4" id="correcciones" lang={idioma}>{t.corregimos}</h2>
                <ul className="space-y-5 text-sm leading-relaxed">
                  {v.correcciones.map((c, i) => (
                    <li key={i}>
                      <p className="text-gris-2" lang={idioma}>{fechaLarga(c.fecha, idioma)}</p>
                      <p className="mt-1"><span className="text-gris" lang={idioma}>{t.deciamos}</span>{c.error}</p>
                      <p><span className="text-gris" lang={idioma}>{t.correcto}</span>{c.correccion}</p>
                      {c.video && c.video !== v.id && <p className="mt-1" lang={idioma}><Link href={ruta(idioma, `/videos/${c.video}`)} transitionTypes={A_FICHA} className="underline decoration-gris-2 underline-offset-4">{t.verCorreccion}</Link></p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {club && (
              <section aria-labelledby="en-el-mapa" className="mt-14" lang={idioma}>
                <h2 className="etiqueta mb-6" id="en-el-mapa">{t.enElMapa}</h2>
                {/* Compuesto con utilidades que ya existían: ni una regla nueva en el CSS de las fichas. */}
                <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
                  <EnlaceMapa href={`${ruta(idioma, "/mapa")}?${PARAMETRO_LUGAR}=${club.id}`} aria-label={t.verClubEnMapa(club.rotulo)} className="block">
                    <Minimapa lugares={clubes} destacado={club.id} />
                  </EnlaceMapa>
                  {cerca.length > 0 && (
                    <div>
                      <h3 className="etiqueta">{t.cerca}</h3>
                      <ul className="mt-2 text-sm">
                        {cerca.map(({ lugar, km: distancia }) => (
                          <li key={lugar.id} className="flex items-center justify-between gap-4 border-b border-linea pb-3 pt-3">
                            <Link href={ruta(idioma, `/videos/${lugar.videos[0].id}`)} transitionTypes={A_FICHA} className="enlace toque font-bold">{lugar.rotulo}</Link>
                            {/* Por debajo de 10 km, con un decimal: de Barraca a Chocolate hay medio kilómetro. */}
                            <span className="shrink-0 tabular-nums text-gris">{t.aKm(km.format(distancia < 10 ? distancia : Math.round(distancia)))}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 text-xs text-gris-2">{t.enLineaRecta}</p>
                    </div>
                  )}
                </div>
              </section>
            )}

            <div className="mt-14 flex max-w-3xl flex-col gap-5 rounded-sm border border-linea p-6 sm:flex-row sm:items-center sm:justify-between" lang={idioma}>
              <p className="titular text-lg">{t.masHistorias}</p>
              <SeguirInstagram />
            </div>

            <section aria-labelledby="fuentes" className="mt-16">
              <h2 className="etiqueta mb-6" id="fuentes" lang={idioma}>{t.fuentes}</h2>
              <ListaFuentes fuentes={v.fuentes} idioma={idioma} />
              <ul className="mt-6 space-y-1 text-xs leading-relaxed text-gris-2">
                {creditos.map((c, i) => <li key={i}>{c}</li>)}
              </ul>
              <p className="mt-6 text-sm text-gris" lang={idioma}>
                {t.datoMal}{" "}
                <a href={mailto(`${t.asuntoCorreccion}: ${v.titulo}`)} className="text-blanco underline decoration-gris-2 underline-offset-4 hover:decoration-rojo">{TEXTOS[idioma].escribenos}</a>.
              </p>
            </section>
          </div>
        </div>

        {mas.length > 0 && (
          <section aria-labelledby="mas" className="mt-20 sm:mt-28">
            <div className="mb-8 flex items-end justify-between gap-6 border-t border-linea pt-8">
              <h2 id="mas" className="etiqueta">{t.masVideos}</h2>
              <Link href={`${ruta(idioma)}#videos`} transitionTypes={A_PORTADA} className="etiqueta enlace text-blanco/80">{t.verTodos}</Link>
            </div>
            {/* Sin nombres de transición: la ficha ya lleva el de su portada y uno repetido en la página siguiente la anularía. */}
            <Cuadricula tarjetas={mas} idioma={idioma} borrador={TEXTOS[idioma].buscador.borrador} />
          </section>
        )}
      </article>
    </Pagina>
  );
}
