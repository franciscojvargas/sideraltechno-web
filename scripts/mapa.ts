// Genera el mapa base de /mapa (public/mapas/ruta-1.json): la costa, la Albufera, las carreteras y las poblaciones de la
// provincia de Valencia y su entorno, con datos de OpenStreetMap (© colaboradores de OpenStreetMap, ODbL).
// Y, con los mismos datos, el minimapa de la portada (public/mapas/ruta-mini-1.svg): solo el dibujo, sin puntos.
//
//   npm run mapa              usa lo ya descargado en .cache/mapa/ (no se sube) y solo pide lo que falte
//   npm run mapa -- --bajar   vuelve a pedirlo todo a Overpass
//
// No hace falta lanzarlo con cada vídeo: las marcas salen de las fichas. Solo si el encuadre se queda corto
// (`npm run validar` avisa) o para refrescar las carreteras. El resultado se sube al repositorio.
import fs from "node:fs";
import path from "node:path";
import {
  type Caja,
  type LugarBase,
  type MapaBase,
  type Punto,
  CAJA_BASE,
  CAJA_MINIMAPA,
  CLASES_VIA,
  ENCUADRE,
  PASO,
  URL_MAPA_BASE,
  URL_MINIMAPA,
  codificar,
  dentro,
  proyectar,
} from "../src/lib/mapa.ts";

const RAIZ = path.join(import.meta.dirname, "..");
const CACHE = path.join(RAIZ, ".cache", "mapa");
const SALIDA = path.join(RAIZ, "public", URL_MAPA_BASE);
const BAJAR = process.argv.includes("--bajar");

const SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://lz4.overpass-api.de/api/interpreter"];

// La consulta sale un poco más allá del encuadre: la costa tiene que cruzarlo de lado a lado para poder cerrar el mar.
const AIRE = 0.06;
const TODO = `${ENCUADRE.sur - AIRE},${ENCUADRE.oeste - AIRE},${ENCUADRE.norte + AIRE},${ENCUADRE.este + AIRE}`;
// El corazón de la Ruta (de Sagunt a Gandia y hasta Buñol): aquí el mapa lleva también las carreteras locales y las pedanías.
const NUCLEO = "38.95,-0.85,39.72,-0.1";

const CONSULTAS: Record<string, string> = {
  costa: `way["natural"="coastline"](${TODO});out geom;`,
  albufera: `relation(2786392);out geom;`,
  autovias: `way["highway"~"^(motorway|trunk)$"](${TODO});out geom;`,
  principales: `way["highway"="primary"](${TODO});out geom;`,
  secundarias: `way["highway"="secondary"](${TODO});out geom;`,
  locales: `way["highway"="tertiary"](${NUCLEO});out geom;`,
  saler: `way["highway"]["ref"~"(^|;) ?CV-500( ?;|$)"](39.15,-0.45,39.5,-0.2);out geom;`,
  ciudades: `node["place"~"^(city|town)$"]["name"](${TODO});out;`,
  pueblos: `node["place"~"^(village|hamlet|suburb)$"]["name"](${NUCLEO});out;`,
};

type Nodo = { lat: number; lon: number };
type Elemento = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  geometry?: (Nodo | null)[];
  members?: { type: string; role: string; geometry?: (Nodo | null)[] }[];
};

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function pedir(nombre: string): Promise<Elemento[]> {
  const fichero = path.join(CACHE, `${nombre}.json`);
  if (!BAJAR && fs.existsSync(fichero)) return JSON.parse(fs.readFileSync(fichero, "utf8")).elements;
  const consulta = `[out:json][timeout:180];${CONSULTAS[nombre]}`;
  for (let intento = 0; intento < 9; intento++) {
    const servidor = SERVIDORES[intento % SERVIDORES.length];
    try {
      const r = await fetch(servidor, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "mapa-base/1.0" },
        body: new URLSearchParams({ data: consulta }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const datos = (await r.json()) as { elements?: Elemento[]; remark?: string };
      if (!Array.isArray(datos.elements) || datos.remark) throw new Error(datos.remark ?? "respuesta sin elementos");
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(fichero, JSON.stringify(datos));
      console.log(`  ${nombre}: ${datos.elements.length} elementos (${new URL(servidor).host})`);
      return datos.elements;
    } catch (e) {
      console.log(`  ${nombre}: intento ${intento + 1} fallido en ${new URL(servidor).host} (${e instanceof Error ? e.message : e})`);
      await espera(5000 * (intento + 1));
    }
  }
  throw new Error(`no se pudo descargar «${nombre}»`);
}

// ── Geometría ─────────────────────────────────────────────────────────────────────────────────────────────────────────

type Linea = Punto[];
const clave = (n: Nodo) => `${n.lat.toFixed(7)},${n.lon.toFixed(7)}`;
const limpia = (g: (Nodo | null)[] | undefined): Nodo[] => (g ?? []).filter((n): n is Nodo => n !== null);

/** Une los tramos que comparten extremo en cadenas largas. `sentido`: solo cabeza con cola (la costa tiene dirección). */
function cadenas(tramos: Nodo[][], sentido = false): Nodo[][] {
  const libres = new Set(tramos.filter((t) => t.length > 1));
  const porInicio = new Map<string, Nodo[][]>();
  const porFin = new Map<string, Nodo[][]>();
  const apunta = (m: Map<string, Nodo[][]>, k: string, t: Nodo[]) => m.set(k, [...(m.get(k) ?? []), t]);
  for (const t of libres) {
    apunta(porInicio, clave(t[0]), t);
    apunta(porFin, clave(t.at(-1)!), t);
  }
  const toma = (m: Map<string, Nodo[][]>, k: string) => m.get(k)?.find((t) => libres.has(t));
  const salida: Nodo[][] = [];
  for (const semilla of tramos) {
    if (!libres.delete(semilla)) continue;
    let c = semilla.slice();
    for (;;) {
      const fin = clave(c.at(-1)!);
      const ini = clave(c[0]);
      if (fin === ini && c.length > 2) break;
      let t = toma(porInicio, fin);
      if (t) {
        libres.delete(t);
        c = c.concat(t.slice(1));
        continue;
      }
      t = toma(porFin, ini);
      if (t) {
        libres.delete(t);
        c = t.concat(c.slice(1));
        continue;
      }
      if (!sentido) {
        t = toma(porFin, fin);
        if (t) {
          libres.delete(t);
          c = c.concat(t.slice(0, -1).reverse());
          continue;
        }
        t = toma(porInicio, ini);
        if (t) {
          libres.delete(t);
          c = t.slice(1).reverse().concat(c);
          continue;
        }
      }
      break;
    }
    salida.push(c);
  }
  return salida;
}

/** Douglas–Peucker sin recursión (hay cadenas de decenas de miles de puntos). Tolerancia en km. */
function simplificar(pts: Linea, tolerancia: number): Linea {
  if (pts.length < 3) return pts;
  const queda = new Uint8Array(pts.length);
  queda[0] = queda[pts.length - 1] = 1;
  const pila: [number, number][] = [[0, pts.length - 1]];
  while (pila.length) {
    const [a, b] = pila.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const largo = Math.hypot(bx - ax, by - ay);
    let max = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = largo < 1e-9 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / largo;
      if (d > max) {
        max = d;
        idx = i;
      }
    }
    if (max > tolerancia && idx > 0) {
      queda[idx] = 1;
      pila.push([a, idx], [idx, b]);
    }
  }
  return pts.filter((_, i) => queda[i]);
}

const P = (n: Nodo): Punto => proyectar(n.lat, n.lon);
const longitud = (l: Linea) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
const cajaDe = (l: Linea) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))];
/** Con algún punto dentro del encuadre (con 2 km de aire). */
const AIRE_KM = 2;
const visible = (l: Linea) => {
  const c = cajaDe(l);
  return c[2] >= CAJA_BASE[0] - AIRE_KM && c[0] <= CAJA_BASE[2] + AIRE_KM && c[3] >= CAJA_BASE[1] - AIRE_KM && c[1] <= CAJA_BASE[3] + AIRE_KM;
};

/** Recorta una línea a la caja ampliada: lo que queda fuera no se guarda. Devuelve los trozos de dentro. */
function recortar(l: Linea, aire = AIRE_KM, base: Caja = CAJA_BASE): Linea[] {
  const caja: Caja = [base[0] - aire, base[1] - aire, base[2] + aire, base[3] + aire];
  const trozos: Linea[] = [];
  let actual: Linea = [];
  for (let i = 0; i < l.length; i++) {
    const d = dentro(caja, l[i]);
    // Se conserva un punto de más a cada lado, para que la línea llegue hasta el borde.
    const vecino = (i > 0 && dentro(caja, l[i - 1])) || (i + 1 < l.length && dentro(caja, l[i + 1]));
    if (d || vecino) actual.push(l[i]);
    else if (actual.length) {
      trozos.push(actual);
      actual = [];
    }
  }
  if (actual.length) trozos.push(actual);
  return trozos.filter((t) => t.length > 1);
}

function vias(elementos: Elemento[], tolerancia: number, minimo: number, excepto = new Set<number>()): Linea[] {
  const tramos = elementos.filter((e) => e.type === "way" && !excepto.has(e.id)).map((e) => limpia(e.geometry));
  return cadenas(tramos)
    .map((c) => c.map(P))
    .filter(visible)
    .flatMap((l) => recortar(l))
    .map((l) => simplificar(l, tolerancia))
    .filter((l) => longitud(l) >= minimo);
}

// ── El mapa ───────────────────────────────────────────────────────────────────────────────────────────────────────────

console.log(BAJAR ? "Descargando de Overpass…" : "Leyendo .cache/mapa (lo que falte se descarga)…");
const datos: Record<string, Elemento[]> = {};
for (const nombre of Object.keys(CONSULTAS)) datos[nombre] = await pedir(nombre);

// La costa. En OpenStreetMap la tierra queda a la izquierda del sentido de la línea: aquí, de sur a norte.
const costas = cadenas(datos.costa.map((e) => limpia(e.geometry)), true);
const cerrada = (c: Nodo[]) => c.length > 3 && clave(c[0]) === clave(c.at(-1)!);
const abiertas = costas.filter((c) => !cerrada(c)).sort((a, b) => b.length - a.length);
const [peninsula, ...sueltas] = abiertas;
if (!peninsula) throw new Error("no hay línea de costa");
if (peninsula[0].lat > ENCUADRE.sur || peninsula.at(-1)!.lat < ENCUADRE.norte) {
  throw new Error(`la costa no cruza el encuadre de sur a norte (va de ${peninsula[0].lat} a ${peninsula.at(-1)!.lat}): revisa ENCUADRE y AIRE`);
}
const sobrantes = sueltas.filter((c) => visible(c.map(P)));
if (sobrantes.length) throw new Error(`hay ${sobrantes.length} trozos de costa sueltos dentro del encuadre: el mar no se puede cerrar`);

const TOL_COSTA = 0.006;
const TOL_VIA = 0.008;
const lineaCosta = simplificar(peninsula.map(P), TOL_COSTA);
const islas = costas
  .filter(cerrada)
  .map((c) => simplificar(c.map(P), TOL_COSTA))
  .filter((l) => visible(l) && l.length > 3);
// El mar: la costa y, de vuelta, una vertical bien al este del encuadre.
const ESTE = CAJA_BASE[2] + 40;
const mar: Linea[] = [[...lineaCosta, [ESTE, lineaCosta.at(-1)![1]], [ESTE, lineaCosta[0][1]]], ...islas];
// La línea de costa que se dibuja: recortada al encuadre.
const costa = [...recortar(lineaCosta), ...islas];

// La Albufera: anillos exteriores e interiores (las «mates», sus islas), que la regla par-impar vacía al rellenar.
const albufera = datos.albufera.find((e) => e.type === "relation");
if (!albufera?.members) throw new Error("no llegó la relación de la Albufera");
const anillos = (rol: string) =>
  cadenas(albufera.members!.filter((m) => m.type === "way" && m.role === rol).map((m) => limpia(m.geometry)))
    .filter(cerrada)
    .map((c) => simplificar(c.map(P), TOL_COSTA))
    .filter((l) => l.length > 3);
const orilla = anillos("outer");
const agua = [...orilla, ...anillos("inner").filter((l) => longitud(l) > 0.25)];
if (!orilla.length) throw new Error("la Albufera no cierra ningún anillo");

// La carretera de El Saler (CV-500) va aparte, resaltada, y se quita de su clase para no dibujarla dos veces.
const idsSaler = new Set(datos.saler.filter((e) => e.type === "way" && !/_link$/.test(e.tags?.highway ?? "")).map((e) => e.id));
const saler = vias(datos.saler.filter((e) => idsSaler.has(e.id)), TOL_VIA, 0);
if (!saler.length) throw new Error("no llegó la CV-500");

// Cuanto menos importante la vía, menos detalle: a la escala en que aparece, 12 m son menos de 3 px.
const clases = [
  vias(datos.autovias, TOL_VIA, 0.3, idsSaler),
  vias(datos.principales, TOL_VIA * 1.25, 0.3, idsSaler),
  vias(datos.secundarias, TOL_VIA * 1.5, 0.5, idsSaler),
  vias(datos.locales, TOL_VIA * 1.5, 0.5, idsSaler),
];
if (clases.length !== CLASES_VIA) throw new Error("las clases de vía no coinciden con CLASES_VIA");

// Poblaciones: capitales de provincia, ciudades, pueblos y pedanías. Dentro de cada rango, primero las más pobladas.
const RANGO: Record<string, number> = { city: 0, town: 1, village: 2, hamlet: 3, suburb: 3 };
const habitantes = (e: Elemento) => Number((e.tags?.population ?? "").replace(/\D/g, "")) || 0;
const vistos = new Set<string>();
const lugares: LugarBase[] = [...datos.ciudades, ...datos.pueblos]
  .filter((e) => e.type === "node" && e.lat !== undefined && e.lon !== undefined && e.tags?.name && e.tags.place in RANGO)
  .map((e) => ({ e, p: proyectar(e.lat!, e.lon!), rango: RANGO[e.tags!.place] }))
  .filter(({ p }) => dentro(CAJA_BASE, p))
  // Entre las pedanías y los barrios hay muchas casas sueltas: solo los que declaran al menos cien habitantes.
  .filter(({ e, rango }) => rango < 3 || habitantes(e) >= 100)
  .sort((a, b) => a.rango - b.rango || habitantes(b.e) - habitantes(a.e) || a.e.tags!.name.localeCompare(b.e.tags!.name, "es"))
  // De un nombre en dos lenguas («Castelló de la Plana / Castellón de la Plana») se rotula la primera, como «València».
  .map((l) => ({ ...l, nombre: l.e.tags!.name.split(" / ")[0].trim().normalize("NFC") }))
  .filter(({ e, nombre }) => {
    // Un mismo nombre puede venir en las dos consultas.
    const k = `${nombre}|${e.lat!.toFixed(3)}|${e.lon!.toFixed(3)}`;
    return nombre.length > 0 && nombre.length <= 28 && !vistos.has(k) && vistos.add(k);
  })
  .map(({ p, rango, nombre }) => [Math.round(p[0] / PASO), Math.round(p[1] / PASO), nombre, rango]);

const lineas = (ls: Linea[]) => ls.map(codificar).filter((l) => l.length >= 4);
const base: MapaBase = {
  v: 1,
  atribucion: "© colaboradores de OpenStreetMap. Base de datos derivada, con la misma licencia: ODbL 1.0 (https://www.openstreetmap.org/copyright).",
  mar: lineas(mar),
  agua: lineas(agua),
  costa: lineas(costa),
  orilla: lineas(orilla),
  vias: clases.map(lineas),
  saler: lineas(saler),
  lugares,
};

fs.mkdirSync(path.dirname(SALIDA), { recursive: true });
fs.writeFileSync(SALIDA, JSON.stringify(base));

// ── El minimapa de la portada ─────────────────────────────────────────────────────────────────────────────────────────
// Un SVG estático con el mismo dibujo, visto de lejos: el mar, la Albufera, las carreteras grandes, la costa y la CV-500.
// La portada le pone encima los puntos de los clubes (que salen de las fichas): no hay que regenerarlo con cada vídeo.
const ANCHO_MINI = 800;
const K_MINI = ANCHO_MINI / (CAJA_MINIMAPA[2] - CAJA_MINIMAPA[0]);
const ALTO_MINI = Math.round((CAJA_MINIMAPA[3] - CAJA_MINIMAPA[1]) * K_MINI);
const TOL_MINI = 0.06;
const enMini = (l: Linea) => recortar(l, 1.5, CAJA_MINIMAPA).map((t) => simplificar(t, TOL_MINI));
const d = (ls: Linea[], cerrar = false) =>
  ls
    .filter((l) => l.length > 1)
    .map((l) => l.map(([x, y], i) => `${i ? "L" : "M"}${((x - CAJA_MINIMAPA[0]) * K_MINI).toFixed(1)} ${((y - CAJA_MINIMAPA[1]) * K_MINI).toFixed(1)}`).join("") + (cerrar ? "Z" : ""))
    .join("");
const costaMini = enMini(lineaCosta).sort((a, b) => b.length - a.length)[0];
if (!costaMini) throw new Error("la costa no pasa por el encuadre del minimapa");
// De sur a norte, como la costa entera; el mar se cierra por el este, fuera del dibujo.
const fuera = CAJA_MINIMAPA[2] + 5;
const marMini: Linea[] = [[...costaMini, [fuera, costaMini.at(-1)![1]], [fuera, costaMini[0][1]]], ...islas.filter((l) => l.some((p) => dentro(CAJA_MINIMAPA, p))).map((l) => simplificar(l, TOL_MINI))];
const trazo = (ls: Linea[], opacidad: number, ancho: number, color = "#f2f2ec") =>
  `<path d="${d(ls)}" stroke="${color}"${opacidad < 1 ? ` stroke-opacity="${opacidad}"` : ""} stroke-width="${ancho}" vector-effect="non-scaling-stroke"/>`;
const salerMini = saler.flatMap(enMini);
const svg = [
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ANCHO_MINI} ${ALTO_MINI}" fill="none" stroke-linecap="round" stroke-linejoin="round">`,
  `<!-- ${base.atribucion} -->`,
  `<path d="${d(marMini, true)}" fill="#f2f2ec" fill-opacity=".035" fill-rule="evenodd"/>`,
  `<path d="${d(agua.map((l) => simplificar(l, TOL_MINI)), true)}" fill="#f2f2ec" fill-opacity=".05" fill-rule="evenodd"/>`,
  trazo([...clases[0], ...clases[1]].flatMap(enMini).filter((l) => longitud(l) > 0.8), 0.26, 1),
  trazo(orilla.map((l) => simplificar(l, TOL_MINI)), 0.4, 1),
  trazo([costaMini], 0.78, 1.5),
  trazo(salerMini, 0.9, 5, "#0b0c0c"),
  trazo(salerMini, 0.96, 2.25),
  `</svg>`,
].join("");
const SALIDA_MINI = path.join(RAIZ, "public", URL_MINIMAPA);
fs.writeFileSync(SALIDA_MINI, svg);

const puntos = (ls: number[][]) => ls.reduce((n, l) => n + l.length / 2, 0);
const { brotliCompressSync, gzipSync } = await import("node:zlib");
const bruto = fs.readFileSync(SALIDA);
console.log(`Mapa base en ${path.relative(RAIZ, SALIDA)}: ${(bruto.length / 1024).toFixed(0)} KiB (${(gzipSync(bruto).length / 1024).toFixed(0)} gzip, ${(brotliCompressSync(bruto).length / 1024).toFixed(0)} brotli)`);
console.log(`  mar ${puntos(base.mar)} puntos (${islas.length} islas) · Albufera ${puntos(base.agua)} · costa ${puntos(base.costa)}`);
console.log(`  vías: ${base.vias.map((v, i) => `clase ${i}: ${v.length} líneas, ${puntos(v)} puntos`).join(" · ")}`);
console.log(`  CV-500: ${base.saler.length} líneas, ${puntos(base.saler)} puntos, ${saler.reduce((s, l) => s + longitud(l), 0).toFixed(1)} km sumando calzadas`);
console.log(`  poblaciones: ${[0, 1, 2, 3].map((r) => lugares.filter((l) => l[3] === r).length).join(" / ")} (capitales / ciudades / pueblos / pedanías)`);
const brutoMini = fs.readFileSync(SALIDA_MINI);
console.log(`Minimapa en ${path.relative(RAIZ, SALIDA_MINI)}: ${ANCHO_MINI}×${ALTO_MINI}, ${(brutoMini.length / 1024).toFixed(1)} KiB (${(gzipSync(brutoMini).length / 1024).toFixed(1)} gzip, ${(brotliCompressSync(brutoMini).length / 1024).toFixed(1)} brotli)`);
