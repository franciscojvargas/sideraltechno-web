// Peso de las páginas prerenderizadas tras `next build`, con gzip-9 y brotli-11.
// Falla si el CSS en línea pasa del tope: no depende del contenido y solo crece con el diseño.
// Avisa, sin fallar, si la portada pasa de su tope o una ficha pasa de 35 KiB o crece respecto a la línea base:
// la portada crece con cada vídeo y un aviso no debe bloquear `npm run publicar`.
// `node scripts/tamanos.ts --base` guarda la línea base en scripts/tamanos-base.json.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import { IDIOMAS } from "../src/lib/idiomas.ts";

const APP = ".next/server/app";
const BASE = "scripts/tamanos-base.json";
const KIB = 1024;
const TOPE = {
  portada: { gzip: 40 * KIB, brotli: 22 * KIB },
  // La portada lleva además los estilos del índice (src/app/[lang]/indice.css), unos 4 KB.
  css: 44_000,
  ficha: 35 * KIB,
  crecimiento: 0.5 * KIB,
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
for (const idioma of IDIOMAS) {
  const portada = join(APP, `${idioma}.html`);
  if (!existsSync(portada)) continue;
  const html = readFileSync(portada);
  paginas[`/${idioma}`] = pesar(html);
  css = Math.max(css, cssEnLinea(html.toString("utf8")));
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
  if (p.gzip > TOPE.portada.gzip || p.brotli > TOPE.portada.brotli) avisos.push(`la portada /${idioma} pasa del tope de ${kib(TOPE.portada.gzip)} / ${kib(TOPE.portada.brotli)}`);
}

console.log(`CSS en línea: ${css} B${base.css ? ` (antes ${base.css} B)` : ""}`);
if (css > TOPE.css) errores.push(`el CSS en línea pasa de ${TOPE.css} B`);

const fichas = Object.entries(paginas).filter(([p]) => p.includes("/videos/"));
if (fichas.length) {
  const gz = fichas.map(([, p]) => p.gzip).sort((a, b) => a - b);
  const delta = fichas.map(([p, { gzip }]) => (base.paginas?.[p] ? gzip - base.paginas[p].gzip : 0));
  const media = delta.reduce((a, b) => a + b, 0) / delta.length;
  console.log(`Fichas: ${fichas.length}, mediana ${kib(gz[Math.floor(gz.length / 2)])}, máxima ${kib(gz.at(-1) ?? 0)} gzip${base.paginas ? `; cambio medio ${(media / KIB).toFixed(2)} KiB` : ""}`);
  for (const [p, { gzip }] of fichas) {
    const antes = base.paginas?.[p]?.gzip;
    if (antes !== undefined && gzip - antes > TOPE.crecimiento) avisos.push(`${p} crece ${kib(gzip - antes)} (${kib(antes)} → ${kib(gzip)})`);
    else if (gzip > TOPE.ficha && (antes === undefined || gzip > antes)) avisos.push(`${p} pesa ${kib(gzip)}, más de ${kib(TOPE.ficha)}`);
  }
}

for (const a of avisos) console.log(`  Aviso: ${a}`);
if (errores.length) {
  for (const e of errores) console.error(`ERROR: ${e}`);
  process.exit(1);
}
