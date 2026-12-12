// El dibujo del mapa en un <canvas>: el plano de líneas de los vídeos (costa clara, carreteras tenues, la carretera de
// El Saler resaltada, rótulos en mayúsculas) sobre el negro carbón de la web. Solo en el navegador. Cada fotograma pinta
// lo que cae dentro de la vista y con el detalle que esa escala deja ver: cuesta lo mismo de lejos que de cerca.
import { type Caja, type MapaBase, type Punto, type Tamano, type Vista, PASO, descodificar, pasoRedondo, proyectar, seCruzan } from "./mapa.ts";

const tinta = (a: number) => `rgba(242, 242, 236, ${a})`;
const GRIS = "142, 144, 138";
const CARBON = "11, 12, 12";

/** Un trozo de línea con su caja: lo que queda fuera de la vista ni se recorre. */
type Trozo = { caja: Caja; pts: Float32Array };

type Estilo = "capital" | "ciudad" | "pueblo" | "pedania" | "agua" | "via";

/** `dx`: el rótulo no va centrado en su punto, sino que empieza a esa distancia (px) a su derecha. */
export type Rotulo = { x: number; y: number; texto: string; estilo: Estilo; desde: number; hasta: number; dx?: number };

/** Un rótulo ya colocado a una escala: su caja, en px de esa escala (sin el desplazamiento de la vista). */
type Colocado = { r: Rotulo; caja: Caja };

export type Dibujo = {
  mar: Float32Array[];
  agua: Float32Array[];
  costa: Trozo[];
  orilla: Trozo[];
  vias: Trozo[][];
  saler: Trozo[];
  rotulos: Rotulo[];
};

const ESTILOS: Record<Estilo, { peso: number; cuerpo: number; espacio: number; color: string; halo: boolean }> = {
  capital: { peso: 700, cuerpo: 12, espacio: 0.16, color: tinta(0.92), halo: true },
  ciudad: { peso: 700, cuerpo: 10.5, espacio: 0.14, color: `rgb(${GRIS})`, halo: true },
  pueblo: { peso: 400, cuerpo: 10.5, espacio: 0.14, color: `rgb(${GRIS})`, halo: true },
  pedania: { peso: 400, cuerpo: 10, espacio: 0.12, color: `rgba(${GRIS}, 0.85)`, halo: true },
  // Con halo: la orilla de la laguna no se cruza con sus letras.
  agua: { peso: 400, cuerpo: 10.5, espacio: 0.3, color: tinta(0.45), halo: true },
  via: { peso: 700, cuerpo: 9.5, espacio: 0.08, color: tinta(0.92), halo: false },
};

/** Desde qué escala (px por km) se rotula cada rango de población y se dibuja cada clase de vía. */
const DESDE_RANGO = [0, 6.5, 15, 34];
const CIUDADES_DE_LEJOS = 12;
const ESTILO_RANGO: Estilo[] = ["capital", "ciudad", "pueblo", "pedania"];
const VIAS = [
  { desde: 0, alfa: 0.42, ancho: 1.4 },
  { desde: 4.5, alfa: 0.3, ancho: 1.1 },
  { desde: 8, alfa: 0.2, ancho: 1 },
  { desde: 20, alfa: 0.14, ancho: 1 },
];

const PUNTOS_POR_TROZO = 48;

function trocear(pts: Float32Array): Trozo[] {
  const salida: Trozo[] = [];
  const n = pts.length / 2;
  // Los trozos comparten un punto: la línea no se corta entre uno y otro.
  for (let i = 0; i < n - 1; i += PUNTOS_POR_TROZO - 1) {
    const parte = pts.subarray(i * 2, Math.min(n, i + PUNTOS_POR_TROZO) * 2);
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let j = 0; j < parte.length; j += 2) {
      x0 = Math.min(x0, parte[j]);
      x1 = Math.max(x1, parte[j]);
      y0 = Math.min(y0, parte[j + 1]);
      y1 = Math.max(y1, parte[j + 1]);
    }
    salida.push({ caja: [x0, y0, x1, y1], pts: parte });
  }
  return salida;
}

const trozos = (lineas: number[][]) => lineas.flatMap((l) => trocear(descodificar(l)));

/** Deja el mapa base listo para pintar: líneas en km, troceadas, y la lista de rótulos por orden de importancia. */
export function preparar(base: MapaBase, textos: { mar: string; saler: string }): Dibujo {
  const orilla = base.orilla.map(descodificar);
  const saler = base.saler.map(descodificar);

  // «CV-500» sobre la carretera, en tres puntos despejados: pasado El Saler, pasada la Albufera y llegando a Sueca.
  const enSaler = (lat: number): Punto | null => {
    const y = proyectar(lat, 0)[1];
    let mejor: Punto | null = null;
    for (const l of saler) for (let i = 0; i < l.length; i += 2) if (!mejor || Math.abs(l[i + 1] - y) < Math.abs(mejor[1] - y)) mejor = [l[i], l[i + 1]];
    return mejor && Math.abs(mejor[1] - y) < 1 ? mejor : null;
  };
  const escudos: Rotulo[] = [39.366, 39.287, 39.222]
    .map(enSaler)
    .filter((p): p is Punto => p !== null)
    .map(([x, y]) => ({ x, y, texto: "CV-500", estilo: "via", desde: 11, hasta: Infinity }));

  // «L'Albufera», en el centro de la laguna; el mar, tres veces a lo largo de la costa.
  const laguna = orilla.reduce<Float32Array | null>((a, b) => (!a || b.length > a.length ? b : a), null);
  const aguas: Rotulo[] = [];
  if (laguna) {
    let x = 0;
    let y = 0;
    for (let i = 0; i < laguna.length; i += 2) {
      x += laguna[i];
      y += laguna[i + 1];
    }
    aguas.push({ x: x / (laguna.length / 2), y: y / (laguna.length / 2), texto: "L’Albufera", estilo: "agua", desde: 11, hasta: Infinity });
  }
  for (const [lat, lon] of [
    [39.35, -0.2],
    [39.8, 0.14],
    [38.93, 0.08],
  ]) {
    const [x, y] = proyectar(lat, lon);
    aguas.push({ x, y, texto: textos.mar, estilo: "agua", desde: 0, hasta: 90 });
  }

  // Dentro de cada rango llegan de más a menos habitantes: las ciudades mayores orientan también de lejos.
  let ciudades = 0;
  const lugares: Rotulo[] = base.lugares.map(([x, y, nombre, rango]) => {
    const r = Math.min(3, Math.max(0, rango));
    const desde = r === 1 && ciudades++ < CIUDADES_DE_LEJOS ? 0 : DESDE_RANGO[r];
    return { x: x * PASO, y: y * PASO, texto: nombre, estilo: ESTILO_RANGO[r], desde, hasta: Infinity };
  });
  const de = (e: Estilo) => lugares.filter((l) => l.estilo === e);

  // El nombre de la carretera, junto a su primer escudo y solo de cerca.
  const nombre: Rotulo[] = escudos.slice(0, 1).map((e) => ({ ...e, texto: textos.saler, estilo: "pedania", desde: 34, dx: 34 }));

  return {
    mar: base.mar.map(descodificar),
    agua: base.agua.map(descodificar),
    costa: trozos(base.costa),
    orilla: orilla.flatMap(trocear),
    vias: base.vias.map(trozos),
    saler: saler.flatMap(trocear),
    // El orden es la prioridad: si dos rótulos se pisan, se queda el primero.
    rotulos: [...escudos, ...de("capital"), ...de("ciudad"), ...aguas, ...de("pueblo"), ...de("pedania"), ...nombre],
  };
}

// ── Texto ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

const fuente = (e: Estilo, familia: string) => `${ESTILOS[e].peso} ${ESTILOS[e].cuerpo}px ${familia}`;
const ALTO_ESCUDO = 17;
const RELLENO_ESCUDO = 6;

/** Las líneas de un rótulo (el mar va en dos), en mayúsculas. */
const lineas = (r: Rotulo) => r.texto.toLocaleUpperCase("es").split("\n");
const interlinea = (e: Estilo) => ESTILOS[e].cuerpo + 5;

/** Ancho de una línea con su espaciado, letra a letra: igual en todos los navegadores. */
function medirLinea(ctx: CanvasRenderingContext2D, anchos: Map<string, number>, texto: string, estilo: Estilo, familia: string): number {
  const f = fuente(estilo, familia);
  const espacio = ESTILOS[estilo].espacio * ESTILOS[estilo].cuerpo;
  let total = 0;
  let puesta = false;
  for (const letra of texto) {
    const clave = `${f}|${letra}`;
    let a = anchos.get(clave);
    if (a === undefined) {
      if (!puesta) {
        ctx.font = f;
        puesta = true;
      }
      a = ctx.measureText(letra).width;
      anchos.set(clave, a);
    }
    total += a + espacio;
  }
  return total - espacio;
}

const medir = (ctx: CanvasRenderingContext2D, anchos: Map<string, number>, r: Rotulo, familia: string) =>
  Math.max(...lineas(r).map((l) => medirLinea(ctx, anchos, l, r.estilo, familia)));

function escribir(ctx: CanvasRenderingContext2D, anchos: Map<string, number>, r: Rotulo, familia: string, cx: number, cy: number, ancho: number, alfa: number) {
  const e = ESTILOS[r.estilo];
  const f = fuente(r.estilo, familia);
  const espacio = e.espacio * e.cuerpo;
  ctx.font = f;
  ctx.globalAlpha = alfa;
  if (r.estilo === "via") {
    const w = ancho + RELLENO_ESCUDO * 2;
    ctx.fillStyle = `rgb(${CARBON})`;
    ctx.strokeStyle = tinta(0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(Math.round(cx - w / 2) + 0.5, Math.round(cy - ALTO_ESCUDO / 2) + 0.5, Math.round(w), ALTO_ESCUDO);
    ctx.fill();
    ctx.stroke();
  }
  const ls = lineas(r);
  ls.forEach((linea, n) => {
    const letras = [...linea];
    const y = cy + (n - (ls.length - 1) / 2) * interlinea(r.estilo);
    // Cada línea, centrada.
    const x0 = cx - medirLinea(ctx, anchos, linea, r.estilo, familia) / 2;
    const avance = (letra: string) => (anchos.get(`${f}|${letra}`) ?? 0) + espacio;
    if (e.halo) {
      ctx.strokeStyle = `rgba(${CARBON}, 0.82)`;
      ctx.lineWidth = 3;
      ctx.lineJoin = "round";
      let x = x0;
      for (const letra of letras) {
        ctx.strokeText(letra, x, y);
        x += avance(letra);
      }
    }
    ctx.fillStyle = e.color;
    let x = x0;
    for (const letra of letras) {
      ctx.fillText(letra, x, y);
      x += avance(letra);
    }
  });
  ctx.globalAlpha = 1;
}

/** Aire, en px, que se deja alrededor de cada rótulo. */
const AIRE = 7;
const SIN_DESVIO: Punto[] = [[0, 0]];
const DESVIOS: Punto[] = [[0, 0], [-28, 0], [28, 0], [0, -16], [0, 16], [-28, -16], [-28, 16]];

/**
 * Qué rótulos caben a escala `k` sin pisarse entre sí ni pisar las marcas de los clubes (`ocupadas`, en px de esa escala).
 * No depende de cómo esté movido el mapa: al arrastrarlo, ningún rótulo aparece ni desaparece.
 */
export function colocar(ctx: CanvasRenderingContext2D, d: Dibujo, k: number, ocupadas: Caja[], anchos: Map<string, number>, familia: string): Colocado[] {
  const puestas = ocupadas.map((c) => [c[0] - AIRE, c[1] - AIRE, c[2] + AIRE, c[3] + AIRE] as Caja);
  const salida: Colocado[] = [];
  for (const r of d.rotulos) {
    if (k < r.desde || k > r.hasta) continue;
    const ancho = medir(ctx, anchos, r, familia) + (r.estilo === "via" ? RELLENO_ESCUDO * 2 : 0);
    const alto = r.estilo === "via" ? ALTO_ESCUDO : ESTILOS[r.estilo].cuerpo + 4 + (lineas(r).length - 1) * interlinea(r.estilo);
    const cx = r.x * k + (r.dx === undefined ? 0 : r.dx + ancho / 2);
    const cy = r.y * k;
    // Una capital o una ciudad que no cabe centrada en su punto prueba un poco a cada lado: «València» no se pierde
    // porque tenga un club pegado. Los pueblos, o caben en su sitio o esperan a otra escala.
    const tanteos = r.estilo === "capital" || r.estilo === "ciudad" ? DESVIOS : SIN_DESVIO;
    for (const [dx, dy] of tanteos) {
      const caja: Caja = [cx + dx - ancho / 2 - AIRE, cy + dy - alto / 2 - AIRE, cx + dx + ancho / 2 + AIRE, cy + dy + alto / 2 + AIRE];
      if (puestas.some((p) => seCruzan(caja, p))) continue;
      puestas.push(caja);
      salida.push({ r, caja });
      break;
    }
  }
  return salida;
}

// ── Líneas y rellenos ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Traza los trozos que tocan la vista; los puntos a menos de medio píxel del anterior se saltan. */
function trazar(ctx: CanvasRenderingContext2D, ts: Trozo[], k: number, ox: number, oy: number, ver: Caja) {
  const minimo = 0.5 / k;
  ctx.beginPath();
  for (const t of ts) {
    if (t.caja[2] < ver[0] || t.caja[0] > ver[2] || t.caja[3] < ver[1] || t.caja[1] > ver[3]) continue;
    const p = t.pts;
    let ux = p[0];
    let uy = p[1];
    ctx.moveTo(ux * k + ox, uy * k + oy);
    const fin = p.length - 2;
    for (let i = 2; i <= fin; i += 2) {
      const x = p[i];
      const y = p[i + 1];
      if (i < fin && Math.abs(x - ux) < minimo && Math.abs(y - uy) < minimo) continue;
      ctx.lineTo(x * k + ox, y * k + oy);
      ux = x;
      uy = y;
    }
  }
  ctx.stroke();
}

function rellenar(ctx: CanvasRenderingContext2D, anillos: Float32Array[], k: number, ox: number, oy: number) {
  const minimo = 0.5 / k;
  ctx.beginPath();
  for (const p of anillos) {
    let ux = p[0];
    let uy = p[1];
    ctx.moveTo(ux * k + ox, uy * k + oy);
    for (let i = 2; i < p.length; i += 2) {
      const x = p[i];
      const y = p[i + 1];
      if (Math.abs(x - ux) < minimo && Math.abs(y - uy) < minimo) continue;
      ctx.lineTo(x * k + ox, y * k + oy);
      ux = x;
      uy = y;
    }
    ctx.closePath();
  }
  ctx.fill("evenodd");
}

const rampa = (k: number, desde: number) => (desde <= 0 ? 1 : Math.min(1, Math.max(0, (k - desde) / (desde * 0.18))));

function rejilla(ctx: CanvasRenderingContext2D, paso: number, alfa: number, v: Vista, t: Tamano, ox: number, oy: number, ver: Caja) {
  if (alfa <= 0) return;
  ctx.strokeStyle = tinta(alfa);
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = Math.ceil(ver[0] / paso) * paso; x <= ver[2]; x += paso) {
    const px = Math.round(x * v.k + ox) + 0.5;
    ctx.moveTo(px, 0);
    ctx.lineTo(px, t.alto);
  }
  for (let y = Math.ceil(ver[1] / paso) * paso; y <= ver[3]; y += paso) {
    const py = Math.round(y * v.k + oy) + 0.5;
    ctx.moveTo(0, py);
    ctx.lineTo(t.ancho, py);
  }
  ctx.stroke();
}

/** Pinta un fotograma. Sin mapa base todavía, solo la cuadrícula. */
export function dibujar(
  ctx: CanvasRenderingContext2D,
  d: Dibujo | null,
  v: Vista,
  t: Tamano,
  dpr: number,
  rotulos: Colocado[],
  anchos: Map<string, number>,
  familia: string,
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, t.ancho, t.alto);
  const ox = t.ancho / 2 - v.x * v.k;
  const oy = t.alto / 2 - v.y * v.k;
  const aire = 4 / v.k;
  const ver: Caja = [v.x - t.ancho / 2 / v.k - aire, v.y - t.alto / 2 / v.k - aire, v.x + t.ancho / 2 / v.k + aire, v.y + t.alto / 2 / v.k + aire];
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  if (d) {
    // El agua, apenas más clara que la tierra, como en los vídeos.
    ctx.fillStyle = tinta(0.035);
    rellenar(ctx, d.mar, v.k, ox, oy);
    ctx.fillStyle = tinta(0.045);
    rellenar(ctx, d.agua, v.k, ox, oy);
  }

  // La cuadrícula del plano: cada 5 km y, de cerca, cada kilómetro.
  rejilla(ctx, 25, 0.07 * (1 - rampa(v.k, 9)), v, t, ox, oy, ver);
  rejilla(ctx, 5, 0.055 * rampa(v.k, 9), v, t, ox, oy, ver);
  rejilla(ctx, 1, 0.04 * rampa(v.k, 70), v, t, ox, oy, ver);

  if (!d) return;

  for (let c = d.vias.length - 1; c >= 0; c--) {
    const estilo = VIAS[c] ?? VIAS[VIAS.length - 1];
    const alfa = estilo.alfa * rampa(v.k, estilo.desde);
    if (alfa <= 0) continue;
    ctx.strokeStyle = tinta(alfa);
    ctx.lineWidth = estilo.ancho;
    trazar(ctx, d.vias[c], v.k, ox, oy, ver);
  }
  ctx.strokeStyle = tinta(0.4);
  ctx.lineWidth = 1;
  trazar(ctx, d.orilla, v.k, ox, oy, ver);
  ctx.strokeStyle = tinta(0.78);
  ctx.lineWidth = 1.5;
  trazar(ctx, d.costa, v.k, ox, oy, ver);
  // La carretera de El Saler, con un filo oscuro que la despega de lo que cruza.
  ctx.strokeStyle = `rgba(${CARBON}, 0.9)`;
  ctx.lineWidth = 5;
  trazar(ctx, d.saler, v.k, ox, oy, ver);
  ctx.strokeStyle = tinta(0.96);
  ctx.lineWidth = 2.25;
  trazar(ctx, d.saler, v.k, ox, oy, ver);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const { r, caja } of rotulos) {
    const x0 = caja[0] + ox;
    const x1 = caja[2] + ox;
    const y0 = caja[1] + oy;
    const y1 = caja[3] + oy;
    if (x1 < 0 || x0 > t.ancho || y1 < 0 || y0 > t.alto) continue;
    // El nombre del mar o de la laguna, entero o nada: cortado por el borde no dice dónde se está.
    if (r.estilo === "agua" && (x0 < 0 || x1 > t.ancho || y0 < 0 || y1 > t.alto)) continue;
    const relleno = r.estilo === "via" ? RELLENO_ESCUDO * 2 : 0;
    escribir(ctx, anchos, r, familia, (x0 + x1) / 2, (y0 + y1) / 2 + 0.5, x1 - x0 - AIRE * 2 - relleno, rampa(v.k, r.desde));
  }
}

/** La escala gráfica: una distancia redonda que mida al menos `minimo` px. */
export function escalaGrafica(k: number, minimo = 56): { px: number; texto: string } {
  const km = pasoRedondo(minimo / k);
  return { px: Math.round(km * k), texto: km >= 1 ? `${km} km` : `${Math.round(km * 1000)} m` };
}
