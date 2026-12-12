// Peso de las páginas prerenderizadas tras `next build`, con gzip-9 y brotli-11.
// Falla si el CSS en línea (el de la portada o el del mapa) o el mapa base pasan de su tope: no dependen del contenido.
// Avisa, sin fallar, si la portada o una ficha pasan de su tope o crecen respecto a la línea base:
// la portada crece con cada vídeo y un aviso no debe bloquear `npm run publicar`.
// Los topes se miden en brotli, que es lo que Vercel sirve a los navegadores (content-encoding: br). Con inlineCss, Next repite
// el CSS en la carga RSC (limitación documentada): brotli lo comprime casi gratis, pero la ventana de 32 KB de gzip no lo alcanza
// y gzip lo cuenta dos veces (unos 8 KiB por página). El gzip se sigue mostrando como referencia.
// `node scripts/tamanos.ts --base` guarda la línea base en scripts/tamanos-base.json.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { IDIOMAS } from "../src/lib/idiomas.ts";
import { URL_MAPA_BASE } from "../src/lib/mapa.ts";

const APP = ".next/server/app";
const BASE = "scripts/tamanos-base.json";
const KIB = 1024;
const TOPE = {
  portada: 22 * KIB,
  // La portada lleva además los estilos del índice (src/app/[lang]/indice.css), unos 4 KB, y los de la puerta al mapa (portada.css).
  // Subió de 44 000 a 45 000 B con el menú del móvil, la línea de carga y la puerta al mapa (dic-2026).
  css: 45_000,
  ficha: 24 * KIB,
  crecimiento: 0.5 * KIB,
  // El mapa de la Ruta: su página (con sus estilos, src/app/[lang]/mapa/mapa.css) y el mapa base que pide al abrirse.
  mapa: 22 * KIB,
  cssMapa: 48_000,
  mapaBase: 120 * KIB,
};

type Peso = { bytes: number; gzip: number; brotli: number };

function pesar(html: Buffer): Peso {
  return {
    bytes: html.length,
    gzip: gzipSync(html, { level: 9 }).length,
    brotli: brotliCompressSync(html, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
  };
}

// CSS en línea: el contenido de los <style> del documento (inlineCss lo repite además en la carga RSC).
function cssEnLinea(html: string): number {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].reduce((n, m) => n + Buffer.byteLength(m[1]), 0);
}

const kib = (n: number) => `${(n / KIB).toFixed(1)} KiB`;

if (!existsSync(join(APP, "es.html"))) {
  console.log(`Aviso: no hay páginas prerenderizadas en ${APP}; no se mide el peso.`);
  process.exit(0);
}

const paginas: Record<string, Peso> = {};
let css = 0;
let cssMapa = 0;
for (const idioma of IDIOMAS) {
  const portada = join(APP, `${idioma}.html`);
  if (!existsSync(portada)) continue;
  const html = readFileSync(portada);
  paginas[`/${idioma}`] = pesar(html);
  css = Math.max(css, cssEnLinea(html.toString("utf8")));
  const mapa = join(APP, idioma, "mapa.html");
  if (existsSync(mapa)) {
    const htmlMapa = readFileSync(mapa);
    paginas[`/${idioma}/mapa`] = pesar(htmlMapa);
    cssMapa = Math.max(cssMapa, cssEnLinea(htmlMapa.toString("utf8")));
  }
  const carpeta = join(APP, idioma, "videos");
  if (!existsSync(carpeta)) continue;
  for (const fichero of readdirSync(carpeta).filter((f) => f.endsWith(".html")).sort()) {
    paginas[`/${idioma}/videos/${fichero.slice(0, -5)}`] = pesar(readFileSync(join(carpeta, fichero)));
  }
}

if (process.argv.includes("--base")) {
  const base = Object.fromEntries(Object.entries(paginas).map(([p, { gzip, brotli }]) => [p, { gzip, brotli }]));
  writeFileSync(BASE, `${JSON.stringify({ css, paginas: base }, null, 2)}\n`);
  console.log(`Línea base guardada en ${BASE}: ${Object.keys(base).length} páginas y ${css} B de CSS.`);
  process.exit(0);
}

const base: { css?: number; paginas?: Record<string, { gzip: number; brotli: number }> } = existsSync(BASE) ? JSON.parse(readFileSync(BASE, "utf8")) : {};
const errores: string[] = [];
const avisos: string[] = [];

for (const idioma of IDIOMAS) {
  const p = paginas[`/${idioma}`];
  if (!p) continue;
  const antes = base.paginas?.[`/${idioma}`];
  const cambio = antes ? ` (antes ${kib(antes.gzip)} / ${kib(antes.brotli)})` : "";
  console.log(`Portada /${idioma}: ${kib(p.gzip)} gzip / ${kib(p.brotli)} brotli${cambio}`);
  if (p.brotli > TOPE.portada) avisos.push(`la portada /${idioma} pasa del tope de ${kib(TOPE.portada)} brotli`);
}

console.log(`CSS en línea: ${css} B${base.css ? ` (antes ${base.css} B)` : ""}`);
if (css > TOPE.css) errores.push(`el CSS en línea pasa de ${TOPE.css} B`);

for (const idioma of IDIOMAS) {
  const p = paginas[`/${idioma}/mapa`];
  if (!p) continue;
  const antes = base.paginas?.[`/${idioma}/mapa`];
  console.log(`Mapa /${idioma}: ${kib(p.gzip)} gzip / ${kib(p.brotli)} brotli${antes ? ` (antes ${kib(antes.gzip)} / ${kib(antes.brotli)})` : ""}`);
  if (p.brotli > TOPE.mapa) avisos.push(`el mapa /${idioma} pasa del tope de ${kib(TOPE.mapa)} brotli`);
}
if (cssMapa) {
  console.log(`CSS en línea del mapa: ${cssMapa} B`);
  if (cssMapa > TOPE.cssMapa) errores.push(`el CSS en línea del mapa pasa de ${TOPE.cssMapa} B`);
}
const mapaBase = join("public", URL_MAPA_BASE);
if (existsSync(mapaBase)) {
  const peso = pesar(readFileSync(mapaBase));
  console.log(`Mapa base ${URL_MAPA_BASE}: ${kib(peso.bytes)}, ${kib(peso.gzip)} gzip / ${kib(peso.brotli)} brotli`);
  if (peso.brotli > TOPE.mapaBase) errores.push(`el mapa base pasa de ${kib(TOPE.mapaBase)} brotli: menos detalle en scripts/mapa.ts`);
}

const fichas = Object.entries(paginas).filter(([p]) => p.includes("/videos/"));
if (fichas.length) {
  const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const br = fichas.map(([, p]) => p.brotli);
  const delta = fichas.map(([p, { brotli }]) => (base.paginas?.[p] ? brotli - base.paginas[p].brotli : 0));
  const media = delta.reduce((a, b) => a + b, 0) / delta.length;
  console.log(
    `Fichas: ${fichas.length}, mediana ${kib(mediana(br))}, máxima ${kib(Math.max(...br))} brotli` +
      ` (mediana ${kib(mediana(fichas.map(([, p]) => p.gzip)))} gzip)${base.paginas ? `; cambio medio ${(media / KIB).toFixed(2)} KiB` : ""}`,
  );
  for (const [p, { brotli }] of fichas) {
    const antes = base.paginas?.[p]?.brotli;
    if (antes !== undefined && brotli - antes > TOPE.crecimiento) avisos.push(`${p} crece ${kib(brotli - antes)} brotli (${kib(antes)} → ${kib(brotli)})`);
    else if (brotli > TOPE.ficha && (antes === undefined || brotli > antes)) avisos.push(`${p} pesa ${kib(brotli)} brotli, más de ${kib(TOPE.ficha)}`);
  }
}

for (const a of avisos) console.log(`  Aviso: ${a}`);
if (errores.length) {
  for (const e of errores) console.error(`ERROR: ${e}`);
  process.exit(1);
}
