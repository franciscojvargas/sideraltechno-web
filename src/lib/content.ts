import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { Tarjeta } from "./catalogo.ts";
import { type Idioma, IDIOMA_ORIGINAL } from "./idiomas.ts";
import { type HechoMapa, type Horquilla, type LugarMapa, ANOS_RUTA, ETIQUETA_RUTA, proyectar } from "./mapa.ts";
import { VideoFrontmatterSchema, type Video, type VideoFrontmatter } from "./schema.ts";

const RAIZ = path.join(process.cwd(), "content", "videos");

class ErrorContenido extends Error {
  fichero: string;
  constructor(fichero: string, mensaje: string) {
    super(`${fichero}: ${mensaje}`);
    this.fichero = fichero;
  }
}

function aTextoPlano(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function leerFichero(fichero: string): Video {
  const ruta = path.join(RAIZ, fichero);
  const bruto = fs.readFileSync(ruta, "utf8");
  const { data, content } = matter(bruto);
  const res = VideoFrontmatterSchema.safeParse(data);
  if (!res.success) {
    const detalle = res.error.issues.map((i) => `  - ${i.path.join(".") || "(raíz)"}: ${i.message}`).join("\n");
    throw new ErrorContenido(fichero, `metadatos no válidos\n${detalle}`);
  }
  const fm = res.data;
  if (fm.id !== fichero.replace(/\.md$/, "")) {
    throw new ErrorContenido(fichero, `el id «${fm.id}» no coincide con el nombre del fichero`);
  }
  const claves = new Set(fm.fuentes.map((f) => f.clave));
  if (claves.size !== fm.fuentes.length) throw new ErrorContenido(fichero, "hay claves de fuente repetidas");
  for (const c of fm.cifras) {
    for (const k of c.fuentes) {
      if (!claves.has(k)) throw new ErrorContenido(fichero, `la cifra «${c.dato}» cita una fuente que no existe: ${k}`);
    }
  }
  if (fm.estado === "publicado" && !fm.publicado) throw new ErrorContenido(fichero, "un vídeo publicado necesita fecha «publicado»");
  const cuerpo = content.trim();
  if (cuerpo.length < 200) throw new ErrorContenido(fichero, "el texto es demasiado corto (< 200 caracteres)");
  if (fm.estado === "publicado" && !fm.en) throw new ErrorContenido(fichero, "un vídeo publicado necesita su versión en inglés (bloque «en»)");
  if (fm.en) comprobarTraduccion(fichero, fm, cuerpo);
  return { ...fm, cuerpo, cuerpoPlano: aTextoPlano(cuerpo) };
}

// La traducción va pieza a pieza con el original: nada sin traducir y nada de más.
function comprobarTraduccion(fichero: string, fm: VideoFrontmatter, cuerpo: string) {
  const en = fm.en!;
  const distinto = (que: string, a: number, b: number) => {
    if (a !== b) throw new ErrorContenido(fichero, `en inglés hay ${b} ${que} y en español ${a}`);
  };
  distinto("cifras", fm.cifras.length, en.cifras.length);
  distinto("correcciones", fm.correcciones.length, en.correcciones.length);
  distinto("créditos de imágenes", fm.creditos.imagenes?.length ?? 0, en.creditos.imagenes?.length ?? 0);
  distinto("créditos «otros»", fm.creditos.otros?.length ?? 0, en.creditos.otros?.length ?? 0);
  for (const campo of ["serie", "musica", "mapa"] as const) {
    const es = campo === "serie" ? fm.serie : fm.creditos[campo];
    const tr = campo === "serie" ? en.serie : en.creditos[campo];
    if (!es !== !tr) throw new ErrorContenido(fichero, `«${campo}» tiene que estar en los dos idiomas o en ninguno`);
  }
  const enlaces = (md: string) => [...md.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]).sort();
  if (enlaces(en.cuerpo).join() !== enlaces(cuerpo).join()) {
    throw new ErrorContenido(fichero, "el texto en inglés no enlaza a las mismas direcciones que el español");
  }
}

let cache: Video[] | null = null;

export function todosLosVideos(): Video[] {
  if (cache && process.env.NODE_ENV === "production") return cache;
  const ficheros = fs
    .readdirSync(RAIZ)
    .filter((f) => f.endsWith(".md"))
    .sort();
  const videos = ficheros.map(leerFichero);
  const ids = new Set(videos.map((v) => v.id));
  for (const v of videos) {
    v.relacionadosPendientes = v.relacionados.filter((r) => !ids.has(r));
    v.relacionados = v.relacionados.filter((r) => ids.has(r));
    for (const c of v.correcciones) {
      if (c.video && !ids.has(c.video)) throw new ErrorContenido(`${v.id}.md`, `corrección que apunta a un vídeo que no existe: ${c.video}`);
    }
  }
  // Lo último publicado, primero; los borradores (sin fecha) encima. El mismo día, por número de producción.
  videos.sort((a, b) => (b.publicado ?? "9999").localeCompare(a.publicado ?? "9999") || b.numero.localeCompare(a.numero));
  cache = videos;
  return videos;
}

export function videosPublicados(): Video[] {
  return todosLosVideos().filter((v) => v.estado === "publicado");
}

export function videoPorId(id: string): Video | undefined {
  return todosLosVideos().find((v) => v.id === id);
}

export function urlInstagram(v: Video): string | undefined {
  return v.instagram ? `https://www.instagram.com/sideral_techno/reel/${v.instagram}/` : undefined;
}
export function urlTiktok(v: Video): string | undefined {
  return v.tiktok ? `https://www.tiktok.com/@sideral_techno/video/${v.tiktok}` : undefined;
}

/** Lo que necesita una tarjeta de la rejilla (y el buscador para filtrarla). Sin campos vacíos: viaja en el catálogo JSON. */
export function tarjeta(v: Video, idioma: Idioma): Tarjeta {
  const t = enIdioma(v, idioma);
  return {
    id: t.id,
    titulo: t.titulo,
    ...(t.serie && { serie: t.serie }),
    ...(t.tipo && { tipo: t.tipo }),
    ...(t.estado === "borrador" && { borrador: true as const }),
    ...(t.idiomaFicha !== idioma && { lang: t.idiomaFicha }),
  };
}

/** La ficha tal como se lee en un idioma. Sin traducción (solo en borradores) queda el original, marcado con su idioma. */
export function enIdioma(v: Video, idioma: Idioma): Video & { idiomaFicha: Idioma } {
  const en = idioma === "en" ? v.en : undefined;
  if (!en) return { ...v, idiomaFicha: IDIOMA_ORIGINAL };
  return {
    ...v,
    idiomaFicha: idioma,
    titulo: en.titulo,
    serie: en.serie,
    resumen: en.resumen,
    cuerpo: en.cuerpo,
    cuerpoPlano: aTextoPlano(en.cuerpo),
    cifras: v.cifras.map((c, i) => ({ ...c, ...en.cifras[i] })),
    correcciones: v.correcciones.map((c, i) => ({ ...c, ...en.correcciones[i] })),
    creditos: en.creditos,
  };
}

/** Los vídeos de la Ruta del Bakalao: los que llevan su etiqueta. Con sitio o sin él (el de la carretera no tiene un punto). */
export function videosDeLaRuta(videos: Video[]): Video[] {
  return videos.filter((v) => v.etiquetas.some((e) => e.trim().toLowerCase() === ETIQUETA_RUTA));
}

/** Si la ficha sale en el mapa: su lugar tiene coordenadas. */
export function enElMapa(v: Video): v is Video & { lugar: NonNullable<Video["lugar"]> & { lat: number; lon: number } } {
  return v.lugar?.lat !== undefined && v.lugar.lon !== undefined;
}

type Epoca = number | { desde: number; hasta: number };
const horquilla = (e: Epoca): Horquilla => (typeof e === "number" ? [e, e] : [e.desde, e.hasta]);
function horquillas(lugares: { abre?: Epoca; cierra?: Epoca }[]): Pick<LugarMapa, "abre" | "cierra"> {
  const abre = lugares.find((l) => l.abre !== undefined)?.abre;
  const cierra = lugares.find((l) => l.cierra !== undefined)?.cierra;
  return { ...(abre !== undefined && { abre: horquilla(abre) }), ...(cierra !== undefined && { cierra: horquilla(cierra) }) };
}

/**
 * Lo que las fichas de la Ruta cuentan de cada año: las cifras cuyo dato lleva un año de los que recorre «año a año»
 * («1984», «Hacia 1980»). Cada una es de su ficha, con sus fuentes allí. Primero hablan los clubes: de una ficha que no
 * es de un lugar del mapa solo se toman los años de los que ningún club dice nada («hacia 1996, la Ruta se apagó»).
 */
export function hechosDeLaRuta(videos: Video[], idioma: Idioma): HechoMapa[] {
  const hechos: (HechoMapa & { club: boolean })[] = [];
  for (const v of videosDeLaRuta(videos)) {
    const t = enIdioma(v, idioma);
    v.cifras.forEach((c, i) => {
      const texto = t.cifras[i]?.texto;
      if (!texto) return;
      for (const ano of new Set((c.dato.match(/\b(?:19|20)\d\d\b/g) ?? []).map(Number))) {
        if (ano < ANOS_RUTA[0] || ano > ANOS_RUTA[1]) continue;
        const club = enElMapa(v);
        const nombre = club ? (v.lugar.rotulo ?? v.lugar.nombre) : undefined;
        // Dos fichas del mismo club cuentan a veces lo mismo del mismo año: se queda la más reciente.
        if (nombre && hechos.some((h) => h.ano === ano && h.nombre === nombre)) continue;
        hechos.push({ ano, id: v.id, ...(nombre && { nombre }), texto, ...(t.idiomaFicha !== idioma && { lang: t.idiomaFicha }), club });
      }
    });
  }
  const conClub = new Set(hechos.filter((h) => h.club).map((h) => h.ano));
  return hechos
    .filter((h) => h.club || !conClub.has(h.ano))
    .sort((a, b) => a.ano - b.ano)
    .map(({ ano, id, nombre, texto, lang }) => ({ ano, id, ...(nombre && { nombre }), texto, ...(lang && { lang }) }));
}

/** Dos fichas a menos de esta distancia (km) hablan del mismo local. */
const MISMO_SITIO = 0.03;

/**
 * Los lugares del mapa: cada vídeo con coordenadas. Dos vídeos del mismo sitio (Barraca) son un solo punto con dos
 * fichas; el nombre y el id son los del primero que se hizo. Los de la Ruta del Bakalao van marcados: por ellos pasa el
 * recorrido y con ellos se abre el mapa. Salen por orden de importancia (primero los de la Ruta; después, más vídeos, y
 * después el más reciente): si dos rótulos no caben, se queda el del primero, y ese es también el orden en que el
 * tabulador recorre las marcas. `videos` llega como en el índice, del más reciente al más antiguo.
 */
export function lugaresDelMapa(videos: Video[], idioma: Idioma): LugarMapa[] {
  type EnMapa = Video & { lugar: { lat: number; lon: number } };
  const ruteros = new Set(videosDeLaRuta(videos).map((v) => v.id));
  const sitios: { x: number; y: number; videos: EnMapa[] }[] = [];
  for (const v of videos) {
    if (!enElMapa(v)) continue;
    const [x, y] = proyectar(v.lugar.lat, v.lugar.lon);
    // A menos de 30 m es el mismo local, aunque dos fichas hayan apuntado sus coordenadas con un decimal distinto.
    const sitio = sitios.find((s) => Math.hypot(s.x - x, s.y - y) < MISMO_SITIO);
    if (sitio) sitio.videos.push(v);
    else sitios.push({ x, y, videos: [v] });
  }
  const deLaRuta = (s: { videos: EnMapa[] }) => (s.videos.some((v) => ruteros.has(v.id)) ? 1 : 0);
  return sitios
    .sort((a, b) => deLaRuta(b) - deLaRuta(a) || b.videos.length - a.videos.length)
    .map(({ videos: vs }) => {
      const primero = vs.reduce((a, b) => (a.numero.localeCompare(b.numero) <= 0 ? a : b));
      const lugar = primero.lugar;
      const [x, y] = proyectar(lugar.lat, lugar.lon);
      return {
        id: primero.id,
        rotulo: lugar.rotulo ?? lugar.nombre,
        sitio: [lugar.municipio ?? lugar.nombre, lugar.provincia ?? lugar.pais].filter(Boolean).join(", "),
        x,
        y,
        ...(vs.some((v) => v.lugar.aproximado) && { aproximado: true as const }),
        ...(vs.some((v) => ruteros.has(v.id)) && { ruta: true as const }),
        // Las fechas, de la primera ficha del lugar que las dé (dos fichas del mismo club dicen lo mismo).
        ...horquillas(vs.map((v) => v.lugar)),
        videos: vs.map((v) => {
          const t = enIdioma(v, idioma);
          return { id: v.id, titulo: t.titulo, ...(t.idiomaFicha !== idioma && { lang: t.idiomaFicha }) };
        }),
      };
    });
}
