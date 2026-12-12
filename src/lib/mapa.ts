// El mapa: proyección, formato de sus ficheros, vista, grupos de marcas y rótulos.
// Sin dependencias de servidor ni del navegador: lo usan el script que genera los ficheros (scripts/mapa.ts), la página,
// el componente del mapa y `npm run validar`, y así todos sitúan igual cada punto. Pruebas en tests/mapa.test.ts.

/** Las fichas con esta etiqueta son de la Ruta del Bakalao: por sus clubes pasa el recorrido y empieza el mapa. */
export const ETIQUETA_RUTA = "ruta del bakalao";

/** Parámetro de la URL con el lugar abierto: /mapa?lugar=barraca. Vale el id de cualquiera de sus vídeos. */
export const PARAMETRO_LUGAR = "lugar";
/** El año de «la Ruta año a año»: /mapa?ano=1984. */
export const PARAMETRO_ANO = "ano";

export { URL_ATLAS, URL_HOJA_RUTA, URL_MINIMAPA } from "./mapa-base.ts";

// ── Proyección ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Mercator, con la escala puesta en la latitud de la Ruta: x al este e y al sur, y junto a la Ruta una unidad del mapa
// es un kilómetro. En cualquier otro sitio (Berlín, Detroit, Arica) las formas se ven igual de bien, pero la unidad ya
// no mide un kilómetro: `kmPorUnidad` dice cuánto mide a cada altura, para la escala gráfica y las distancias.

export const ORIGEN = { lat: 39.32, lon: -0.3 } as const;
const RAD = Math.PI / 180;
const RADIO = 6371.0088 * Math.cos(ORIGEN.lat * RAD);
const mercator = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2));
const Y_ORIGEN = mercator(ORIGEN.lat);

export type Punto = [x: number, y: number];
/** Rectángulo: x mínima, y mínima, x máxima, y máxima. */
export type Caja = [x0: number, y0: number, x1: number, y1: number];

export function proyectar(lat: number, lon: number): Punto {
  return [RADIO * (lon - ORIGEN.lon) * RAD, RADIO * (Y_ORIGEN - mercator(lat))];
}

/** La latitud y la longitud de un punto del mapa. */
export function geografico([x, y]: Punto): { lat: number; lon: number } {
  return { lat: (2 * Math.atan(Math.exp(Y_ORIGEN - y / RADIO)) - Math.PI / 2) / RAD, lon: ORIGEN.lon + x / RADIO / RAD };
}

/** Cuántos kilómetros de verdad mide una unidad del mapa a esa altura: 1 junto a la Ruta, 0,79 en Berlín, 1,23 en Arica. */
export function kmPorUnidad(y: number): number {
  return Math.cos(geografico([0, y]).lat * RAD) / Math.cos(ORIGEN.lat * RAD);
}

/** Lo que abarca el mapa, en grados: el mundo sin los polos (en Mercator no acaban nunca). De aquí no sale la vista. */
export const ENCUADRE = { sur: -58, oeste: -180, norte: 74, este: 180 } as const;
export const CAJA_BASE: Caja = [...proyectar(ENCUADRE.norte, ENCUADRE.oeste), ...proyectar(ENCUADRE.sur, ENCUADRE.este)];

/** La hoja de la Ruta, en grados: la provincia de Valencia y lo que la rodea, con todo el detalle de OpenStreetMap. */
export const ENCUADRE_RUTA = { sur: 38.6, oeste: -1.6, norte: 40.1, este: 0.36 } as const;
export const CAJA_RUTA: Caja = [...proyectar(ENCUADRE_RUTA.norte, ENCUADRE_RUTA.oeste), ...proyectar(ENCUADRE_RUTA.sur, ENCUADRE_RUTA.este)];

/**
 * El encuadre del minimapa de la portada, en km y en proporción 16:10: de la Malvarrosa a Cullera, con València y la
 * Albufera a la izquierda de la costa y el mar a la derecha. El SVG se genera con él y los puntos se colocan con él.
 */
export const CAJA_MINIMAPA: Caja = [-37.4, -20.6, 24.84, 18.3];

/**
 * Los accesos rápidos del mapa, en grados; el nombre de cada uno está en textos.ts (mapa.zonas). La Ruta es además la
 * vista con la que se abre. «todo» no tiene caja: encuadra todos los lugares que haya.
 */
export const ZONAS = [
  { id: "ruta", norte: 39.5, sur: 39.14, oeste: -0.47, este: -0.2 },
  { id: "ibiza", norte: 39.16, sur: 38.78, oeste: 1.12, este: 1.68 },
  { id: "espana", norte: 44.2, sur: 35.8, oeste: -9.6, este: 4.6 },
  { id: "berlin", norte: 52.62, sur: 52.4, oeste: 13.2, este: 13.65 },
] as const;
export type IdZona = (typeof ZONAS)[number]["id"] | "todo";

export function cajaDeZona(id: Exclude<IdZona, "todo">): Caja {
  const z = ZONAS.find((x) => x.id === id)!;
  return [...proyectar(z.norte, z.oeste), ...proyectar(z.sur, z.este)];
}

export function dentro(caja: Caja, [x, y]: Punto): boolean {
  return x >= caja[0] && x <= caja[2] && y >= caja[1] && y <= caja[3];
}

export function seCruzan(a: Caja, b: Caja): boolean {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

// ── Formato de los ficheros del mapa ──────────────────────────────────────────────────────────────────────────────────
// El dibujo va por hojas, de menos a más detalle: el mundo, las regiones donde hay vídeos y, alrededor de cada lugar,
// una hoja de detalle (la de la Ruta es la mayor). Dentro de su caja y desde su escala, cada hoja sustituye a las
// anteriores. Cada línea es una lista de enteros: el primer punto en pasos de la hoja y, después, la diferencia con el
// punto anterior; así el JSON pesa la cuarta parte que con grados y se comprime mejor.

/** Kilómetros por unidad en las hojas de detalle: 5 m. Las del mundo y las regiones usan pasos mayores. */
export const PASO = 0.005;

/** Clases de vía, de la más importante a la menos: autovías, nacionales y principales, secundarias, locales. */
export const CLASES_VIA = 4;

/**
 * Una población: posición en pasos, nombre y rango (0 capital, 1 ciudad, 2 pueblo, 3 pedanía o barrio). Las del mundo
 * y las regiones dicen además desde qué escala se rotulan (en las hojas de detalle lo decide el rango: va vacío) y, si
 * en inglés se llaman de otro modo, cómo.
 */
export type LugarBase = [x: number, y: number, nombre: string, rango: number, desde?: number | null, en?: string];

export type Hoja = {
  /** Lo que cubre, en km: dentro de esta caja, la hoja sustituye a las menos detalladas. */
  caja: Caja;
  /** La escala, en px por km, desde la que se dibuja. */
  desde: number;
  /** Km por unidad de sus líneas. */
  paso: number;
  /** El mar (con sus islas, que la regla par-impar vacía) y las lagunas: polígonos que se rellenan. */
  mar: number[][];
  agua: number[][];
  /** Líneas: la costa, la orilla de las lagunas, los ríos, las fronteras, las vías por clase y la CV-500. */
  costa: number[][];
  orilla: number[][];
  rios: number[][];
  fronteras: number[][];
  vias: number[][][];
  saler: number[][];
  lugares: LugarBase[];
};

export type Atlas = {
  v: 2;
  /** De dónde salen los datos y con qué licencia: el fichero lo lleva escrito allá donde vaya. */
  atribucion: string;
  hojas: Hoja[];
  /** Las hojas de detalle, que se piden aparte cuando la vista se acerca a ellas. */
  detalle: { caja: Caja; desde: number; url: string }[];
};

export function codificar(puntos: Punto[], paso = PASO): number[] {
  const salida: number[] = [];
  let ax = 0;
  let ay = 0;
  for (const [x, y] of puntos) {
    const px = Math.round(x / paso);
    const py = Math.round(y / paso);
    // Dos puntos seguidos en el mismo paso son el mismo punto.
    if (salida.length && px === ax && py === ay) continue;
    salida.push(px - ax, py - ay);
    ax = px;
    ay = py;
  }
  return salida;
}

/** Una línea del fichero, en km: x0, y0, x1, y1… */
export function descodificar(linea: readonly number[], paso = PASO): Float32Array {
  const salida = new Float32Array(linea.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < linea.length; i += 2) {
    x += linea[i];
    y += linea[i + 1];
    salida[i] = x * paso;
    salida[i + 1] = y * paso;
  }
  return salida;
}

const esNumero = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const esLinea = (d: unknown): d is number[] => Array.isArray(d) && d.length >= 4 && d.length % 2 === 0 && d.every((n) => Number.isInteger(n));
const sonLineas = (d: unknown): d is number[][] => Array.isArray(d) && d.every(esLinea);
const esCaja = (d: unknown): d is Caja => Array.isArray(d) && d.length === 4 && d.every(esNumero) && d[0] < d[2] && d[1] < d[3];
const esLugar = (l: unknown) =>
  Array.isArray(l) && l.length >= 4 && l.length <= 6 && Number.isInteger(l[0]) && Number.isInteger(l[1]) && typeof l[2] === "string" && Number.isInteger(l[3]) && (l[4] === undefined || l[4] === null || esNumero(l[4])) && (l[5] === undefined || typeof l[5] === "string");

function esHoja(d: unknown): d is Hoja {
  if (typeof d !== "object" || d === null) return false;
  const h = d as Record<string, unknown>;
  return (
    esCaja(h.caja) &&
    esNumero(h.desde) &&
    esNumero(h.paso) &&
    h.paso > 0 &&
    [h.mar, h.agua, h.costa, h.orilla, h.rios, h.fronteras, h.saler].every(sonLineas) &&
    Array.isArray(h.vias) &&
    h.vias.length === CLASES_VIA &&
    h.vias.every(sonLineas) &&
    Array.isArray(h.lugares) &&
    h.lugares.every(esLugar)
  );
}

/** Dónde puede estar una hoja de detalle: un fichero de /mapas/ con nombre sencillo. El índice no manda pedir otra cosa. */
const URL_DE_HOJA = /^\/mapas\/[a-z0-9-]+\.json$/;

/** Comprueba lo que llega de la red antes de dibujarlo: un JSON con otra forma no rompe la página. */
export function esAtlas(d: unknown): d is Atlas {
  if (typeof d !== "object" || d === null) return false;
  const a = d as Record<string, unknown>;
  return (
    a.v === 2 &&
    typeof a.atribucion === "string" &&
    Array.isArray(a.hojas) &&
    a.hojas.length > 0 &&
    a.hojas.every(esHoja) &&
    Array.isArray(a.detalle) &&
    a.detalle.every((x: unknown) => {
      if (typeof x !== "object" || x === null) return false;
      const e = x as Record<string, unknown>;
      return esCaja(e.caja) && esNumero(e.desde) && typeof e.url === "string" && URL_DE_HOJA.test(e.url);
    })
  );
}

// ── Vista ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** El centro de la vista, en km, y su escala, en píxeles por km. */
export type Vista = { x: number; y: number; k: number };
export type Tamano = { ancho: number; alto: number };
/** Lo que tapa el mapa por cada lado (botones, la tarjeta abierta): lo que se encuadra queda en el hueco libre. */
export type Margen = { arriba: number; derecha: number; abajo: number; izquierda: number };

export const SIN_MARGEN: Margen = { arriba: 0, derecha: 0, abajo: 0, izquierda: 0 };

/** Lo más cerca que se mira: a 240 px por km, medio kilómetro son 120 px y dos clubes vecinos se distinguen de sobra. */
export const K_MAX = 240;

/** Lo más lejos: el encuadre del mapa base llena la vista, así nunca se ve el borde del dibujo. */
export function kMinima(t: Tamano, caja: Caja = CAJA_BASE): number {
  return Math.max(t.ancho / (caja[2] - caja[0]), t.alto / (caja[3] - caja[1]));
}

export function aPantalla(v: Vista, t: Tamano, [x, y]: Punto): Punto {
  return [t.ancho / 2 + (x - v.x) * v.k, t.alto / 2 + (y - v.y) * v.k];
}

export function aMapa(v: Vista, t: Tamano, [px, py]: Punto): Punto {
  return [v.x + (px - t.ancho / 2) / v.k, v.y + (py - t.alto / 2) / v.k];
}

const entre = (n: number, min: number, max: number) => (min > max ? (min + max) / 2 : Math.min(max, Math.max(min, n)));

/** La vista más parecida que no se sale del mapa base ni de los límites de escala. */
export function limitar(v: Vista, t: Tamano, caja: Caja = CAJA_BASE): Vista {
  const k = entre(v.k, kMinima(t, caja), K_MAX);
  const mx = t.ancho / 2 / k;
  const my = t.alto / 2 / k;
  return { k, x: entre(v.x, caja[0] + mx, caja[2] - mx), y: entre(v.y, caja[1] + my, caja[3] - my) };
}

/** Cambia la escala dejando quieto el punto del mapa que está bajo `px` (el cursor, el centro de un pellizco). */
export function escalar(v: Vista, t: Tamano, px: Punto, k: number, caja: Caja = CAJA_BASE): Vista {
  const nueva = entre(k, kMinima(t, caja), K_MAX);
  const [x, y] = aMapa(v, t, px);
  return limitar({ k: nueva, x: x - (px[0] - t.ancho / 2) / nueva, y: y - (px[1] - t.alto / 2) / nueva }, t, caja);
}

/** La vista en la que `caja` cabe entera en el hueco que dejan los márgenes, sin pasar de `kTope`. */
export function encuadrar(caja: Caja, t: Tamano, margen: Margen = SIN_MARGEN, kTope = K_MAX, base: Caja = CAJA_BASE): Vista {
  const ancho = Math.max(1, t.ancho - margen.izquierda - margen.derecha);
  const alto = Math.max(1, t.alto - margen.arriba - margen.abajo);
  const k = Math.min(kTope, ancho / Math.max(caja[2] - caja[0], 1e-6), alto / Math.max(caja[3] - caja[1], 1e-6));
  return centrar([(caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2], k, t, margen, base);
}

/** La vista que deja el punto en el centro del hueco libre, a escala `k`. */
export function centrar(p: Punto, k: number, t: Tamano, margen: Margen = SIN_MARGEN, base: Caja = CAJA_BASE): Vista {
  const kk = entre(k, kMinima(t, base), K_MAX);
  return limitar({ k: kk, x: p[0] + (margen.derecha - margen.izquierda) / 2 / kk, y: p[1] + (margen.abajo - margen.arriba) / 2 / kk }, t, base);
}

/**
 * El camino de una vista a otra que queda lejos: se aleja, se desplaza y vuelve a acercarse, de modo que el dibujo pasa
 * por la pantalla a un ritmo parecido todo el rato (van Wijk y Nuij, «Smooth and efficient zooming and panning», 2003).
 * Devuelve la vista en cada momento `e`, de 0 a 1. Para ir a algo que ya se ve basta con deslizarlo y ampliar.
 */
export function trayecto(a: Vista, b: Vista, t: Tamano): (e: number) => Vista {
  const RO = Math.SQRT2;
  const w0 = t.ancho / a.k;
  const w1 = t.ancho / b.k;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const u1 = Math.hypot(dx, dy);
  // Casi en el mismo sitio: solo cambia la escala.
  if (u1 < 1e-6 * Math.min(w0, w1)) return (e) => (e >= 1 ? b : { x: a.x + dx * e, y: a.y + dy * e, k: a.k * (b.k / a.k) ** e });
  const r0 = -Math.asinh((w1 * w1 - w0 * w0 + RO ** 4 * u1 * u1) / (2 * w0 * RO * RO * u1));
  const r1 = -Math.asinh((w1 * w1 - w0 * w0 - RO ** 4 * u1 * u1) / (2 * w1 * RO * RO * u1));
  const largo = (r1 - r0) / RO;
  return (e) => {
    if (e >= 1) return b;
    const s = Math.max(0, e) * largo;
    const u = (w0 / (RO * RO)) * (Math.cosh(r0) * Math.tanh(RO * s + r0) - Math.sinh(r0));
    const w = (w0 * Math.cosh(r0)) / Math.cosh(RO * s + r0);
    return { x: a.x + (dx * u) / u1, y: a.y + (dy * u) / u1, k: t.ancho / w };
  };
}

/** La caja que contiene todos los puntos. */
export function cajaDe(puntos: Punto[]): Caja {
  const xs = puntos.map((p) => p[0]);
  const ys = puntos.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Un paso «redondo» (1, 2 o 5 por una potencia de diez) que mide al menos `minimo`: para la cuadrícula y la escala gráfica. */
export function pasoRedondo(minimo: number): number {
  const base = 10 ** Math.floor(Math.log10(minimo));
  for (const m of [1, 2, 5, 10]) if (base * m >= minimo) return base * m;
  return base * 10;
}

// ── Lugares y grupos ──────────────────────────────────────────────────────────────────────────────────────────────────

export type VideoMapa = { id: string; titulo: string; lang?: string };

/** Un sitio del mapa: un club, un festival o un lugar con sus vídeos (Barraca tiene dos). El id es el de su primer vídeo. */
export type LugarMapa = {
  id: string;
  rotulo: string;
  /** Municipio y provincia, como en la ficha. */
  sitio: string;
  x: number;
  y: number;
  aproximado?: true;
  /** Si alguno de sus vídeos es de la Ruta del Bakalao: por estos pasa el recorrido y con ellos se abre el mapa. */
  ruta?: true;
  /** Cuándo abrió y cuándo cerró, como horquilla de años (iguales si la fecha es segura). Para «año a año». */
  abre?: Horquilla;
  cierra?: Horquilla;
  videos: VideoMapa[];
};

// ── La Ruta año a año ─────────────────────────────────────────────────────────────────────────────────────────────────

/** De la primera versión de una fecha a la última; si las fuentes coinciden, las dos son el mismo año. */
export type Horquilla = [desde: number, hasta: number];

/** Los años que recorre «la Ruta año a año»: de cuando empieza, según las fuentes, a cuando se apaga. */
export const ANOS_RUTA: Horquilla = [1980, 1996];

/** Un hecho de un año, sacado de las cifras de una ficha de la Ruta: de qué vídeo, de qué club (si es de uno) y qué cuenta. */
export type HechoMapa = { ano: number; id: string; nombre?: string; texto: string; lang?: string };

/**
 * Qué se sabe de un lugar en un año. «abierto» es que ya había abierto y no consta que hubiera cerrado; «dudoso», que
 * las fuentes no coinciden en si ese año ya había abierto (o en si ya había cerrado); «sin», que su ficha no da fechas.
 */
export type EstadoEnAno = "sin" | "antes" | "dudoso" | "abierto" | "cerrado";

export function estadoEn(lugar: Pick<LugarMapa, "abre" | "cierra">, ano: number): EstadoEnAno {
  const { abre, cierra } = lugar;
  if (!abre) return "sin";
  if (ano < abre[0]) return "antes";
  // El año en que cierra todavía estuvo abierto; pasada la última versión del cierre, ya no.
  if (cierra && ano > cierra[1]) return "cerrado";
  if (ano < abre[1] || (cierra && ano > cierra[0])) return "dudoso";
  return "abierto";
}

/** El año de la URL (/mapa?ano=1984), si es uno de los que recorre «año a año». */
export function anoDeUrl(params: URLSearchParams): number | null {
  const valor = params.get(PARAMETRO_ANO) ?? "";
  const ano = /^\d{4}$/.test(valor) ? Number(valor) : NaN;
  return ano >= ANOS_RUTA[0] && ano <= ANOS_RUTA[1] ? ano : null;
}

/** Lugares que a esta escala se pisan y se dibujan como una sola marca; al pulsarla, el mapa se acerca hasta separarlos. */
export type Grupo = { ids: string[]; x: number; y: number };

/** Distancia, en px, por debajo de la cual dos marcas se juntan: el ancho del blanco táctil. */
export const RADIO_GRUPO = 30;

/**
 * Junta los lugares que quedarían a menos de `radio` px a escala `k`. El orden de entrada manda: el resultado no depende
 * de cómo esté movido el mapa, solo de la escala, y así las marcas no bailan al desplazarlo.
 */
export function agrupar(lugares: Pick<LugarMapa, "id" | "x" | "y">[], k: number, radio = RADIO_GRUPO): Grupo[] {
  const grupos: (Grupo & { n: number })[] = [];
  for (const l of lugares) {
    const g = grupos.find((g) => Math.hypot(g.x - l.x, g.y - l.y) * k < radio);
    if (g) {
      g.x = (g.x * g.n + l.x) / (g.n + 1);
      g.y = (g.y * g.n + l.y) / (g.n + 1);
      g.n++;
      g.ids.push(l.id);
    } else grupos.push({ ids: [l.id], x: l.x, y: l.y, n: 1 });
  }
  return grupos.map(({ ids, x, y }) => ({ ids, x, y }));
}

/**
 * Los clubes que ni a la escala máxima se separan (dos locales pared con pared, a menos de unos 125 m): van siempre en la
 * misma marca y, al pulsarla, en la misma tarjeta. Un club sin vecinos tan cerca es un conjunto de uno.
 */
export function conjuntos(lugares: Pick<LugarMapa, "id" | "x" | "y">[]): Grupo[] {
  return agrupar(lugares, K_MAX);
}

/**
 * Las paradas del recorrido por la Ruta: los conjuntos de clubes, de norte a sur (y, a la misma altura, de oeste a este).
 * Es el orden en que los encuentra quien baja de València hacia Sueca.
 */
export function paradas(lugares: Pick<LugarMapa, "id" | "x" | "y">[]): Grupo[] {
  return conjuntos(lugares).sort((a, b) => a.y - b.y || a.x - b.x);
}

/** La escala mínima, en px por km, a la que el recorrido enseña cada parada: el club y lo que tiene alrededor. */
export const K_RECORRIDO = 45;

/** La escala a la que los lugares de un grupo dejan de pisarse (con algo de aire), o K_MAX si están en el mismo punto. */
export function escalaQueSepara(lugares: Pick<LugarMapa, "x" | "y">[], radio = RADIO_GRUPO): number {
  let minima = Infinity;
  for (let i = 0; i < lugares.length; i++) {
    for (let j = i + 1; j < lugares.length; j++) minima = Math.min(minima, Math.hypot(lugares[i].x - lugares[j].x, lugares[i].y - lugares[j].y));
  }
  return minima > 0 && Number.isFinite(minima) ? Math.min(K_MAX, (radio * 1.6) / minima) : K_MAX;
}

export type Lado = "der" | "izq";

/** Separación entre el centro de la marca y su rótulo, y radio que se reserva alrededor de cada marca. */
export const AIRE_ROTULO = 14;
const RADIO_MARCA = 10;

/** La caja del rótulo de una marca, en px, con la marca en (px, py). */
export function cajaRotulo(px: number, py: number, ancho: number, alto: number, lado: Lado): Caja {
  const x0 = lado === "der" ? px + AIRE_ROTULO : px - AIRE_ROTULO - ancho;
  return [x0, py - alto / 2, x0 + ancho, py + alto / 2];
}

/**
 * A qué lado va el rótulo de cada marca: a la derecha si cabe; si pisa otra marca u otro rótulo, a la izquierda; y si
 * tampoco, la marca se queda sin rótulo (su nombre sigue en el botón). Las primeras de la lista eligen antes.
 */
export function colocarRotulos(marcas: { x: number; y: number; ancho: number; alto: number }[], k: number): (Lado | null)[] {
  const puntos = marcas.map((m) => [m.x * k, m.y * k] as Punto);
  const ocupadas: Caja[] = [];
  return marcas.map((m, i) => {
    const [px, py] = puntos[i];
    const otras = puntos.filter((_, j) => j !== i).map(([x, y]) => [x - RADIO_MARCA, y - RADIO_MARCA, x + RADIO_MARCA, y + RADIO_MARCA] as Caja);
    for (const lado of ["der", "izq"] as const) {
      const caja = cajaRotulo(px, py, m.ancho, m.alto, lado);
      if (![...ocupadas, ...otras].some((o) => seCruzan(caja, o))) {
        ocupadas.push(caja);
        return lado;
      }
    }
    return null;
  });
}

/** Los lugares del mapa más cercanos a uno, del más próximo al más lejano, con la distancia en km en línea recta. */
export function cercanos<L extends Pick<LugarMapa, "id" | "x" | "y">>(lugar: Pick<LugarMapa, "id" | "x" | "y">, lugares: L[], cuantos = 3): { lugar: L; km: number }[] {
  return lugares
    .filter((l) => l.id !== lugar.id)
    // Entre vecinos, la unidad del mapa mide lo que mida a su altura (casi un km en la Ruta, menos en Berlín).
    .map((l) => ({ lugar: l, km: Math.hypot(l.x - lugar.x, l.y - lugar.y) * kmPorUnidad((l.y + lugar.y) / 2) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, cuantos);
}

/** El lugar al que apunta ?lugar=…: por su id o por el de cualquiera de sus vídeos. Lo desconocido se ignora. */
export function lugarDeUrl(params: URLSearchParams, lugares: LugarMapa[]): LugarMapa | null {
  const id = params.get(PARAMETRO_LUGAR);
  if (!id || !/^[a-z0-9]+$/.test(id)) return null;
  return lugares.find((l) => l.id === id || l.videos.some((v) => v.id === id)) ?? null;
}
