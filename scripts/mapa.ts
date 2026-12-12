// Genera los ficheros del mapa (public/mapas/), por hojas de menos a más detalle:
//
//   mundo-1.json       el atlas: el mundo y las regiones donde hay vídeos (Natural Earth, dominio público), con las ciudades,
//                      y el índice de las hojas de detalle
//   ruta-2.json        la hoja de la Ruta: Valencia y su entorno con todo el detalle (OpenStreetMap)
//   hoja-<id>-1.json   una hoja de detalle alrededor de cada lugar con vídeo que no cae en la de la Ruta (OpenStreetMap)
//   ruta-mini-2.svg    el minimapa de la portada y de las fichas: solo el dibujo, sin puntos
//
// Datos: © colaboradores de OpenStreetMap (ODbL) y Natural Earth (dominio público).
//
//   npm run mapa              usa lo ya descargado en .cache/mapa/ (no se sube) y solo pide lo que falte
//   npm run mapa -- --bajar   vuelve a pedirlo todo
//
// Las marcas salen de las fichas y no hace falta lanzarlo con cada vídeo. Sí cuando un vídeo nuevo cae lejos de todas
// las hojas de detalle (`npm run validar` avisa): entonces este script le hace la suya. Lo que genera se sube al repositorio.
import fs from "node:fs";
import path from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { videosPublicados } from "../src/lib/content.ts";
import {
  type Atlas,
  type Caja,
  type Hoja,
  type LugarBase,
  type Punto,
  CAJA_BASE,
  CAJA_MINIMAPA,
  CAJA_RUTA,
  CLASES_VIA,
  ENCUADRE,
  ENCUADRE_RUTA,
  PASO,
  URL_ATLAS,
  URL_HOJA_RUTA,
  URL_MINIMAPA,
  ZONAS,
  cajaDeZona,
  codificar,
  dentro,
  geografico,
  proyectar,
  seCruzan,
} from "../src/lib/mapa.ts";

const RAIZ = path.join(import.meta.dirname, "..");
const CACHE = path.join(RAIZ, ".cache", "mapa");
const PUBLICO = path.join(RAIZ, "public");
const BAJAR = process.argv.includes("--bajar");
const ATRIBUCION = "© colaboradores de OpenStreetMap (base de datos derivada, con la misma licencia: ODbL 1.0, https://www.openstreetmap.org/copyright) y Natural Earth (dominio público).";

// ── Descargas ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const SERVIDORES = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://lz4.overpass-api.de/api/interpreter"];
const NATURAL_EARTH = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson";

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
type GeoJSON = { features: { properties: Record<string, unknown>; geometry: { type: string; coordinates: unknown } }[] };

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Una consulta a Overpass, guardada con ese nombre en la caché. La caché recuerda la consulta: si cambia (un vídeo nuevo
 * que agranda una hoja, por ejemplo), lo guardado ya no vale y se vuelve a pedir.
 */
async function overpass(nombre: string, consulta: string): Promise<Elemento[]> {
  const fichero = path.join(CACHE, `${nombre}.json`);
  if (!BAJAR && fs.existsSync(fichero)) {
    const guardado = JSON.parse(fs.readFileSync(fichero, "utf8")) as { consulta?: string; elements: Elemento[] };
    if (guardado.consulta === consulta) return guardado.elements;
  }
  for (let intento = 0; intento < 9; intento++) {
    const servidor = SERVIDORES[intento % SERVIDORES.length];
    try {
      const r = await fetch(servidor, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "mapa-base/1.0" },
        body: new URLSearchParams({ data: `[out:json][timeout:180];${consulta}` }),
        signal: AbortSignal.timeout(240_000),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const datos = (await r.json()) as { elements?: Elemento[]; remark?: string };
      if (!Array.isArray(datos.elements) || datos.remark) throw new Error(datos.remark ?? "respuesta sin elementos");
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(fichero, JSON.stringify({ consulta, elements: datos.elements }));
      console.log(`  ${nombre}: ${datos.elements.length} elementos (${new URL(servidor).host})`);
      return datos.elements;
    } catch (e) {
      console.log(`  ${nombre}: intento ${intento + 1} fallido en ${new URL(servidor).host} (${e instanceof Error ? e.message : e})`);
      await espera(5000 * (intento + 1));
    }
  }
  throw new Error(`no se pudo descargar «${nombre}»`);
}

/** Una capa de Natural Earth en GeoJSON. */
async function naturalEarth(nombre: string): Promise<GeoJSON> {
  const fichero = path.join(CACHE, "ne", `${nombre}.geojson`);
  if (BAJAR || !fs.existsSync(fichero)) {
    const r = await fetch(`${NATURAL_EARTH}/${nombre}.geojson`, { headers: { "user-agent": "mapa-base/1.0" }, signal: AbortSignal.timeout(240_000) });
    if (!r.ok) throw new Error(`Natural Earth ${nombre}: HTTP ${r.status}`);
    fs.mkdirSync(path.dirname(fichero), { recursive: true });
    fs.writeFileSync(fichero, Buffer.from(await r.arrayBuffer()));
    console.log(`  ${nombre} (Natural Earth)`);
  }
  return JSON.parse(fs.readFileSync(fichero, "utf8"));
}

// ── Geometría ─────────────────────────────────────────────────────────────────────────────────────────────────────────

type Linea = Punto[];
const clave = (n: Nodo) => `${n.lat.toFixed(7)},${n.lon.toFixed(7)}`;
const limpia = (g: (Nodo | null)[] | undefined): Nodo[] => (g ?? []).filter((n): n is Nodo => n !== null);
const P = (n: Nodo): Punto => proyectar(n.lat, n.lon);
const longitud = (l: Linea) => l.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - l[i - 1][0], p[1] - l[i - 1][1]) : 0), 0);
const cajaDe = (l: Linea): Caja => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))];
const ampliar = (c: Caja, aire: number): Caja => [c[0] - aire, c[1] - aire, c[2] + aire, c[3] + aire];
const cerrada = (c: Nodo[]) => c.length > 3 && clave(c[0]) === clave(c.at(-1)!);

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

/** Una caja o varias: lo que se recorta alrededor de varios lugares es la unión de sus cajas. */
type Cajas = Caja | Caja[];
const varias = (c: Cajas): Caja[] => (typeof c[0] === "number" ? [c as Caja] : (c as Caja[]));

/** Si la línea toca la caja (o alguna de ellas). */
const toca = (l: Linea, cajas: Cajas) => l.length > 0 && varias(cajas).some((c) => seCruzan(cajaDe(l), c));

/** Los trozos de una línea que caen dentro de la caja (o de alguna), con un punto de más a cada lado para que lleguen hasta el borde. */
function recortar(l: Linea, cajas: Cajas): Linea[] {
  const lista = varias(cajas);
  const en = l.map((p) => lista.some((c) => dentro(c, p)));
  const trozos: Linea[] = [];
  let actual: Linea = [];
  for (let i = 0; i < l.length; i++) {
    const vecino = (i > 0 && en[i - 1]) || (i + 1 < l.length && en[i + 1]);
    if (en[i] || vecino) actual.push(l[i]);
    else if (actual.length) {
      trozos.push(actual);
      actual = [];
    }
  }
  if (actual.length) trozos.push(actual);
  return trozos.filter((t) => t.length > 1);
}

/** Recorta un anillo a un rectángulo (Sutherland–Hodgman). Devuelve el anillo recortado, o vacío si queda fuera. */
function recortarAnillo(anillo: Linea, [x0, y0, x1, y1]: Caja): Linea {
  type Lado = { dentro: (p: Punto) => boolean; corte: (a: Punto, b: Punto) => Punto };
  const enX = (x: number) => (a: Punto, b: Punto): Punto => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const enY = (y: number) => (a: Punto, b: Punto): Punto => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  const lados: Lado[] = [
    { dentro: (p) => p[0] >= x0, corte: enX(x0) },
    { dentro: (p) => p[0] <= x1, corte: enX(x1) },
    { dentro: (p) => p[1] >= y0, corte: enY(y0) },
    { dentro: (p) => p[1] <= y1, corte: enY(y1) },
  ];
  let salida = anillo;
  for (const lado of lados) {
    const entrada = salida;
    salida = [];
    for (let i = 0; i < entrada.length; i++) {
      const a = entrada[(i + entrada.length - 1) % entrada.length];
      const b = entrada[i];
      if (lado.dentro(b)) {
        if (!lado.dentro(a)) salida.push(lado.corte(a, b));
        salida.push(b);
      } else if (lado.dentro(a)) salida.push(lado.corte(a, b));
    }
    if (salida.length < 3) return [];
  }
  return salida;
}

/**
 * El mar dentro de una caja, a partir de la línea de costa de OpenStreetMap, que tiene sentido: la tierra queda a su
 * izquierda y el agua a su derecha. Cada trozo de costa cruza la caja de borde a borde; el mar se cierra siguiendo el
 * borde, en el sentido de las agujas del reloj, hasta donde empieza el siguiente trozo. Las islas enteras quedan como
 * huecos (la regla par-impar las vacía al rellenar). Sin costa no hay mar: es tierra adentro.
 * Trabaja con el norte arriba (y creciente hacia el norte), que es como está definido el sentido de la costa.
 */
function mares(costas: Linea[], caja: Caja): Linea[] {
  const [x0, yS, x1, yN] = [caja[0], -caja[3], caja[2], -caja[1]];
  const arriba = (l: Linea): Linea => l.map(([x, y]) => [x, -y]);
  const en = ([x, y]: Punto) => x >= x0 && x <= x1 && y >= yS && y <= yN;
  /** Dónde corta el borde el segmento que va de `a` (dentro) a `b` (fuera). */
  const corte = (a: Punto, b: Punto): Punto => {
    let t = 1;
    const prueba = (num: number, den: number) => {
      if (den === 0) return;
      const s = num / den;
      if (s >= 0 && s < t) t = s;
    };
    prueba(x0 - a[0], b[0] - a[0]);
    prueba(x1 - a[0], b[0] - a[0]);
    prueba(yS - a[1], b[1] - a[1]);
    prueba(yN - a[1], b[1] - a[1]);
    return [Math.min(x1, Math.max(x0, a[0] + (b[0] - a[0]) * t)), Math.min(yN, Math.max(yS, a[1] + (b[1] - a[1]) * t))];
  };
  // El borde, recorrido en el sentido de las agujas del reloj desde la esquina de arriba a la izquierda.
  const ancho = x1 - x0;
  const alto = yN - yS;
  const perimetro = 2 * (ancho + alto);
  const posicion = ([x, y]: Punto) => {
    const e = 1e-6;
    if (Math.abs(y - yN) < e) return x - x0;
    if (Math.abs(x - x1) < e) return ancho + (yN - y);
    if (Math.abs(y - yS) < e) return ancho + alto + (x1 - x);
    return 2 * ancho + alto + (y - yS);
  };
  const esquinas: [number, Punto][] = [
    [ancho, [x1, yN]],
    [ancho + alto, [x1, yS]],
    [2 * ancho + alto, [x0, yS]],
    [perimetro, [x0, yN]],
  ];

  const trozos: Linea[] = [];
  const islas: Linea[] = [];
  for (const costa of costas.map(arriba)) {
    let l = costa;
    const anillo = l.length > 3 && l[0][0] === l.at(-1)![0] && l[0][1] === l.at(-1)![1];
    if (anillo) {
      if (l.every(en)) {
        islas.push(l);
        continue;
      }
      // Un anillo que se sale: se empieza a recorrer por un punto de fuera, para no partir un trozo en dos.
      const primeroFuera = l.findIndex((p) => !en(p));
      l = [...l.slice(primeroFuera, -1), ...l.slice(0, primeroFuera + 1)];
    }
    // Un trozo solo vale si entra en la caja desde fuera y vuelve a salir: una cadena que empieza o acaba dentro no cierra nada.
    let actual: Linea | null = null;
    let estaba = en(l[0]);
    for (let i = 1; i < l.length; i++) {
      const a = l[i - 1];
      const b = l[i];
      const esta = en(b);
      if (!estaba && esta) actual = [corte(b, a), b];
      else if (estaba && esta) actual?.push(b);
      else if (estaba && !esta) {
        if (actual) trozos.push([...actual, corte(a, b)]);
        actual = null;
      }
      estaba = esta;
    }
  }

  const anillos: Linea[] = [];
  const libres = new Set(trozos);
  while (libres.size) {
    const primero = libres.values().next().value as Linea;
    libres.delete(primero);
    const anillo: Linea = [...primero];
    let aqui = posicion(primero.at(-1)!);
    for (let vueltas = 0; vueltas <= trozos.length; vueltas++) {
      // El siguiente trozo que empieza, siguiendo el borde en el sentido de las agujas del reloj (puede ser el primero).
      let mejor: Linea = primero;
      let distancia = Infinity;
      for (const t of [primero, ...libres]) {
        const dist = (posicion(t[0]) - aqui + perimetro) % perimetro;
        if (dist < distancia) {
          distancia = dist;
          mejor = t;
        }
      }
      const hasta = aqui + distancia;
      for (const [donde, esquina] of [...esquinas, ...esquinas.map(([dd, e]): [number, Punto] => [dd + perimetro, e])]) if (donde > aqui && donde < hasta) anillo.push(esquina);
      if (mejor === primero) break;
      libres.delete(mejor);
      anillo.push(...mejor);
      aqui = posicion(mejor.at(-1)!);
    }
    anillos.push(anillo);
  }
  // Solo islas: la caja entera es mar, menos ellas.
  if (!anillos.length && islas.length) anillos.push([[x0, yN], [x1, yN], [x1, yS], [x0, yS]]);
  // Una costa que empieza o acaba dentro de la caja no cierra nada: la hoja saldría con el mar a medias, o sin él.
  const sueltas = costas.map(arriba).filter((l) => !(l.length > 3 && l[0][0] === l.at(-1)![0] && l[0][1] === l.at(-1)![1]) && (en(l[0]) || en(l.at(-1)!))).length;
  if (sueltas) console.warn(`  AVISO: ${sueltas} tramo(s) de costa acaban dentro de la hoja; el mar puede quedar sin cerrar. Mira la hoja antes de subirla.`);
  if (!anillos.length && costas.some((l) => l.some((p) => dentro(caja, p)))) console.warn("  AVISO: hay costa dentro de la hoja y no se ha podido cerrar el mar.");
  return [...anillos, ...islas].map(arriba);
}

const lineas = (ls: Linea[], paso = PASO) => ls.map((l) => codificar(l, paso)).filter((l) => l.length >= 4);
const puntos = (ls: number[][]) => ls.reduce((n, l) => n + l.length / 2, 0);

/** Las vías de una respuesta de Overpass que caen en la caja: unidas, recortadas y simplificadas. */
function vias(elementos: Elemento[], caja: Cajas, tolerancia: number, minimo: number, excepto = new Set<number>()): Linea[] {
  const tramos = elementos.filter((e) => e.type === "way" && !excepto.has(e.id)).map((e) => limpia(e.geometry));
  return cadenas(tramos)
    .map((c) => c.map(P))
    .filter((l) => toca(l, caja))
    .flatMap((l) => recortar(l, caja))
    .map((l) => simplificar(l, tolerancia))
    .filter((l) => longitud(l) >= minimo);
}

// Poblaciones de OpenStreetMap: capitales, ciudades, pueblos y pedanías. Dentro de cada rango, primero las más pobladas.
const RANGO: Record<string, number> = { city: 0, town: 1, village: 2, hamlet: 3, suburb: 3 };
const habitantes = (e: Elemento) => Number((e.tags?.population ?? "").replace(/\D/g, "")) || 0;
/** De un nombre en dos lenguas («Castelló de la Plana / Castellón de la Plana») se rotula la primera, como «València». */
const nombreDe = (e: Elemento) => (e.tags?.name ?? "").split(" / ")[0].trim().normalize("NFC");
/** El mapa escribe letra a letra, de izquierda a derecha: solo rotula nombres en alfabeto latino. */
const latino = (n: string | undefined): n is string => n !== undefined && /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u.test(n);
/**
 * El nombre de una población en un idioma. En España, el de allí en los dos idiomas, como en las fichas («València»).
 * Fuera, el que tiene en ese idioma («Londres», «London») y, si falta, el del otro o el internacional antes que uno en
 * otro alfabeto («Salé», no «ⵙⵍⴰ سلا»). Sin ninguno en alfabeto latino, no se rotula.
 */
function nombreEn(e: Elemento, idioma: "es" | "en", local: boolean): string | undefined {
  const t = e.tags ?? {};
  const otro = idioma === "es" ? "en" : "es";
  const candidatos = local ? [nombreDe(e)] : [t[`name:${idioma}`], nombreDe(e), t[`name:${otro}`], t.int_name];
  return candidatos.map((n) => n?.trim().normalize("NFC")).find((n) => latino(n) && n.length <= 28);
}

/**
 * `cerca`: si se da, las pedanías y los barrios solo se rotulan dentro de esas cajas (alrededor de los lugares con vídeo).
 * `local`: los nombres van como se llaman allí (España); si no, como se llaman en español y, si cambia, en inglés.
 */
function poblaciones(elementos: Elemento[], caja: Caja, cerca?: Caja[], local = true): LugarBase[] {
  const vistos = new Set<string>();
  return elementos
    .filter((e) => e.type === "node" && e.lat !== undefined && e.lon !== undefined && e.tags?.name && e.tags.place !== undefined && e.tags.place in RANGO)
    .map((e) => ({ e, p: proyectar(e.lat!, e.lon!), rango: RANGO[e.tags!.place], nombre: nombreEn(e, "es", local) ?? "", en: nombreEn(e, "en", local) }))
    .filter(({ p }) => dentro(caja, p))
    // Entre las pedanías y los barrios hay muchas casas sueltas: solo los que declaran al menos cien habitantes.
    .filter(({ e, p, rango }) => rango < 3 || (habitantes(e) >= 100 && (!cerca || cerca.some((c) => dentro(c, p)))))
    .sort((a, b) => a.rango - b.rango || habitantes(b.e) - habitantes(a.e) || a.nombre.localeCompare(b.nombre, "es"))
    .filter(({ e, nombre }) => {
      // Un mismo nombre puede venir en dos consultas.
      const k = `${nombre}|${e.lat!.toFixed(3)}|${e.lon!.toFixed(3)}`;
      return nombre.length > 0 && !vistos.has(k) && vistos.add(k);
    })
    .map(({ p, rango, nombre, en }): LugarBase =>
      en !== undefined && en !== nombre ? [Math.round(p[0] / PASO), Math.round(p[1] / PASO), nombre, rango, null, en] : [Math.round(p[0] / PASO), Math.round(p[1] / PASO), nombre, rango],
    );
}

const TOL_COSTA = 0.006;
const TOL_VIA = 0.008;
/** Los ríos van muy tenues y solo orientan: con 40 m de tolerancia pesan la cuarta parte. */
const TOL_RIO = 0.04;
/** La escala desde la que una hoja de detalle sustituye al dibujo de las regiones: a 3 px por km, Ibiza mide 120 px. */
const DESDE_DETALLE = 3;

/** La caja en grados, como la pide Overpass: sur, oeste, norte, este. */
const grados = (c: Caja) => {
  const no = geografico([c[0], c[1]]);
  const se = geografico([c[2], c[3]]);
  return `${se.lat.toFixed(4)},${no.lon.toFixed(4)},${no.lat.toFixed(4)},${se.lon.toFixed(4)}`;
};

fs.mkdirSync(path.join(PUBLICO, "mapas"), { recursive: true });
const escribir = (url: string, atlas: Atlas) => {
  const fichero = path.join(PUBLICO, url);
  fs.writeFileSync(fichero, JSON.stringify(atlas));
  const bruto = fs.readFileSync(fichero);
  const n = atlas.hojas.reduce((s, h) => s + [h.mar, h.agua, h.costa, h.orilla, h.rios, h.fronteras, h.saler, ...h.vias].reduce((a, c) => a + puntos(c), 0), 0);
  console.log(`${url}: ${(bruto.length / 1024).toFixed(0)} KiB (${(brotliCompressSync(bruto).length / 1024).toFixed(1)} brotli), ${n} puntos, ${atlas.hojas.reduce((s, h) => s + h.lugares.length, 0)} poblaciones`);
};

console.log(BAJAR ? "Descargando…" : "Leyendo .cache/mapa (lo que falte se descarga)…");

// ── 1. La hoja de la Ruta ─────────────────────────────────────────────────────────────────────────────────────────────
// Valencia y su entorno. La consulta sale un poco más allá de la hoja: la costa tiene que cruzarla de lado a lado.
const AIRE = 0.06;
const TODO = `${ENCUADRE_RUTA.sur - AIRE},${ENCUADRE_RUTA.oeste - AIRE},${ENCUADRE_RUTA.norte + AIRE},${ENCUADRE_RUTA.este + AIRE}`;
// El corazón de la Ruta (de Sagunt a Gandia y hasta Buñol): aquí la hoja lleva también las carreteras locales y las pedanías.
const NUCLEO = "38.95,-0.85,39.72,-0.1";
const CON_AIRE = ampliar(CAJA_RUTA, 2);

const datos = {
  costa: await overpass("costa", `way["natural"="coastline"](${TODO});out geom;`),
  albufera: await overpass("albufera", `relation(2786392);out geom;`),
  autovias: await overpass("autovias", `way["highway"~"^(motorway|trunk)$"](${TODO});out geom;`),
  principales: await overpass("principales", `way["highway"="primary"](${TODO});out geom;`),
  secundarias: await overpass("secundarias", `way["highway"="secondary"](${TODO});out geom;`),
  locales: await overpass("locales", `way["highway"="tertiary"](${NUCLEO});out geom;`),
  saler: await overpass("saler", `way["highway"]["ref"~"(^|;) ?CV-500( ?;|$)"](39.15,-0.45,39.5,-0.2);out geom;`),
  rios: await overpass("rios", `way["waterway"="river"]["name"](${TODO});out geom;`),
  ciudades: await overpass("ciudades", `node["place"~"^(city|town)$"]["name"](${TODO});out;`),
  pueblos: await overpass("pueblos", `node["place"~"^(village|hamlet|suburb)$"]["name"](${NUCLEO});out;`),
};

// La costa. En OpenStreetMap la tierra queda a la izquierda del sentido de la línea: aquí, de sur a norte.
const costas = cadenas(datos.costa.map((e) => limpia(e.geometry)), true);
const abiertas = costas.filter((c) => !cerrada(c)).sort((a, b) => b.length - a.length);
const [peninsula, ...sueltas] = abiertas;
if (!peninsula) throw new Error("no hay línea de costa");
if (peninsula[0].lat > ENCUADRE_RUTA.sur || peninsula.at(-1)!.lat < ENCUADRE_RUTA.norte) {
  throw new Error(`la costa no cruza la hoja de la Ruta de sur a norte (va de ${peninsula[0].lat} a ${peninsula.at(-1)!.lat}): revisa ENCUADRE_RUTA y AIRE`);
}
const sobrantes = sueltas.filter((c) => toca(c.map(P), CON_AIRE));
if (sobrantes.length) throw new Error(`hay ${sobrantes.length} trozos de costa sueltos dentro de la hoja de la Ruta: el mar no se puede cerrar`);

const lineaCosta = simplificar(peninsula.map(P), TOL_COSTA);
const islas = costas
  .filter(cerrada)
  .map((c) => simplificar(c.map(P), TOL_COSTA))
  .filter((l) => toca(l, CON_AIRE) && l.length > 3);
// El mar: la costa y, de vuelta, una vertical bien al este de la hoja.
const ESTE = CAJA_RUTA[2] + 40;
const mar: Linea[] = [[...lineaCosta, [ESTE, lineaCosta.at(-1)![1]], [ESTE, lineaCosta[0][1]]], ...islas];
const costa = [...recortar(lineaCosta, CON_AIRE), ...islas];

// La Albufera: anillos exteriores e interiores (las «mates», sus islas), que la regla par-impar vacía al rellenar.
const albufera = datos.albufera.find((e) => e.type === "relation");
if (!albufera?.members) throw new Error("no llegó la relación de la Albufera");
const anillosDe = (rol: string) =>
  cadenas(albufera.members!.filter((m) => m.type === "way" && m.role === rol).map((m) => limpia(m.geometry)))
    .filter(cerrada)
    .map((c) => simplificar(c.map(P), TOL_COSTA))
    .filter((l) => l.length > 3);
const orilla = anillosDe("outer");
const agua = [...orilla, ...anillosDe("inner").filter((l) => longitud(l) > 0.25)];
if (!orilla.length) throw new Error("la Albufera no cierra ningún anillo");

// La carretera de El Saler (CV-500) va aparte, resaltada, y se quita de su clase para no dibujarla dos veces.
const idsSaler = new Set(datos.saler.filter((e) => e.type === "way" && !/_link$/.test(e.tags?.highway ?? "")).map((e) => e.id));
const saler = vias(datos.saler.filter((e) => idsSaler.has(e.id)), CON_AIRE, TOL_VIA, 0);
if (!saler.length) throw new Error("no llegó la CV-500");

// Cuanto menos importante la vía, menos detalle: a la escala en que aparece, 12 m son menos de 3 px.
const clases = [
  vias(datos.autovias, CON_AIRE, TOL_VIA, 0.3, idsSaler),
  vias(datos.principales, CON_AIRE, TOL_VIA * 1.25, 0.3, idsSaler),
  vias(datos.secundarias, CON_AIRE, TOL_VIA * 1.5, 0.5, idsSaler),
  vias(datos.locales, CON_AIRE, TOL_VIA * 1.5, 0.5, idsSaler),
];
if (clases.length !== CLASES_VIA) throw new Error("las clases de vía no coinciden con CLASES_VIA");

const hojaRuta: Hoja = {
  caja: CAJA_RUTA,
  desde: DESDE_DETALLE,
  paso: PASO,
  mar: lineas(mar),
  agua: lineas(agua),
  costa: lineas(costa),
  orilla: lineas(orilla),
  // Los ríos con nombre y algo de recorrido: el Túria y el Xúquer orientan; las acequias, no.
  rios: lineas(vias(datos.rios, CON_AIRE, TOL_RIO, 12)),
  fronteras: [],
  vias: clases.map((c) => lineas(c)),
  saler: lineas(saler),
  lugares: poblaciones([...datos.ciudades, ...datos.pueblos], CAJA_RUTA),
};
escribir(URL_HOJA_RUTA, { v: 2, atribucion: ATRIBUCION, hojas: [hojaRuta], detalle: [] });
console.log(`  CV-500: ${saler.reduce((s, l) => s + longitud(l), 0).toFixed(1)} km sumando calzadas · ríos: ${puntos(hojaRuta.rios)} puntos · poblaciones por rango: ${[0, 1, 2, 3].map((r) => hojaRuta.lugares.filter((l) => l[3] === r).length).join(" / ")}`);

// ── 2. Las hojas de detalle ───────────────────────────────────────────────────────────────────────────────────────────
// Los lugares con vídeo que no caen en la hoja de la Ruta se juntan por cercanía, y cada grupo tiene su hoja: la costa,
// los lagos, los ríos, la frontera y las carreteras grandes en 16 km a la redonda y, a 6 km de cada lugar, también las
// pequeñas. Si el grupo cae en una de las zonas del mapa (Ibiza, Berlín), la hoja la cubre entera: la isla no se corta.
const RADIO_GRUPO_KM = 35;
const AIRE_HOJA = 16;
const AIRE_CERCA = 6;
/** Un lago o un embalse se dibuja si mide al menos 1,5 km de punta a punta y 0,3 km²; un tramo de río, si tiene 250 m de ancho. */
const AGUA_MINIMA = 1.5;
const LAGO_MINIMO = 0.3;
const RIO_ANCHO = 0.25;
const superficie = (l: Linea) => Math.abs(l.reduce((s, p, i) => s + p[0] * l[(i + 1) % l.length][1] - l[(i + 1) % l.length][0] * p[1], 0)) / 2;

// Solo los vídeos publicados: una hoja con el nombre de un borrador adelantaría el vídeo.
type Sitio = { id: string; p: Punto; espana: boolean };
const sitios: Sitio[] = videosPublicados()
  .filter((v) => v.lugar?.lat !== undefined && v.lugar.lon !== undefined)
  .map((v) => ({ id: v.id, p: proyectar(v.lugar!.lat!, v.lugar!.lon!), espana: v.lugar!.pais === undefined || v.lugar!.pais === "España" }))
  .sort((a, b) => a.id.localeCompare(b.id));
const grupos: Sitio[][] = [];
for (const s of sitios.filter((s) => !dentro(CAJA_RUTA, s.p))) {
  const cercanos = grupos.filter((g) => g.some((o) => Math.hypot(o.p[0] - s.p[0], o.p[1] - s.p[1]) < RADIO_GRUPO_KM));
  const junto = [s, ...cercanos.flat()].sort((a, b) => a.id.localeCompare(b.id));
  for (const g of cercanos) grupos.splice(grupos.indexOf(g), 1);
  grupos.push(junto);
}
grupos.sort((a, b) => a[0].id.localeCompare(b[0].id));
const zonasPequenas = ZONAS.map((z) => cajaDeZona(z.id)).filter((c) => c[2] - c[0] < 120 && c[3] - c[1] < 120);

/** Los anillos de agua de una respuesta: las vías cerradas y, de las relaciones, sus anillos exteriores e interiores. */
function aguas(elementos: Elemento[], caja: Caja): { relleno: Linea[]; orillas: Linea[] } {
  const relleno: Linea[] = [];
  const orillas: Linea[] = [];
  // Los canales no se dibujan, y de los ríos, solo los tramos anchos (el de Detroit mide un kilómetro): de los demás ya
  // va su línea, y su relleno, tan tenue, ni se vería.
  const grande = (l: Linea, rio: boolean) => {
    const c = cajaDe(l);
    if (Math.hypot(c[2] - c[0], c[3] - c[1]) < AGUA_MINIMA || !toca(l, caja)) return false;
    return rio ? superficie(l) / (longitud(l) / 2) >= RIO_ANCHO : superficie(l) >= LAGO_MINIMO;
  };
  for (const e of elementos.filter((e) => e.tags?.natural === "water" && e.tags.water !== "canal")) {
    const rio = e.tags?.water === "river";
    const anillos = (tramos: Nodo[][]) =>
      cadenas(tramos)
        .filter(cerrada)
        .map((c) => c.map(P));
    const fuera = e.type === "way" ? anillos([limpia(e.geometry)]) : anillos((e.members ?? []).filter((m) => m.type === "way" && m.role !== "inner").map((m) => limpia(m.geometry)));
    const dentroDe = e.type === "way" ? [] : anillos((e.members ?? []).filter((m) => m.type === "way" && m.role === "inner").map((m) => limpia(m.geometry)));
    const visibles = fuera.filter((l) => grande(l, rio));
    if (!visibles.length) continue;
    // Las islas de un lago son huecos (regla par-impar). El relleno se recorta a la hoja; la orilla, como línea.
    for (const a of [...visibles, ...dentroDe.filter((l) => longitud(l) > 0.4 && toca(l, caja))]) {
      const recortado = simplificar(recortarAnillo(simplificar(a, TOL_COSTA), ampliar(caja, 0.5)), TOL_COSTA);
      if (recortado.length >= 3) relleno.push(recortado);
    }
    // Un río ancho va por tramos pegados unos a otros: su orilla, dibujada, lo cruzaría de lado a lado en cada unión.
    if (!rio) for (const a of visibles) orillas.push(...recortar(a, caja).map((l) => simplificar(l, TOL_COSTA)));
  }
  return { relleno, orillas };
}

for (const f of fs.readdirSync(path.join(PUBLICO, "mapas")).filter((f) => /^hoja-.*\.json$/.test(f))) fs.unlinkSync(path.join(PUBLICO, "mapas", f));

const detalle: Atlas["detalle"] = [{ caja: CAJA_RUTA, desde: DESDE_DETALLE, url: URL_HOJA_RUTA }];
for (const grupo of grupos) {
  const id = grupo[0].id;
  const centro = cajaDe(grupo.map((s) => s.p));
  const cajas = [ampliar(centro, AIRE_HOJA), ...zonasPequenas.filter((z) => grupo.some((s) => dentro(z, s.p)))];
  const caja = [Math.min(...cajas.map((c) => c[0])), Math.min(...cajas.map((c) => c[1])), Math.max(...cajas.map((c) => c[2])), Math.max(...cajas.map((c) => c[3]))].map((n) => Math.round(n * 1000) / 1000) as Caja;
  // Las carreteras pequeñas se piden para todo el grupo y se dibujan solo alrededor de cada lugar.
  const cerca = grupo.map((s): Caja => ampliar([s.p[0], s.p[1], s.p[0], s.p[1]], AIRE_CERCA));
  const B = grados(ampliar(caja, 1));
  const b = grados(ampliar(centro, AIRE_CERCA));
  const elementos = await overpass(
    `hoja-${id}`,
    `(way["natural"="coastline"](${B});way["highway"~"^(motorway|trunk|primary)$"](${B});way["highway"~"^(secondary|tertiary)$"](${b});way["waterway"="river"]["name"](${B});` +
      `way["boundary"="administrative"]["admin_level"="2"](${B});nwr["natural"="water"]["water"~"^(lake|reservoir|lagoon|river|canal)$"](${B}););out geom;` +
      `node["place"~"^(city|town|village|hamlet|suburb)$"]["name"](${B});out;`,
  );
  const via = (...tipos: string[]) => elementos.filter((e) => e.type === "way" && tipos.includes(e.tags?.highway ?? ""));
  const costasHoja = cadenas(elementos.filter((e) => e.type === "way" && e.tags?.natural === "coastline").map((e) => limpia(e.geometry)), true).map((c) => c.map(P));
  const agua = aguas(elementos, caja);
  const hoja: Hoja = {
    caja,
    desde: DESDE_DETALLE,
    paso: PASO,
    mar: lineas(mares(costasHoja, caja).map((l) => simplificar(l, TOL_COSTA))),
    agua: lineas(agua.relleno),
    costa: lineas(costasHoja.filter((l) => toca(l, caja)).flatMap((l) => recortar(l, caja)).map((l) => simplificar(l, TOL_COSTA))),
    orilla: lineas(agua.orillas),
    rios: lineas(vias(elementos.filter((e) => e.tags?.waterway === "river"), caja, TOL_RIO, 6)),
    // La frontera, si pasa por la hoja (por tierra o por mitad de un río, como en Detroit): por el mar no se dibuja.
    fronteras: lineas(vias(elementos.filter((e) => e.tags?.boundary === "administrative" && e.tags.admin_level === "2" && e.tags.maritime !== "yes" && e.tags.natural !== "coastline"), caja, TOL_RIO, 2)),
    vias: [
      lineas(vias(via("motorway", "trunk"), caja, TOL_VIA, 0.3)),
      lineas(vias(via("primary"), caja, TOL_VIA * 1.25, 0.3)),
      lineas(vias(via("secondary"), cerca, TOL_VIA * 1.5, 0.4)),
      lineas(vias(via("tertiary"), cerca, TOL_VIA * 1.5, 0.4)),
    ],
    saler: [],
    lugares: poblaciones(elementos, caja, cerca, grupo.every((s) => s.espana)),
  };
  const url = `/mapas/hoja-${id}-1.json`;
  escribir(url, { v: 2, atribucion: ATRIBUCION, hojas: [hoja], detalle: [] });
  console.log(`  ${grupo.map((s) => s.id).join(", ")} · mar: ${hoja.mar.length} anillos · agua: ${hoja.agua.length} · frontera: ${puntos(hoja.fronteras)} puntos`);
  detalle.push({ caja, desde: DESDE_DETALLE, url });
}

// ── 3. El atlas: el mundo y las regiones ──────────────────────────────────────────────────────────────────────────────
// De Natural Earth. El mundo, a 1:110 millones; alrededor de los lugares con vídeo (6° a cada lado), a 1:50 millones.
// La tierra son polígonos: el mar es el rectángulo de la hoja menos ellos (regla par-impar).
const PASO_MUNDO = 0.5;
const PASO_REGION = 0.1;
const DESDE_REGION = 0.12;
const AIRE_REGION = 6;

type Grados = [oeste: number, sur: number, este: number, norte: number];
const anillosDeGeo = (g: GeoJSON): Linea[] =>
  g.features.flatMap((f) => (f.geometry.type === "Polygon" ? (f.geometry.coordinates as Linea[]) : f.geometry.type === "MultiPolygon" ? (f.geometry.coordinates as Linea[][]).flat() : []));
const lineasDeGeo = (g: GeoJSON): Linea[] =>
  g.features.flatMap((f) => (f.geometry.type === "LineString" ? [f.geometry.coordinates as Linea] : f.geometry.type === "MultiLineString" ? (f.geometry.coordinates as Linea[]) : []));
/** De lon/lat a km. Recortado antes en grados: Mercator no llega a los polos. */
const aKm = (l: Linea): Linea => l.map(([lon, lat]) => proyectar(lat, lon));

function capaGeografica(tierra: GeoJSON, costaGeo: GeoJSON, fronterasGeo: GeoJSON, lagosGeo: GeoJSON, [o, s, e, n]: Grados, tolerancia: number, paso: number) {
  const caja: Caja = [...proyectar(n, o), ...proyectar(s, e)];
  const enGrados: Caja = [o, s, e, n];
  const tierras = anillosDeGeo(tierra)
    .map((a) => recortarAnillo(a, enGrados))
    .filter((a) => a.length >= 3)
    .map((a) => simplificar(aKm(a), tolerancia))
    .filter((a) => a.length >= 3);
  const trazos = (g: GeoJSON) =>
    lineasDeGeo(g)
      .flatMap((l) => recortar(l, enGrados))
      .map((l) => simplificar(aKm(l.map(([lon, lat]): Punto => [lon, Math.min(n, Math.max(s, lat))])), tolerancia))
      .filter((l) => l.length > 1);
  const rect: Linea = [[caja[0], caja[1]], [caja[2], caja[1]], [caja[2], caja[3]], [caja[0], caja[3]]];
  // Los grandes lagos (Detroit está entre dos): se rellenan como el mar y su orilla se dibuja más tenue que la costa.
  const lagos = anillosDeGeo(lagosGeo)
    .map((a) => recortarAnillo(a, enGrados))
    .filter((a) => a.length >= 3)
    .map((a) => simplificar(aKm(a), tolerancia))
    .filter((a) => a.length >= 3);
  const orillas = anillosDeGeo(lagosGeo)
    .flatMap((a) => recortar(a, enGrados))
    .map((l) => simplificar(aKm(l), tolerancia))
    .filter((l) => l.length > 1);
  return { caja, mar: lineas([rect, ...tierras], paso), agua: lineas(lagos, paso), orilla: lineas(orillas, paso), costa: lineas(trazos(costaGeo), paso), fronteras: lineas(trazos(fronterasGeo), paso) };
}

const ne = {
  tierra110: await naturalEarth("ne_110m_land"),
  costa110: await naturalEarth("ne_110m_coastline"),
  fronteras110: await naturalEarth("ne_110m_admin_0_boundary_lines_land"),
  lagos110: await naturalEarth("ne_110m_lakes"),
  tierra50: await naturalEarth("ne_50m_land"),
  costa50: await naturalEarth("ne_50m_coastline"),
  fronteras50: await naturalEarth("ne_50m_admin_0_boundary_lines_land"),
  lagos50: await naturalEarth("ne_50m_lakes"),
  ciudades: await naturalEarth("ne_50m_populated_places"),
};

// El mundo: las ciudades mayores (las dos primeras categorías de Natural Earth), con su nombre en español y en inglés.
const mundo = capaGeografica(ne.tierra110, ne.costa110, ne.fronteras110, ne.lagos110, [ENCUADRE.oeste, ENCUADRE.sur - 2, ENCUADRE.este, ENCUADRE.norte + 2], 2, PASO_MUNDO);
const capitales: LugarBase[] = ne.ciudades.features
  .map((f) => f.properties as { NAME: string; NAME_ES?: string; NAME_EN?: string; SCALERANK: number; POP_MAX: number; LATITUDE: number; LONGITUDE: number })
  .filter((c) => c.SCALERANK <= 1 && c.LATITUDE > ENCUADRE.sur && c.LATITUDE < ENCUADRE.norte)
  .sort((a, b) => a.SCALERANK - b.SCALERANK || b.POP_MAX - a.POP_MAX)
  .map((c): LugarBase => {
    const [x, y] = proyectar(c.LATITUDE, c.LONGITUDE);
    const es = (c.NAME_ES || c.NAME).normalize("NFC");
    const en = (c.NAME_EN || c.NAME).normalize("NFC");
    const desde = c.SCALERANK === 0 ? 0 : 0.06;
    return en !== es ? [Math.round(x / PASO_MUNDO), Math.round(y / PASO_MUNDO), es, 1, desde, en] : [Math.round(x / PASO_MUNDO), Math.round(y / PASO_MUNDO), es, 1, desde];
  });
const hojaMundo: Hoja = { caja: CAJA_BASE, desde: 0, paso: PASO_MUNDO, mar: mundo.mar, agua: mundo.agua, costa: mundo.costa, orilla: mundo.orilla, rios: [], fronteras: mundo.fronteras, vias: [[], [], [], []], saler: [], lugares: capitales };

// Las regiones: una caja de 6° alrededor de cada lugar con vídeo; las que se pisan se funden en una.
let regiones: Grados[] = sitios.map((s) => {
  const { lat, lon } = geografico(s.p);
  return [lon - AIRE_REGION, lat - AIRE_REGION, lon + AIRE_REGION, lat + AIRE_REGION];
});
for (let fundidas = true; fundidas; ) {
  fundidas = false;
  const salida: Grados[] = [];
  for (const r of regiones) {
    const otra = salida.find((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]);
    if (otra) {
      otra[0] = Math.min(otra[0], r[0]);
      otra[1] = Math.min(otra[1], r[1]);
      otra[2] = Math.max(otra[2], r[2]);
      otra[3] = Math.max(otra[3], r[3]);
      fundidas = true;
    } else salida.push([...r]);
  }
  regiones = salida;
}
regiones.sort((a, b) => a[0] - b[0]);

const hojasRegion: Hoja[] = [];
for (const region of regiones) {
  const [o, s, e, n] = region.map((v) => Math.round(v * 100) / 100) as Grados;
  const capa = capaGeografica(ne.tierra50, ne.costa50, ne.fronteras50, ne.lagos50, [o, s, e, n], 0.25, PASO_REGION);
  // Las ciudades de la región, de OpenStreetMap: cuanto mayores, desde más lejos se rotulan.
  const ciudades = await overpass(`region_${o}_${s}_${e}_${n}`, `node["place"="city"]["name"](${s},${o},${n},${e});out;`);
  const vistas = new Set<string>();
  const lugares: LugarBase[] = ciudades
    .filter((c) => c.lat !== undefined && c.lon !== undefined && c.tags?.name && habitantes(c) >= 50_000)
    .sort((a, b) => habitantes(b) - habitantes(a))
    .map((c): LugarBase | null => {
      const [x, y] = proyectar(c.lat!, c.lon!);
      // Las ciudades españolas (las que llevan código del INE), con su nombre de allí en los dos idiomas, como en la hoja
      // de la Ruta y en las fichas: «València». Las demás, con el nombre que tienen en cada idioma: «Londres», «London».
      const local = c.tags!["ref:ine"] !== undefined;
      const es = nombreEn(c, "es", local);
      const en = nombreEn(c, "en", local) ?? es;
      if (es === undefined || en === undefined || vistas.has(es) || !vistas.add(es)) return null;
      const h = habitantes(c);
      // Una ciudad que la hoja del mundo ya rotulaba (Ginebra, Ámsterdam) sigue a la vista al entrar en la región.
      const delMundo = capitales.some((m) => Math.hypot(m[0] * PASO_MUNDO - x, m[1] * PASO_MUNDO - y) < 25);
      const desde = delMundo || h >= 1_000_000 ? DESDE_REGION : h >= 400_000 ? 0.3 : h >= 150_000 ? 0.7 : 1.4;
      return en !== es ? [Math.round(x / PASO_REGION), Math.round(y / PASO_REGION), es, 1, desde, en] : [Math.round(x / PASO_REGION), Math.round(y / PASO_REGION), es, 1, desde];
    })
    .filter((l): l is LugarBase => l !== null);
  hojasRegion.push({ caja: capa.caja, desde: DESDE_REGION, paso: PASO_REGION, mar: capa.mar, agua: capa.agua, costa: capa.costa, orilla: capa.orilla, rios: [], fronteras: capa.fronteras, vias: [[], [], [], []], saler: [], lugares });
  console.log(`  región: ${o}…${e} E, ${s}…${n} N · ${lugares.length} ciudades`);
}

escribir(URL_ATLAS, { v: 2, atribucion: ATRIBUCION, hojas: [hojaMundo, ...hojasRegion], detalle });
console.log(`  ${capitales.length} ciudades del mundo · ${hojasRegion.length} regiones · ${detalle.length} hojas de detalle`);

// ── 4. El minimapa de la portada y de las fichas ──────────────────────────────────────────────────────────────────────
// Un SVG estático con el dibujo de la Ruta, visto de lejos: el mar, la Albufera, las carreteras grandes, la costa y la
// CV-500. Quien lo usa le pone encima los puntos de los clubes (que salen de las fichas): no se regenera con cada vídeo.
const ANCHO_MINI = 800;
const K_MINI = ANCHO_MINI / (CAJA_MINIMAPA[2] - CAJA_MINIMAPA[0]);
const ALTO_MINI = Math.round((CAJA_MINIMAPA[3] - CAJA_MINIMAPA[1]) * K_MINI);
const TOL_MINI = 0.06;
const cajaMini = ampliar(CAJA_MINIMAPA, 1.5);
const enMini = (l: Linea) => recortar(l, cajaMini).map((t) => simplificar(t, TOL_MINI));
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
  `<!-- ${ATRIBUCION} -->`,
  `<path d="${d(marMini, true)}" fill="#f2f2ec" fill-opacity=".035" fill-rule="evenodd"/>`,
  `<path d="${d(agua.map((l) => simplificar(l, TOL_MINI)), true)}" fill="#f2f2ec" fill-opacity=".05" fill-rule="evenodd"/>`,
  trazo([...clases[0], ...clases[1]].flatMap(enMini).filter((l) => longitud(l) > 0.8), 0.26, 1),
  trazo(orilla.map((l) => simplificar(l, TOL_MINI)), 0.4, 1),
  trazo([costaMini], 0.78, 1.5),
  trazo(salerMini, 0.9, 5, "#0b0c0c"),
  trazo(salerMini, 0.96, 2.25),
  `</svg>`,
].join("");
for (const f of fs.readdirSync(path.join(PUBLICO, "mapas")).filter((f) => /^ruta-mini-.*\.svg$|^ruta-1\.json$/.test(f))) fs.unlinkSync(path.join(PUBLICO, "mapas", f));
fs.writeFileSync(path.join(PUBLICO, URL_MINIMAPA), svg);
const brutoMini = Buffer.from(svg);
console.log(`${URL_MINIMAPA}: ${ANCHO_MINI}×${ALTO_MINI}, ${(brutoMini.length / 1024).toFixed(1)} KiB (${(gzipSync(brutoMini).length / 1024).toFixed(1)} gzip, ${(brotliCompressSync(brutoMini).length / 1024).toFixed(1)} brotli)`);
