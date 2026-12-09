// El índice de vídeos: tarjetas, filtros, orden y páginas. Sin dependencias de servidor: lo usan la portada, /pagina/n,
// el catálogo JSON y el buscador del navegador, y así los cuatro filtran y paginan igual.
import { coincide, palabrasUnicas } from "./texto.ts";
import { type TipoVideo, esTipo } from "./tipos.ts";

/**
 * Vídeos por tanda en el índice y por página en /pagina/n. Es múltiplo de 2, 3, 4 y 6, las columnas de la rejilla,
 * para que ninguna fila quede coja antes de «Ver más». Con 5 columnas (xl), el índice esconde la fila incompleta
 * mientras quedan vídeos por mostrar (data-resto en Cuadricula y su regla en globals.css).
 */
export const POR_PAGINA = 24;

/** Lo que pinta una tarjeta de la rejilla. lang solo si la ficha no está en el idioma de la página. */
export type Tarjeta = {
  id: string;
  titulo: string;
  serie?: string;
  tipo?: TipoVideo;
  borrador?: true;
  lang?: string;
};

export type Orden = "recientes" | "antiguos";
export type Filtros = { q: string; tema: TipoVideo | null; orden: Orden };
export type Tema = { tipo: TipoVideo; n: number };

export const SIN_FILTROS: Filtros = { q: "", tema: null, orden: "recientes" };

/** Lo más largo que se busca: también lo que se acepta de la URL. */
export const MAX_CONSULTA = 80;

/** Los filtros de una URL (?q=…&tema=…&orden=antiguos). Lo que no se reconoce se ignora: la URL nunca rompe el índice. */
export function leerFiltros(params: URLSearchParams): Filtros {
  const tema = params.get("tema");
  return {
    q: (params.get("q") ?? "").replace(/\s+/g, " ").trimStart().slice(0, MAX_CONSULTA),
    tema: esTipo(tema) ? tema : null,
    orden: params.get("orden") === "antiguos" ? "antiguos" : "recientes",
  };
}

/** La parte ?… de la URL con esos filtros; vacía sin ninguno. */
export function filtrosEnUrl(f: Filtros): string {
  const p = new URLSearchParams();
  if (f.q.trim()) p.set("q", f.q.trim());
  if (f.tema) p.set("tema", f.tema);
  if (f.orden !== "recientes") p.set("orden", f.orden);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function conFiltros(f: Filtros): boolean {
  return f.q.trim() !== "" || f.tema !== null || f.orden !== "recientes";
}

/** Texto en el que se busca: el índice completo si ya llegó; si no, título y serie. */
function textoDe(t: Tarjeta, textos?: Record<string, string> | null): string {
  return textos?.[t.id] ?? palabrasUnicas(`${t.titulo} ${t.serie ?? ""}`);
}

/** Las tarjetas que cumplen la consulta (todas sus palabras, sin tildes ni mayúsculas), sin mirar el tema. */
export function buscar(tarjetas: Tarjeta[], q: string, textos?: Record<string, string> | null): Tarjeta[] {
  return q.trim() ? tarjetas.filter((t) => coincide(textoDe(t, textos), q)) : tarjetas;
}

/** Consulta, tema y orden. Las tarjetas llegan de la más reciente a la más antigua. */
export function filtrar(tarjetas: Tarjeta[], f: Filtros, textos?: Record<string, string> | null): Tarjeta[] {
  const r = buscar(tarjetas, f.q, textos).filter((t) => !f.tema || t.tipo === f.tema);
  return f.orden === "antiguos" ? r.slice().reverse() : r;
}

/** Los temas con algún vídeo, del que más tiene al que menos (a igualdad, en el orden del esquema). */
export function temas(tarjetas: Tarjeta[], orden: readonly TipoVideo[]): Tema[] {
  const n = new Map<TipoVideo, number>();
  for (const t of tarjetas) if (t.tipo) n.set(t.tipo, (n.get(t.tipo) ?? 0) + 1);
  return orden.filter((tipo) => n.has(tipo)).map((tipo) => ({ tipo, n: n.get(tipo)! })).sort((a, b) => b.n - a.n);
}

export function totalPaginas(n: number): number {
  return Math.max(1, Math.ceil(n / POR_PAGINA));
}

/** La página n (desde 1) de una lista. */
export function pagina<T>(lista: T[], n: number): T[] {
  return lista.slice((n - 1) * POR_PAGINA, n * POR_PAGINA);
}

/**
 * Los números de la paginación: la primera, la última y las vecinas de la actual; null donde se saltan páginas.
 * paginasVisibles(6, 12) → [1, null, 5, 6, 7, null, 12]. Un salto de una sola página se muestra entero.
 */
export function paginasVisibles(actual: number, total: number): (number | null)[] {
  const n = new Set([1, total, actual - 1, actual, actual + 1].filter((p) => p >= 1 && p <= total));
  const orden = [...n].sort((a, b) => a - b);
  const salida: (number | null)[] = [];
  for (const p of orden) {
    const previa = salida.at(-1);
    if (typeof previa === "number" && p - previa === 2) salida.push(previa + 1);
    else if (typeof previa === "number" && p - previa > 2) salida.push(null);
    salida.push(p);
  }
  return salida;
}
