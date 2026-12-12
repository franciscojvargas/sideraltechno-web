// El mapa de la Ruta: proyección, formato del mapa base, encuadre, grupos de marcas y rótulos.
// Sin dependencias de servidor ni del navegador: lo usan el script que genera el mapa base (scripts/mapa.ts), la página,
// el componente del mapa y `npm run validar`, y así todos sitúan igual cada punto. Pruebas en tests/mapa.test.ts.

/** Las fichas con esta etiqueta y coordenadas (`lugar.lat` y `lugar.lon`) salen en el mapa. */
export const ETIQUETA_RUTA = "ruta del bakalao";

/** Parámetro de la URL con el club abierto: /mapa?lugar=barraca. Vale el id de cualquiera de sus vídeos. */
export const PARAMETRO_LUGAR = "lugar";

export { URL_MAPA_BASE, URL_MINIMAPA } from "./mapa-base.ts";

// ── Proyección ────────────────────────────────────────────────────────────────────────────────────────────────────────
// Plana y local: x al este e y al sur, en km desde el origen (entre València y Sueca). El mapa base abarca unos 180 km
// y a esa escala el error frente a una proyección de verdad no llega al 1 %: menos que el grosor de una línea.

export const ORIGEN = { lat: 39.32, lon: -0.3 } as const;
/** Kilómetros por grado en la latitud del origen. */
const KM_LON = 86.23;
const KM_LAT = 111.02;

/** El encuadre del mapa base, en grados: la provincia de Valencia y lo que la rodea. Fuera de aquí no hay dibujo. */
export const ENCUADRE = { sur: 38.6, oeste: -1.6, norte: 40.1, este: 0.36 } as const;

export type Punto = [x: number, y: number];
/** Rectángulo: x mínima, y mínima, x máxima, y máxima. */
export type Caja = [x0: number, y0: number, x1: number, y1: number];

export function proyectar(lat: number, lon: number): Punto {
  return [(lon - ORIGEN.lon) * KM_LON, (ORIGEN.lat - lat) * KM_LAT];
}

/** El encuadre en km: de aquí no sale la vista. */
export const CAJA_BASE: Caja = [...proyectar(ENCUADRE.norte, ENCUADRE.oeste), ...proyectar(ENCUADRE.sur, ENCUADRE.este)];

/**
 * El encuadre del minimapa de la portada, en km y en proporción 16:10: de la Malvarrosa a Cullera, con València y la
 * Albufera a la izquierda de la costa y el mar a la derecha. El SVG se genera con él y los puntos se colocan con él.
 */
export const CAJA_MINIMAPA: Caja = [-37.4, -20.6, 24.84, 18.3];

export function dentro(caja: Caja, [x, y]: Punto): boolean {
  return x >= caja[0] && x <= caja[2] && y >= caja[1] && y <= caja[3];
}

export function seCruzan(a: Caja, b: Caja): boolean {
  return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

// ── Formato del mapa base ─────────────────────────────────────────────────────────────────────────────────────────────
// Cada línea es una lista de enteros: el primer punto en pasos de 5 m y, después, la diferencia con el punto anterior.
// Así el JSON pesa la cuarta parte que con coordenadas en grados y se comprime mejor.

/** Kilómetros por unidad del fichero. */
export const PASO = 0.005;

/** Clases de vía, de la más importante a la menos: autovías, nacionales y principales, secundarias, locales. */
export const CLASES_VIA = 4;

export type LugarBase = [x: number, y: number, nombre: string, rango: number];

export type MapaBase = {
  v: 1;
  /** De dónde salen los datos y con qué licencia: el fichero lo lleva escrito allá donde vaya. */
  atribucion: string;
  /** El mar (con sus islas, que se vacían con la regla par-impar) y la Albufera: polígonos que se rellenan. */
  mar: number[][];
  agua: number[][];
  /** Líneas: la costa, la orilla de la Albufera, las vías por clase y la carretera de El Saler (CV-500). */
  costa: number[][];
  orilla: number[][];
  vias: number[][][];
  saler: number[][];
  /** Poblaciones: posición en pasos, nombre y rango (0 capital, 1 ciudad, 2 pueblo, 3 pedanía o barrio). */
  lugares: LugarBase[];
};

export function codificar(puntos: Punto[]): number[] {
  const salida: number[] = [];
  let ax = 0;
  let ay = 0;
  for (const [x, y] of puntos) {
    const px = Math.round(x / PASO);
    const py = Math.round(y / PASO);
    // Dos puntos seguidos en el mismo paso son el mismo punto.
    if (salida.length && px === ax && py === ay) continue;
    salida.push(px - ax, py - ay);
    ax = px;
    ay = py;
  }
  return salida;
}

/** Una línea del fichero, en km: x0, y0, x1, y1… */
export function descodificar(linea: readonly number[]): Float32Array {
  const salida = new Float32Array(linea.length);
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < linea.length; i += 2) {
    x += linea[i];
    y += linea[i + 1];
    salida[i] = x * PASO;
    salida[i + 1] = y * PASO;
  }
  return salida;
}

const esLinea = (d: unknown): d is number[] => Array.isArray(d) && d.length >= 4 && d.length % 2 === 0 && d.every((n) => Number.isInteger(n));
const sonLineas = (d: unknown): d is number[][] => Array.isArray(d) && d.every(esLinea);

/** Comprueba lo que llega de la red antes de dibujarlo: un JSON con otra forma no rompe la página. */
export function esMapaBase(d: unknown): d is MapaBase {
  if (typeof d !== "object" || d === null) return false;
  const m = d as Record<string, unknown>;
  return (
    m.v === 1 &&
    typeof m.atribucion === "string" &&
    sonLineas(m.mar) &&
    sonLineas(m.agua) &&
    sonLineas(m.costa) &&
    sonLineas(m.orilla) &&
    sonLineas(m.saler) &&
    Array.isArray(m.vias) &&
    m.vias.length === CLASES_VIA &&
    m.vias.every(sonLineas) &&
    Array.isArray(m.lugares) &&
    m.lugares.every((l) => Array.isArray(l) && l.length === 4 && Number.isInteger(l[0]) && Number.isInteger(l[1]) && typeof l[2] === "string" && Number.isInteger(l[3]))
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

/** Un sitio del mapa: un club con sus vídeos (Barraca tiene dos). El id es el de su primer vídeo. */
export type LugarMapa = {
  id: string;
  rotulo: string;
  /** Municipio y provincia, como en la ficha. */
  sitio: string;
  x: number;
  y: number;
  aproximado?: true;
  videos: VideoMapa[];
};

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

/** Los clubes del mapa más cercanos a uno, del más próximo al más lejano, con la distancia en km en línea recta. */
export function cercanos<L extends Pick<LugarMapa, "id" | "x" | "y">>(lugar: Pick<LugarMapa, "id" | "x" | "y">, lugares: L[], cuantos = 3): { lugar: L; km: number }[] {
  return lugares
    .filter((l) => l.id !== lugar.id)
    .map((l) => ({ lugar: l, km: Math.hypot(l.x - lugar.x, l.y - lugar.y) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, cuantos);
}

/** El lugar al que apunta ?lugar=…: por su id o por el de cualquiera de sus vídeos. Lo desconocido se ignora. */
export function lugarDeUrl(params: URLSearchParams, lugares: LugarMapa[]): LugarMapa | null {
  const id = params.get(PARAMETRO_LUGAR);
  if (!id || !/^[a-z0-9]+$/.test(id)) return null;
  return lugares.find((l) => l.id === id || l.videos.some((v) => v.id === id)) ?? null;
}
