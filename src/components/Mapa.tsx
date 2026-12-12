"use client";

import Image from "next/image";
import Link from "next/link";
import { type KeyboardEvent, ViewTransition, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { type Idioma, IDIOMA_ORIGINAL, ruta } from "@/lib/idiomas";
import {
  type Caja,
  type Grupo,
  type HechoMapa,
  type Horquilla,
  type LugarMapa,
  type Atlas,
  type Margen,
  type Punto,
  type Tamano,
  type Vista,
  AIRE_ROTULO,
  ANOS_RUTA,
  CAJA_RUTA,
  K_MAX,
  K_RECORRIDO,
  PARAMETRO_ANO,
  PARAMETRO_LUGAR,
  RADIO_GRUPO,
  URL_ATLAS,
  URL_HOJA_RUTA,
  aMapa,
  aPantalla,
  agrupar,
  anoDeUrl,
  cajaDe,
  cajaDeZona,
  cajaRotulo,
  centrar,
  colocarRotulos,
  conjuntos,
  dentro,
  encuadrar,
  esAtlas,
  escalaQueSepara,
  estadoEn,
  escalar,
  kMinima,
  kmPorUnidad,
  limitar,
  lugarDeUrl,
  paradas,
  seCruzan,
  trayecto,
} from "@/lib/mapa";
import { pedirMapa } from "@/lib/mapa-base";
import { type Dibujo, colocar, dibujar, escalaGrafica, preparar } from "@/lib/mapa-dibujo";
import type { Textos } from "@/lib/textos";
import { A_FICHA, COMPARTE, portada } from "@/lib/transiciones";

/** Un acceso rápido: adónde lleva el mapa. Sin caja, a todos los lugares; `ruta` es la vista de partida. */
export type ZonaMapa = { id: string; nombre: string; caja: Caja | null };

type Props = {
  /** Los lugares con vídeo, ya proyectados. El orden es su prioridad: los primeros conservan su rótulo si no caben todos. */
  lugares: LugarMapa[];
  zonas: ZonaMapa[];
  /** Lo que las fichas de la Ruta cuentan de cada año, para «año a año». */
  hechos: HechoMapa[];
  idioma: Idioma;
  /** Solo textos: lo que llega por props a un componente cliente no puede llevar funciones. */
  textos: Omit<Textos["mapa"], "cuenta">;
};

/** Lo que el componente le pide al motor del mapa (que vive en un efecto, con el lienzo y los gestos). */
type Motor = {
  elegir: (g: Grupo) => void;
  encajar: (id: string, animado: boolean, kMinima?: number) => void;
  ampliar: (factor: number) => void;
  mover: (dx: number, dy: number) => void;
  restablecer: () => void;
  irA: (caja: Caja | null, animado?: boolean, arriba?: number) => void;
  traer: (g: Grupo) => void;
  alPintarMarcas: () => void;
  cargar: () => void;
};

/** Un vuelo desliza un punto del mapa (`m`) de un sitio de la pantalla a otro; si va lejos, sigue un camino (`via`). */
type Vuelo = { m: Punto; s0: Punto; s1: Punto; k0: number; k1: number; t0: number; ms: number; fin: Vista; via?: (e: number) => Vista };

/** El corazón de la Ruta, de la Malvarrosa a Cullera: lo que enseña el mapa al abrirse, junto con sus clubes. */
const NUCLEO = cajaDeZona("ruta");
/** Aire alrededor de lo que se encuadra: a la derecha caben los rótulos y los botones. */
const MARGEN: Margen = { arriba: 32, derecha: 72, abajo: 32, izquierda: 32 };

/** En «año a año», el aire de arriba al encuadrar la Ruta: lo que ocupa su mando (el año, el deslizador y salir). */
const SITIO_DEL_MANDO = 72;

const clave = (g: Grupo) => g.ids.join("+");

// Cada fichero del mapa se pide una vez por visita (quizá ya lo adelantó el enlace por el que se llegó) y se comprueba
// antes de dibujarlo.
function pedirAtlas(url: string): Promise<Atlas> {
  return pedirMapa(url).then((d) => (esAtlas(d) ? d : Promise.reject(new Error(`${url}: formato`))));
}

/** Pone o quita un parámetro de la URL sin navegar: el lugar abierto (`lugar`) o el año de «año a año» (`ano`). */
function escribirUrl(valor: string | number | null, parametro = PARAMETRO_LUGAR) {
  const u = new URL(window.location.href);
  if (valor !== null) u.searchParams.set(parametro, String(valor));
  else u.searchParams.delete(parametro);
  const nueva = `${u.pathname}${u.search}${u.hash}`;
  if (nueva === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  try {
    window.history.replaceState(null, "", nueva);
  } catch {
    // Safari limita cuántas veces se puede escribir la URL en poco tiempo y lanza un error: la URL se queda como estaba.
  }
}

/**
 * El mapa: la Ruta del Bakalao y, alejándolo, el resto de los lugares con vídeo. Se mueve arrastrando, se amplía con el
 * pellizco, la rueda, el doble toque, los botones o el teclado, y cada lugar es un botón de verdad sobre el dibujo: al
 * pulsarlo se abre su tarjeta, con el título de sus vídeos y el enlace a la ficha. Los accesos rápidos llevan a cada zona.
 * Todo es propio (un <canvas> y los ficheros de /mapas/): no se pide nada a terceros.
 */
export function Mapa({ lugares, zonas, hechos, idioma, textos: t }: Props) {
  const [grupos, setGrupos] = useState<Grupo[]>([]);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [estado, setEstado] = useState<"cargando" | "listo" | "fallo">("cargando");
  const [tope, setTope] = useState<"min" | "max" | null>(null);
  const [pista, setPista] = useState({ texto: "", visible: false });
  /** El aviso de carga solo sale si el mapa base tarda: aparece de golpe (nada se anima al cargar) y casi nunca llega a verse. */
  const [lento, setLento] = useState(false);
  /** Los clubes que no se separan ni de cerca comparten marca y tarjeta (casi siempre, cada club va solo). */
  const fijos = useMemo(() => conjuntos(lugares), [lugares]);
  /** El recorrido: club a club, de norte a sur. La parada en la que se está es la del club abierto. */
  const etapas = useMemo(() => paradas(lugares.filter((l) => l.ruta)), [lugares]);
  const [enRecorrido, setEnRecorrido] = useState(false);
  /** «La Ruta año a año»: el año que se mira, o null si no se está en ello. Solo hay si algún club de la Ruta tiene fechas. */
  const [ano, setAno] = useState<number | null>(null);
  // Por orden de apertura: así se leen en el panel de cada año.
  const conFechas = useMemo(() => lugares.filter((l) => l.ruta && l.abre).sort((a, b) => a.abre![0] - b.abre![0]), [lugares]);

  const id = useId();
  const superficie = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const tarjeta = useRef<HTMLDivElement>(null);
  const barra = useRef<HTMLSpanElement>(null);
  const distancia = useRef<HTMLSpanElement>(null);
  const marcas = useRef(new Map<string, HTMLButtonElement>());
  const motor = useRef<Motor | null>(null);
  // La vista sobrevive a que Next esconda la página al navegar (Activity): al volver, el mapa sigue donde estaba.
  const guardada = useRef<Vista | null>(null);
  const abiertoAhora = useRef<string | null>(null);
  /**
   * Cómo se abre la tarjeta: tras un gesto (el foco pasa a ella y el mapa se desliza) o desde la URL (ni lo uno ni lo otro).
   * En el recorrido el foco se queda en sus botones y el mapa se acerca, como poco, a la escala de una parada.
   */
  const apertura = useRef({ foco: false, animado: false, kMinima: 0 });
  const siguiente = useRef<HTMLButtonElement>(null);
  const comienzo = useRef<HTMLButtonElement>(null);
  const deslizador = useRef<HTMLInputElement>(null);
  const botonAnos = useRef<HTMLButtonElement>(null);
  /** Si a «año a año» se ha entrado con su botón (el mapa vuela a la Ruta) o por la URL (se coloca sin moverse: nada se anima al cargar). */
  const anosPorGesto = useRef(false);

  useEffect(() => {
    const sup = superficie.current;
    const cv = lienzo.current;
    const ctx = cv?.getContext("2d");
    if (!sup || !cv || !ctx) return;

    const familia = getComputedStyle(sup).fontFamily || "sans-serif";
    const sinMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
    const porId = new Map(lugares.map((l) => [l.id, l]));
    const conjuntoDe = new Map(fijos.flatMap((c) => c.ids.map((i) => [i, c] as const)));
    const anchos = new Map<string, number>();
    const medidas = new Map<string, { ancho: number; alto: number }>();

    let vivo = true;
    let tam: Tamano = { ancho: 0, alto: 0 };
    let dpr = 1;
    let vista = guardada.current;
    const deLaRuta = new Set(lugares.filter((l) => l.ruta).map((l) => l.id));
    let dibujo: Dibujo = [];
    /** Las hojas de detalle que hay (el índice del atlas) y las que ya se han pedido. */
    let indice: Atlas["detalle"] = [];
    const pedidas = new Set<string>();
    let cuadro = 0;
    let vuelo: Vuelo | null = null;
    let inercia: { vx: number; vy: number; t: number; fin: number } | null = null;

    let actuales: Grupo[] = [];
    let firma = "";
    let kGrupos = 0;
    /** Las cajas de las marcas y de sus rótulos, en px de la escala actual: los rótulos del dibujo las esquivan. */
    let cajas: Caja[] = [];
    let version = 0;
    let puestos: { k: number; version: number; lista: ReturnType<typeof colocar> } | null = null;
    let escala = "";
    let topeAhora: "min" | "max" | null = null;
    /** Si la marca que tenía el foco desaparece al reagrupar, el foco pasa a la que ahora lleva su primer club. */
    let focoPendiente: string | null = null;

    const fijar = (v: Vista) => {
      vista = v;
      guardada.current = v;
    };

    const pintar = () => {
      cuadro ||= requestAnimationFrame(fotograma);
    };

    const lados = () => {
      if (!vista) return;
      const k = vista.k;
      const datos = actuales.map((g) => ({ x: g.x, y: g.y, ...(medidas.get(clave(g)) ?? { ancho: 0, alto: 0 }) }));
      const elegidos = colocarRotulos(datos, k);
      cajas = [];
      actuales.forEach((g, i) => {
        const lado = elegidos[i];
        const el = marcas.current.get(clave(g));
        if (el && el.dataset.lado !== (lado ?? "no")) el.dataset.lado = lado ?? "no";
        const px = g.x * k;
        const py = g.y * k;
        cajas.push([px - 11, py - 11, px + 11, py + 11]);
        if (lado) cajas.push(cajaRotulo(px, py, datos[i].ancho, datos[i].alto, lado));
      });
      version++;
    };

    const reagrupar = () => {
      if (!vista || vista.k === kGrupos) return;
      kGrupos = vista.k;
      actuales = agrupar(lugares, vista.k);
      const nueva = actuales.map(clave).join("|");
      if (nueva !== firma) {
        firma = nueva;
        const enfocada = [...marcas.current].find(([, el]) => el === document.activeElement)?.[0];
        if (enfocada) focoPendiente = enfocada.split("+")[0];
        setGrupos(actuales);
      } else lados();
    };

    const situar = () => {
      if (!vista) return;
      for (const g of actuales) {
        const el = marcas.current.get(clave(g));
        if (!el) continue;
        const [px, py] = aPantalla(vista, tam, [g.x, g.y]);
        // Una marca que cae fuera de la vista espera, invisible, en el borde más cercano: si recibe el foco (con el
        // tabulador), el navegador no tiene que desplazar nada para enseñarla, y el mapa va a buscarla (traer).
        const fuera = px < 0 || py < 0 || px > tam.ancho || py > tam.alto;
        const x = fuera ? Math.min(Math.max(22, tam.ancho - 22), Math.max(22, px)) : px;
        const y = fuera ? Math.min(Math.max(22, tam.alto - 22), Math.max(22, py)) : py;
        el.style.transform = `translate(${Math.round(x * dpr) / dpr}px, ${Math.round(y * dpr) / dpr}px)`;
        if (fuera !== (el.dataset.fuera !== undefined)) {
          if (fuera) el.dataset.fuera = "";
          else delete el.dataset.fuera;
          // El tabulador pasa por las marcas que se ven: las de medio mundo más allá se alcanzan con «Ir a» o con la
          // lista de debajo, sin que cada pulsación cruce el mapa.
          el.tabIndex = fuera ? -1 : 0;
        }
      }
    };

    function fotograma(ahora: number) {
      cuadro = 0;
      if (!vista || !tam.ancho) return;
      if (vuelo) {
        const p = Math.min(1, Math.max(0, (ahora - vuelo.t0) / vuelo.ms));
        const e = 1 - (1 - p) ** 3;
        if (vuelo.via) fijar(limitar(vuelo.via(e), tam));
        else {
          const k = vuelo.k0 * (vuelo.k1 / vuelo.k0) ** e;
          const sx = vuelo.s0[0] + (vuelo.s1[0] - vuelo.s0[0]) * e;
          const sy = vuelo.s0[1] + (vuelo.s1[1] - vuelo.s0[1]) * e;
          fijar({ k, x: vuelo.m[0] - (sx - tam.ancho / 2) / k, y: vuelo.m[1] - (sy - tam.alto / 2) / k });
        }
        if (p >= 1) vuelo = null;
        else pintar();
      } else if (inercia) {
        const dt = Math.min(48, Math.max(0, ahora - inercia.t));
        inercia.t = ahora;
        const antes = vista;
        fijar(limitar({ k: vista.k, x: vista.x - (inercia.vx * dt) / vista.k, y: vista.y - (inercia.vy * dt) / vista.k }, tam));
        const freno = Math.exp(-dt / 120);
        inercia.vx *= freno;
        inercia.vy *= freno;
        // Contra el borde del mapa, ya casi parado o a los 400 ms de soltar, se acaba.
        if (ahora >= inercia.fin || Math.hypot(inercia.vx, inercia.vy) < 0.03 || (vista.x === antes.x && vista.y === antes.y)) inercia = null;
        else pintar();
      }
      reagrupar();
      if (dibujo.length && (!puestos || puestos.k !== vista.k || puestos.version !== version)) {
        puestos = { k: vista.k, version, lista: colocar(ctx!, dibujo, vista.k, cajas, anchos, familia) };
      }
      dibujar(ctx!, dibujo, vista, tam, dpr, puestos?.lista ?? [], anchos, familia);
      situar();
      // En pleno vuelo no: se pedirían las hojas de todo lo que se sobrevuela. La del destino ya se pidió al despegar.
      if (!vuelo) pedirCercanas(vista);

      // Lejos de la Ruta, una unidad del mapa no es un kilómetro: la escala gráfica mide con la de donde se mira.
      const e = escalaGrafica(vista.k, kmPorUnidad(vista.y));
      if (e.texto + e.px !== escala && barra.current && distancia.current) {
        escala = e.texto + e.px;
        barra.current.style.width = `${e.px}px`;
        distancia.current.textContent = e.texto;
      }
      const nuevoTope = vista.k >= K_MAX * 0.999 ? "max" : vista.k <= kMinima(tam) * 1.001 ? "min" : null;
      if (nuevoTope !== topeAhora) {
        topeAhora = nuevoTope;
        setTope(nuevoTope);
      }
    }

    /** Lleva la vista a `destino` dejando que el punto `ancla` del mapa se deslice de donde está a donde quedará. */
    const animar = (destino: Vista, ancla: Punto, ms = 260) => {
      inercia = null;
      if (!vista) return;
      if (sinMovimiento.matches) {
        vuelo = null;
        fijar(destino);
      } else {
        const s0 = aPantalla(vista, tam, ancla);
        // Un ancla que ahora no se ve (ir a otra zona, empezar el recorrido desde Berlín, volver a la Ruta desde muy
        // cerca): deslizarla hasta su sitio mientras cambia la escala sacaría la vista de su camino, y hasta del mapa.
        // Entonces el vuelo sigue un trayecto: se aleja lo que haga falta, se desplaza y vuelve a acercarse.
        const lejos = s0[0] < 0 || s0[0] > tam.ancho || s0[1] < 0 || s0[1] > tam.alto;
        vuelo = { m: ancla, s0, s1: aPantalla(destino, tam, ancla), k0: vista.k, k1: destino.k, t0: performance.now(), ms, fin: destino, ...(lejos && { via: trayecto(vista, destino, tam) }) };
      }
      pedirCercanas(destino);
      pintar();
    };

    /** La vista de partida: el corazón de la Ruta y sus clubes, con sitio a la derecha para sus rótulos. */
    const inicio = (margen = MARGEN) => {
      const ruteros = lugares.filter((l) => l.ruta);
      const v = encuadrar(cajaDe([...ruteros.map((l): Punto => [l.x, l.y]), [NUCLEO[0], NUCLEO[1]], [NUCLEO[2], NUCLEO[3]]]), tam, margen, 64);
      if (!ruteros.length) return v;
      ctx.font = `700 12px ${familia}`;
      const xs = ruteros.map((l) => aPantalla(v, tam, [l.x, l.y])[0]);
      const derechas = ruteros.map((l, i) => xs[i] + AIRE_ROTULO + ctx.measureText(l.rotulo.toLocaleUpperCase("es")).width + l.rotulo.length * 0.48 + 20);
      // Si un rótulo se saldría por la derecha, el encuadre se corre hacia el mar lo justo (sin sacar ningún club por la izquierda).
      const sobra = Math.max(...derechas) + 12 - tam.ancho;
      const hueco = Math.min(...xs) - margen.izquierda;
      return sobra > 0 && hueco > 0 ? limitar({ ...v, x: v.x + Math.min(sobra, hueco) / v.k }, tam) : v;
    };

    /** Lo que tapa la tarjeta abierta: toda la base del mapa en el móvil, la esquina de abajo a la izquierda en pantallas anchas. */
    const margenConTarjeta = (): Margen => {
      const el = tarjeta.current;
      if (!el) return MARGEN;
      const r = el.getBoundingClientRect();
      const s = sup.getBoundingClientRect();
      if (r.width > s.width * 0.6) return { ...MARGEN, abajo: s.bottom - r.top + 24 };
      return { ...MARGEN, izquierda: r.right - s.left + 24 };
    };

    const encajar = (lugar: string, animado: boolean, kMinima = 0) => {
      const l = porId.get(lugar);
      if (!l || !vista || !tam.ancho) return;
      // Si a esta escala el club se confunde con un vecino, el mapa se acerca hasta separarlos (de los que se pueden separar).
      const suyo = conjuntoDe.get(l.id);
      const vecino = Math.min(...lugares.filter((o) => conjuntoDe.get(o.id) !== suyo).map((o) => Math.hypot(o.x - l.x, o.y - l.y)));
      const separa = vecino > 0 && Number.isFinite(vecino) ? Math.min(K_MAX, (RADIO_GRUPO * 1.6) / vecino) : vista.k;
      const k = Math.max(vista.k, separa, Math.min(K_MAX, kMinima));
      const m = margenConTarjeta();
      // Si ya se ve entero (con su rótulo) y la tarjeta no lo tapa, el mapa no se mueve.
      const [px, py] = aPantalla(vista, tam, [l.x, l.y]);
      const aLaVista = dentro([MARGEN.izquierda, MARGEN.arriba, tam.ancho - MARGEN.derecha - 96, tam.alto - MARGEN.abajo], [px, py]);
      const t = tarjeta.current?.getBoundingClientRect();
      const s = sup.getBoundingClientRect();
      const tapado = t !== undefined && px + 120 > t.left - s.left && px - 24 < t.right - s.left && py + 24 > t.top - s.top && py - 24 < t.bottom - s.top;
      if (k === vista.k && aLaVista && !tapado) return;
      const destino = centrar([l.x, l.y], k, tam, m);
      // De una parada del recorrido a la siguiente hay más camino: el vuelo dura lo máximo que dura algo aquí.
      if (animado) animar(destino, [l.x, l.y], kMinima ? 400 : 320);
      else {
        vuelo = inercia = null;
        fijar(destino);
        pintar();
      }
    };

    // ── Tamaño ──────────────────────────────────────────────────────────────────────────────────────────────────────
    const deUrl = lugarDeUrl(new URLSearchParams(window.location.search), lugares);
    const anoUrl = lugares.some((l) => l.ruta && l.abre) ? anoDeUrl(new URLSearchParams(window.location.search)) : null;
    let primera = true;
    const medir = () => {
      const r = sup.getBoundingClientRect();
      const ancho = Math.round(r.width);
      const alto = Math.round(r.height);
      const d = Math.min(3, window.devicePixelRatio || 1);
      // Escondida por Next (display: none) mide cero: no se toca nada.
      if (!ancho || !alto || (ancho === tam.ancho && alto === tam.alto && d === dpr)) return;
      tam = { ancho, alto };
      dpr = d;
      cv.width = Math.round(ancho * d);
      cv.height = Math.round(alto * d);
      fijar(vista ? limitar(vista, tam) : inicio());
      kGrupos = 0;
      if (primera) {
        primera = false;
        // La URL manda al llegar: /mapa?lugar=barraca abre el mapa en Barraca. Al volver con «Atrás» a un mapa que ya tenía
        // ese club abierto, nada se mueve; y si se vuelve por un enlace sin club, la URL se pone al día con la tarjeta.
        // Va antes de pintar: /mapa?lugar=berghain se pinta ya en Berlín, sin pasar por la Ruta ni pedir su hoja.
        if (deUrl && deUrl.id !== abiertoAhora.current) {
          apertura.current = { foco: false, animado: false, kMinima: 0 };
          setAbierto(deUrl.id);
          encajar(deUrl.id, false);
        } else if (!deUrl && abiertoAhora.current) escribirUrl(abiertoAhora.current);
        // /mapa?ano=1984 abre el mapa en «año a año», en ese año.
        if (anoUrl !== null) setAno(anoUrl);
      }
      // Al cambiar de tamaño el lienzo se borra: se pinta ya, antes de que el navegador enseñe el hueco.
      cancelAnimationFrame(cuadro);
      fotograma(performance.now());
    };
    const vigia = new ResizeObserver(medir);
    vigia.observe(sup);

    // ── Las hojas del mapa ──────────────────────────────────────────────────────────────────────────────────────────
    // Primero, la hoja por la que se abre el mapa (la de la Ruta, casi siempre); el atlas (el mundo y las regiones) llega
    // después y trae el índice de las demás hojas de detalle, que se piden al acercarse a ellas.
    const superficieDe = (c: Caja) => (c[2] - c[0]) * (c[3] - c[1]);
    /** Cuándo falló cada fichero: sin red, no se vuelve a pedir en cada fotograma, sino pasados unos segundos. */
    const fallos = new Map<string, number>();
    let relojLento: ReturnType<typeof setTimeout> | undefined;
    let relojAtlas: ReturnType<typeof setTimeout> | undefined;
    let intentosAtlas = 0;
    const poner = (atlas: Atlas) => {
      const nuevas = atlas.hojas.map((h) => preparar(h, { mar: t.mar, saler: t.saler, ingles: idioma !== IDIOMA_ORIGINAL }));
      // De menos a más detalle; a igual detalle, la más grande debajo.
      dibujo = [...dibujo, ...nuevas].sort((a, b) => a.desde - b.desde || superficieDe(b.caja) - superficieDe(a.caja));
      puestos = null;
      clearTimeout(relojLento);
      setEstado("listo");
      pintar();
    };
    const pedirHoja = (url: string) => {
      if (pedidas.has(url) || performance.now() - (fallos.get(url) ?? -Infinity) < 5000) return;
      pedidas.add(url);
      pedirAtlas(url).then(
        (hoja) => {
          if (!vivo) return;
          if (url === URL_ATLAS) indice = hoja.detalle;
          poner(hoja);
          // Con el índice recién llegado: las hojas de donde se está (o de adonde se va, en pleno vuelo).
          if (url === URL_ATLAS && vista) pedirCercanas(vuelo?.fin ?? vista);
        },
        () => {
          // Se volverá a pedir cuando la vista pase por ella. Sin nada que enseñar todavía, se dice.
          pedidas.delete(url);
          fallos.set(url, performance.now());
          if (!vivo) return;
          if (!dibujo.length && !pedidas.size) {
            clearTimeout(relojLento);
            setEstado("fallo");
          }
          // El atlas hace falta para salir de la Ruta: si la hoja llegó y él no, se insiste sin esperar a un gesto
          // (a los 5, 15 y 45 segundos).
          if (url === URL_ATLAS && intentosAtlas < 3) {
            clearTimeout(relojAtlas);
            relojAtlas = setTimeout(() => vivo && pedirHoja(URL_ATLAS), 5000 * 3 ** intentosAtlas++);
          }
        },
      );
    };
    /**
     * Pide el atlas, si falta, y las hojas de detalle que tocan una vista cuando está a punto de llegar a su escala. Con
     * poco margen: al alejarse de la Ruta no se piden las hojas de alrededor, que desde tan lejos no se dibujarían.
     */
    function pedirCercanas(v: Vista) {
      if (!tam.ancho) return;
      pedirHoja(URL_ATLAS);
      const mx = (tam.ancho * 0.6) / v.k;
      const my = (tam.alto * 0.6) / v.k;
      const cerca: Caja = [v.x - mx, v.y - my, v.x + mx, v.y + my];
      for (const h of indice) if (v.k >= h.desde * 0.85 && seCruzan(h.caja, cerca)) pedirHoja(h.url);
    }

    const cargar = () => {
      fallos.clear();
      intentosAtlas = 0;
      clearTimeout(relojAtlas);
      if (!dibujo.length) {
        setEstado("cargando");
        setLento(false);
        clearTimeout(relojLento);
        relojLento = setTimeout(() => vivo && setLento(true), 700);
      }
      // La hoja de la Ruta no espera al índice: es por donde se abre el mapa, salvo que la URL lleve a un lugar de fuera
      // o que se vuelva a un mapa que se dejó mirando a otra parte.
      const destino = lugarDeUrl(new URLSearchParams(window.location.search), lugares);
      if (vista ? dentro(CAJA_RUTA, [vista.x, vista.y]) : !destino || destino.ruta) pedirHoja(URL_HOJA_RUTA);
      pedirHoja(URL_ATLAS);
    };
    cargar();
    // La fuente de respaldo (Arimo) puede llegar después del primer dibujo: los rótulos se vuelven a medir.
    document.fonts?.ready.then(() => {
      if (!vivo) return;
      anchos.clear();
      puestos = null;
      alPintarMarcas();
    });

    // ── Gestos ──────────────────────────────────────────────────────────────────────────────────────────────────────
    const punteros = new Map<number, Punto>();
    let gesto: { inicio: Punto; movido: boolean; rastro: { p: Punto; t: number }[] } | null = null;
    let pellizco: { d: number; c: Punto } | null = null;
    /** El clic que sigue a un arrastre no cuenta: ni abre un club ni cierra la tarjeta. */
    let arrastrado = false;
    /** La rueda amplía el mapa cuando ya se está usando; si no, desplaza la página como en cualquier otro sitio. */
    let activo = false;
    let toque: { t: number; p: Punto } | null = null;
    let avisos = 0;
    let relojPista: ReturnType<typeof setTimeout> | undefined;
    let relojArrastre: ReturnType<typeof setTimeout> | undefined;

    /** Olvida los punteros a medias: un botón que se soltó sin avisar (menú contextual, otra ventana) no deja el mapa pegado
     *  al cursor. Lo detecta el primer movimiento del ratón sin botón pulsado (alMover). */
    const soltarTodo = () => {
      punteros.clear();
      pellizco = null;
      gesto = null;
      delete sup.dataset.arrastra;
    };

    const local = (e: { clientX: number; clientY: number }): Punto => {
      const r = sup.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };
    const centroYDistancia = (): { c: Punto; d: number } => {
      const [a, b] = [...punteros.values()];
      return { c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], d: Math.hypot(a[0] - b[0], a[1] - b[1]) };
    };

    const alBajar = (e: PointerEvent) => {
      if (!vista || (e.pointerType === "mouse" && e.button !== 0)) return;
      // Un puntero primario nuevo empieza de cero: si quedara alguno colgado de un gesto anterior, este no sería un pellizco.
      if (e.isPrimary) {
        punteros.clear();
        pellizco = null;
      }
      punteros.set(e.pointerId, local(e));
      vuelo = inercia = null;
      activo = true;
      arrastrado = false;
      if (punteros.size === 1) gesto = { inicio: local(e), movido: false, rastro: [] };
      else if (punteros.size === 2) {
        pellizco = centroYDistancia();
        if (gesto) gesto.movido = true;
        for (const p of punteros.keys()) sup.setPointerCapture(p);
      }
    };

    const alMover = (e: PointerEvent) => {
      const antes = punteros.get(e.pointerId);
      if (!antes || !vista) return;
      if (e.pointerType === "mouse" && e.buttons === 0) return soltarTodo();
      const p = local(e);
      punteros.set(e.pointerId, p);
      if (punteros.size === 1 && gesto) {
        if (!gesto.movido) {
          if (Math.hypot(p[0] - gesto.inicio[0], p[1] - gesto.inicio[1]) < (e.pointerType === "mouse" ? 4 : 8)) return;
          gesto.movido = true;
          sup.setPointerCapture(e.pointerId);
          sup.dataset.arrastra = "";
        }
        fijar(limitar({ k: vista.k, x: vista.x - (p[0] - antes[0]) / vista.k, y: vista.y - (p[1] - antes[1]) / vista.k }, tam));
        gesto.rastro.push({ p, t: e.timeStamp });
        if (gesto.rastro.length > 6) gesto.rastro.shift();
        pintar();
      } else if (punteros.size === 2 && pellizco) {
        const ahora = centroYDistancia();
        // Primero el desplazamiento del centro del pellizco; después la escala, alrededor de ese centro.
        const movida = { k: vista.k, x: vista.x - (ahora.c[0] - pellizco.c[0]) / vista.k, y: vista.y - (ahora.c[1] - pellizco.c[1]) / vista.k };
        fijar(escalar(movida, tam, ahora.c, vista.k * (ahora.d / Math.max(1, pellizco.d))));
        pellizco = ahora;
        pintar();
      }
    };

    const alSoltar = (e: PointerEvent) => {
      if (!punteros.delete(e.pointerId)) return;
      if (punteros.size === 1) {
        // Queda un dedo: sigue arrastrando desde donde está, sin salto.
        pellizco = null;
        gesto = { inicio: [...punteros.values()][0], movido: true, rastro: [] };
        return;
      }
      if (punteros.size > 1) {
        pellizco = centroYDistancia();
        return;
      }
      pellizco = null;
      delete sup.dataset.arrastra;
      if (gesto?.movido) {
        // El clic que el ratón manda al soltar llega enseguida; si no llega (un arrastre con el dedo no lo manda), la marca se olvida.
        arrastrado = true;
        clearTimeout(relojArrastre);
        relojArrastre = setTimeout(() => (arrastrado = false), 60);
        const [a, b] = [gesto.rastro[0], gesto.rastro.at(-1)];
        // Con impulso, el mapa sigue un poco y se frena solo.
        if (a && b && b.t - a.t > 16 && e.timeStamp - b.t < 80 && !sinMovimiento.matches && e.type === "pointerup") {
          const vx = (b.p[0] - a.p[0]) / (b.t - a.t);
          const vy = (b.p[1] - a.p[1]) / (b.t - a.t);
          if (Math.hypot(vx, vy) > 0.25) {
            inercia = { vx, vy, t: performance.now(), fin: performance.now() + 400 };
            pintar();
          }
        }
      }
      gesto = null;
    };

    const anularClic = (e: MouseEvent) => {
      // detail 0: el «clic» del teclado o de un lector de pantalla, que nunca es el final de un arrastre.
      if (!arrastrado || e.detail === 0) return;
      arrastrado = false;
      e.stopPropagation();
      e.preventDefault();
    };

    const alPulsar = (e: MouseEvent) => {
      if (!vista || (e.target as Element).closest(".marca")) return;
      const p = local(e);
      // Doble toque (o doble clic) sobre el dibujo: se acerca a ese punto.
      if (toque && e.timeStamp - toque.t < 320 && Math.hypot(p[0] - toque.p[0], p[1] - toque.p[1]) < 28) {
        toque = null;
        animar(escalar(vista, tam, p, vista.k * 2), aMapa(vista, tam, p));
        return;
      }
      toque = { t: e.timeStamp, p };
      if (abiertoAhora.current) {
        setAbierto(null);
        setEnRecorrido(false);
        escribirUrl(null);
      }
    };

    const alRodar = (e: WheelEvent) => {
      if (!vista) return;
      if (!(e.ctrlKey || e.metaKey || activo)) {
        // Rueda sobre un mapa que no se está usando: la página se desplaza y, las dos primeras veces, se dice cómo ampliar.
        // Mientras la pista se ve, la misma tanda de rueda solo la mantiene: no cuenta como otra vez.
        const viendose = relojPista !== undefined;
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || (!viendose && avisos >= 2)) return;
        if (!viendose) {
          avisos++;
          setPista({ texto: /Mac|iP(hone|ad|od)/.test(navigator.platform) ? t.ruedaMac : t.rueda, visible: true });
        }
        clearTimeout(relojPista);
        relojPista = setTimeout(() => {
          relojPista = undefined;
          setPista((p) => ({ ...p, visible: false }));
        }, 1800);
        return;
      }
      e.preventDefault();
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? tam.alto : 1);
      const p = local(e);
      // Con Ctrl llega el pellizco del panel táctil: pasos pequeños, más sensibles. Una rueda de ratón da saltos: se suavizan.
      const salto = !e.ctrlKey && e.deltaMode === 0 && Math.abs(dy) >= 50 && Number.isInteger(dy);
      const desde = vuelo ? vuelo.k1 : vista.k;
      const destino = escalar(vista, tam, p, desde * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.002)));
      if (salto) animar(destino, aMapa(vista, tam, p), 160);
      else {
        vuelo = inercia = null;
        fijar(destino);
        pintar();
      }
    };

    // Safari de escritorio no manda el pellizco del panel táctil como rueda, sino como «gesture*» (en iOS ya llega por punteros).
    let kGesto = 0;
    const alGesto = (ev: Event) => {
      const e = ev as Event & { scale?: number; clientX: number; clientY: number };
      if (punteros.size || !vista) return;
      e.preventDefault();
      if (e.type === "gesturestart") kGesto = vista.k;
      else if (e.type === "gesturechange" && kGesto) {
        vuelo = inercia = null;
        fijar(escalar(vista, tam, local(e), kGesto * (e.scale ?? 1)));
        pintar();
      } else kGesto = 0;
    };

    const alSalir = (e: PointerEvent) => {
      if (e.pointerType === "mouse") activo = false;
    };

    sup.addEventListener("pointerdown", alBajar);
    sup.addEventListener("pointermove", alMover);
    // Soltar se escucha en la ventana: un puntero que sale del mapa antes de empezar a arrastrar se suelta fuera de él.
    window.addEventListener("pointerup", alSoltar);
    window.addEventListener("pointercancel", alSoltar);
    sup.addEventListener("pointerleave", alSalir);
    // Por si un navegador antiguo desplazara la capa de marcas o el mapa para enseñar una marca enfocada (overflow: clip lo impide).
    const capa = sup.querySelector<HTMLElement>(".mapa-marcas");
    const recolocar = (e: Event) => (e.currentTarget as HTMLElement).scrollTo(0, 0);
    for (const el of [capa, sup.parentElement]) el?.addEventListener("scroll", recolocar);
    sup.addEventListener("click", anularClic, true);
    sup.addEventListener("click", alPulsar);
    sup.addEventListener("wheel", alRodar, { passive: false });
    for (const tipo of ["gesturestart", "gesturechange", "gestureend"]) sup.addEventListener(tipo, alGesto);

    // ── Lo que usa el componente ────────────────────────────────────────────────────────────────────────────────────
    function alPintarMarcas() {
      for (const g of actuales) {
        const r = marcas.current.get(clave(g))?.querySelector<HTMLElement>(".marca-rotulo");
        if (r) medidas.set(clave(g), { ancho: r.offsetWidth, alto: r.offsetHeight });
      }
      lados();
      situar();
      if (focoPendiente) {
        const g = actuales.find((x) => x.ids.includes(focoPendiente!));
        focoPendiente = null;
        if (g) marcas.current.get(clave(g))?.focus({ preventScroll: true });
      }
      pintar();
    }

    motor.current = {
      elegir(g) {
        if (!vista) return;
        const partes = [...new Set(g.ids.map((i) => conjuntoDe.get(i)).filter((c): c is Grupo => c !== undefined))];
        // Un club, o varios que no se separan ni de cerca: se abre su tarjeta.
        if (partes.length <= 1) {
          const actual = abiertoAhora.current;
          // La misma tarjeta ya abierta: solo se vuelve a traer el club a la vista.
          if (actual && g.ids.includes(actual)) return encajar(actual, true);
          // (En pleno recorrido, pulsar otro club de la Ruta es saltar a esa parada: el recorrido sigue desde él.
          // Un lugar que no es de la Ruta lo termina.)
          const elegido = g.ids.find((i) => deLaRuta.has(i)) ?? g.ids[0];
          if (!deLaRuta.has(elegido)) setEnRecorrido(false);
          apertura.current = { foco: true, animado: true, kMinima: 0 };
          setAbierto(elegido);
          escribirUrl(elegido);
          return;
        }
        // Varios lugares que de cerca son marcas distintas: el mapa se acerca lo justo para separarlos, pero nunca más
        // de lo que deja verlos a todos (desde el mundo, el grupo de España se abre en España, no entre dos clubes vecinos).
        const caja = cajaDe(partes.map((p): Punto => [p.x, p.y]));
        const caben = encuadrar(caja, tam, MARGEN);
        const k = Math.max(vista.k * 1.5, Math.min(escalaQueSepara(partes), caben.k));
        animar(k > caben.k ? centrar([g.x, g.y], k, tam) : centrar([(caja[0] + caja[2]) / 2, (caja[1] + caja[3]) / 2], k, tam, MARGEN), [g.x, g.y], 320);
      },
      encajar,
      ampliar(factor) {
        if (!vista) return;
        const centro: Punto = [tam.ancho / 2, tam.alto / 2];
        animar(escalar(vista, tam, centro, (vuelo ? vuelo.k1 : vista.k) * factor), aMapa(vista, tam, centro), 220);
      },
      mover(dx, dy) {
        if (!vista) return;
        const destino = limitar({ k: vista.k, x: vista.x + dx / vista.k, y: vista.y + dy / vista.k }, tam);
        animar(destino, [destino.x, destino.y], 180);
      },
      restablecer() {
        const destino = inicio();
        animar(destino, [destino.x, destino.y], 360);
      },
      irA(caja, animado = true, arriba = MARGEN.arriba) {
        if (!vista) return;
        // Sin caja, todo: los lugares que haya, con el aire de siempre. La Ruta es la vista de partida, y cabe en lo que
        // deje libre la tarjeta o el panel de «año a año» (en el móvil ocupan toda la base del mapa). `arriba`: en «año a
        // año» se deja sitio a su mando, que en el móvil taparía al club más al norte.
        const margen = margenConTarjeta();
        const destino = caja === NUCLEO ? inicio({ ...margen, arriba: Math.max(margen.arriba, arriba) }) : encuadrar(caja ?? cajaDe(lugares.map((l): Punto => [l.x, l.y])), tam, MARGEN, 64);
        if (animado) animar(destino, [destino.x, destino.y], 400);
        else {
          vuelo = inercia = null;
          fijar(destino);
          pintar();
        }
      },
      traer(g) {
        if (!vista || punteros.size) return;
        const [px, py] = aPantalla(vista, tam, [g.x, g.y]);
        if (px < 24 || py < 24 || px > tam.ancho - 24 || py > tam.alto - 24) {
          const destino = centrar([g.x, g.y], vista.k, tam);
          animar(destino, [g.x, g.y], 220);
        }
      },
      alPintarMarcas,
      cargar,
    };

    return () => {
      vivo = false;
      motor.current = null;
      vigia.disconnect();
      cancelAnimationFrame(cuadro);
      clearTimeout(relojPista);
      clearTimeout(relojArrastre);
      clearTimeout(relojLento);
      clearTimeout(relojAtlas);
      // Al volver a la página (Next la esconde, no la desmonta), la pista de la rueda no sigue ahí.
      setPista((p) => (p.visible ? { ...p, visible: false } : p));
      for (const el of [capa, sup.parentElement]) el?.removeEventListener("scroll", recolocar);
      sup.removeEventListener("pointerdown", alBajar);
      sup.removeEventListener("pointermove", alMover);
      window.removeEventListener("pointerup", alSoltar);
      window.removeEventListener("pointercancel", alSoltar);
      sup.removeEventListener("pointerleave", alSalir);
      sup.removeEventListener("click", anularClic, true);
      sup.removeEventListener("click", alPulsar);
      sup.removeEventListener("wheel", alRodar);
      for (const tipo of ["gesturestart", "gesturechange", "gestureend"]) sup.removeEventListener(tipo, alGesto);
      delete sup.dataset.arrastra;
    };
  }, [lugares, fijos, idioma, t.mar, t.saler, t.rueda, t.ruedaMac]);

  // Las marcas recién pintadas se miden (para elegir el lado de cada rótulo) y se ponen en su sitio antes de verse.
  useLayoutEffect(() => {
    motor.current?.alPintarMarcas();
  }, [grupos]);

  useLayoutEffect(() => {
    abiertoAhora.current = abierto;
    if (!abierto) return;
    const { foco, animado, kMinima } = apertura.current;
    apertura.current = { foco: false, animado: false, kMinima: 0 };
    motor.current?.encajar(abierto, animado, kMinima);
    // El foco, al enlace de la ficha: con el teclado, otro Intro la abre (y el lector de pantalla dice antes el nombre del club).
    if (foco) (tarjeta.current?.querySelector<HTMLElement>("a") ?? tarjeta.current)?.focus({ preventScroll: true });
  }, [abierto]);

  // Al entrar en «año a año», la Ruta se encuadra en lo que deja libre su panel, que ya está pintado. Con su botón, el
  // mapa vuela hasta allí; si se llega por la URL (/mapa?ano=1984), se coloca sin moverse.
  const enAnos = ano !== null;
  useLayoutEffect(() => {
    if (!enAnos) return;
    motor.current?.irA(NUCLEO, anosPorGesto.current, SITIO_DEL_MANDO);
    anosPorGesto.current = false;
  }, [enAnos]);

  // El año pasa a la URL cuando el deslizador se suelta (o con cada tecla), no en cada paso del arrastre: los
  // navegadores frenan, y Safari rechaza, las escrituras de URL muy seguidas, y la URL se quedaba en un año atrasado.
  useEffect(() => {
    const el = deslizador.current;
    if (!enAnos || !el) return;
    const alSoltar = () => escribirUrl(Number(el.value), PARAMETRO_ANO);
    el.addEventListener("change", alSoltar);
    return () => el.removeEventListener("change", alSoltar);
  }, [enAnos]);

  const nombres = new Map(lugares.map((l) => [l.id, l]));
  const conjuntoDe = new Map(fijos.flatMap((c) => c.ids.map((i) => [i, c] as const)));
  /** Lo que enseña la tarjeta: el club abierto y, si los hay, los que comparten marca con él porque no se separan. */
  const abiertos = (abierto ? (conjuntoDe.get(abierto)?.ids ?? []) : []).map((i) => nombres.get(i)).filter((l): l is LugarMapa => l !== undefined);

  const cerrar = (devolverFoco: boolean) => {
    const g = grupos.find((x) => abierto !== null && x.ids.includes(abierto));
    setAbierto(null);
    setEnRecorrido(false);
    escribirUrl(null);
    if (devolverFoco && g) marcas.current.get(clave(g))?.focus({ preventScroll: true });
  };

  // El recorrido. La parada actual sale del club abierto: si en pleno recorrido se pulsa otro club, se sigue desde él.
  const paso = enRecorrido && abierto ? etapas.findIndex((c) => c.ids.includes(abierto)) : -1;
  const irAParada = (n: number) => {
    const parada = etapas[n];
    if (!parada) return;
    apertura.current = { foco: false, animado: true, kMinima: K_RECORRIDO };
    setEnRecorrido(true);
    setAbierto(parada.ids[0]);
    escribirUrl(parada.ids[0]);
  };
  // Al empezar, el foco pasa al botón «siguiente»: con el teclado, el recorrido sigue con otro Intro.
  const empezar = () => {
    irAParada(0);
    requestAnimationFrame(() => siguiente.current?.focus({ preventScroll: true }));
  };
  // Al salir con su botón, el foco vuelve al de empezar (ese botón desaparece con el recorrido).
  const salir = () => {
    cerrar(false);
    requestAnimationFrame(() => comienzo.current?.focus({ preventScroll: true }));
  };
  const nombreDe = (n: number) => (etapas[n]?.ids ?? []).map((i) => nombres.get(i)?.rotulo).filter(Boolean).join(", ");

  // Ir a una zona deja atrás la tarjeta abierta (y el recorrido): su lugar puede quedar a medio mundo de allí.
  const irAZona = (z: ZonaMapa) => {
    if (abierto) cerrar(false);
    // «Año a año» es de la Ruta: irse a otra zona lo deja.
    if (ano !== null && z.id !== "ruta") salirDeAnos(false);
    motor.current?.irA(z.id === "ruta" ? NUCLEO : z.caja, true, ano !== null ? SITIO_DEL_MANDO : undefined);
  };

  // «La Ruta año a año». Empezar lleva el mapa a la Ruta y deja el foco en el deslizador; salir lo devuelve a su botón.
  // Entrar y salir escriben la URL en el acto; al mover el deslizador, la escribe el efecto de más abajo cuando se suelta.
  const empezarAnos = () => {
    if (abierto) cerrar(false);
    anosPorGesto.current = true;
    setAno(ANOS_RUTA[0]);
    escribirUrl(ANOS_RUTA[0], PARAMETRO_ANO);
    requestAnimationFrame(() => deslizador.current?.focus({ preventScroll: true }));
  };
  function salirDeAnos(devolverFoco: boolean) {
    setAno(null);
    escribirUrl(null, PARAMETRO_ANO);
    if (devolverFoco) requestAnimationFrame(() => botonAnos.current?.focus({ preventScroll: true }));
  }
  // «Abrió en 1984», «Abrió entre 1985 y 1988; cerró entre 1996 y 1999»: lo que la ficha dice, con su duda si la hay.
  const fecha = (h: Horquilla, en: string, entre: string) => (h[0] === h[1] ? `${en} ${h[0]}` : `${entre} ${h[0]} ${t.anos.y} ${h[1]}`);
  const periodo = (l: LugarMapa) => (l.abre ? [fecha(l.abre, t.anos.abrioEn, t.anos.abrioEntre), ...(l.cierra ? [fecha(l.cierra, t.anos.cerroEn, t.anos.cerroEntre)] : [])].join("; ") : null);
  const enMinuscula = (texto: string) => texto.charAt(0).toLocaleLowerCase(idioma) + texto.slice(1);
  const eseAno =
    ano === null
      ? null
      : {
          abiertos: conFechas.filter((l) => estadoEn(l, ano) === "abierto"),
          dudosos: conFechas.filter((l) => estadoEn(l, ano) === "dudoso"),
          hechos: hechos.filter((h) => h.ano === ano),
        };

  const alTeclear = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    if (abierto) {
      e.preventDefault();
      cerrar(true);
    } else if (ano !== null) {
      e.preventDefault();
      salirDeAnos(true);
    }
  };

  // Con el foco en el mapa o en un club: las flechas lo mueven; más y menos, lo amplían y lo reducen; el cero, lo recoloca.
  const alTeclearMapa = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const paso = 96;
    const m = motor.current;
    const accion: Record<string, (() => void) | undefined> = {
      ArrowLeft: () => m?.mover(-paso, 0),
      ArrowRight: () => m?.mover(paso, 0),
      ArrowUp: () => m?.mover(0, -paso),
      ArrowDown: () => m?.mover(0, paso),
      "+": () => m?.ampliar(1.6),
      "=": () => m?.ampliar(1.6),
      "-": () => m?.ampliar(1 / 1.6),
      "0": () => m?.restablecer(),
    };
    const hacer = accion[e.key];
    if (!hacer) return;
    e.preventDefault();
    hacer();
  };

  const langSitio = idioma === IDIOMA_ORIGINAL ? undefined : IDIOMA_ORIGINAL;

  return (
    <div className="mapa-bloque" onKeyDown={alTeclear}>
      {zonas.length > 1 && (
        <div className="mapa-zonas" role="group" aria-label={t.irA}>
          <span className="etiqueta" aria-hidden="true">{t.irA}</span>
          {zonas.map((z) => (
            <button key={z.id} type="button" onClick={() => irAZona(z)}>
              {z.nombre}
            </button>
          ))}
        </div>
      )}
      <div className="mapa">
        <div ref={superficie} className="mapa-superficie" tabIndex={0} role="group" aria-label={t.region} aria-describedby={`${id}-ayuda`} onKeyDown={alTeclearMapa}>
          <canvas ref={lienzo} aria-hidden="true" />
          <div className="mapa-marcas">
            {grupos.map((g) => {
              const k = clave(g);
              const miembros = g.ids.map((i) => nombres.get(i)).filter((l): l is LugarMapa => l !== undefined);
              const [uno] = miembros;
              const varios = miembros.length > 1;
              // Un grupo se deshace acercando el mapa, salvo que sus clubes estén pared con pared: entonces abre la tarjeta de todos.
              const grupo = new Set(g.ids.map((i) => conjuntoDe.get(i))).size > 1;
              const nombresJuntos = miembros.map((l) => l.rotulo).join(", ");
              // Un grupo apila sus nombres en la misma caja, como en los vídeos: hasta tres, o dos y cuántos más.
              const lineas = miembros.length > 3 ? [...miembros.slice(0, 2).map((l) => l.rotulo), `+${miembros.length - 2}`] : miembros.map((l) => l.rotulo);
              // En «año a año»: lo que ese año aún no había abierto (o no tiene fechas) se apaga; lo dudoso va a trazos.
              const estados = ano === null ? [] : miembros.map((l) => (l.ruta ? estadoEn(l, ano) : "sin"));
              const epoca = ano === null || estados.includes("abierto") ? undefined : estados.includes("dudoso") ? "dudoso" : "apagado";
              return (
                <button
                  key={k}
                  ref={(el) => {
                    if (el) marcas.current.set(k, el);
                    return () => {
                      marcas.current.delete(k);
                    };
                  }}
                  type="button"
                  className="marca"
                  data-n={varios ? miembros.length : undefined}
                  data-aproximado={!varios && uno.aproximado ? "" : undefined}
                  data-abierto={abierto !== null && g.ids.includes(abierto) ? "" : undefined}
                  data-epoca={epoca}
                  aria-label={`${grupo ? `${nombresJuntos}. ${t.acercar}` : `${nombresJuntos}. ${uno.sitio}`}${epoca === "dudoso" ? `. ${t.anos.dudosos}` : ""}`}
                  aria-haspopup={grupo ? undefined : "dialog"}
                  aria-expanded={grupo ? undefined : abierto !== null && g.ids.includes(abierto)}
                  onClick={() => motor.current?.elegir(g)}
                  onFocus={(e) => e.currentTarget.matches(":focus-visible") && motor.current?.traer(g)}
                >
                  <span className="marca-punto" aria-hidden="true">{varios ? miembros.length : null}</span>
                  <span className="marca-rotulo" aria-hidden="true">
                    {lineas.map((l) => (
                      <span key={l}>{l}</span>
                    ))}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
        <p id={`${id}-ayuda`} className="sr-only">{t.ayuda}</p>

        {ano !== null ? (
          // «Año a año»: el año, el deslizador (con el teclado, las flechas) y salir.
          <div className="mapa-recorrido" role="group" aria-label={t.anos.grupo}>
            <p className="etiqueta" aria-hidden="true">{ano}</p>
            <input ref={deslizador} type="range" min={ANOS_RUTA[0]} max={ANOS_RUTA[1]} step={1} value={ano} aria-label={t.anos.ano} onChange={(e) => setAno(Number(e.target.value))} />
            <button type="button" aria-label={t.anos.salir} title={t.anos.salir} onClick={() => salirDeAnos(true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
            </button>
          </div>
        ) : (etapas.length > 1 || conFechas.length > 0) && (
          <div className="mapa-recorrido" role="group" aria-label={paso < 0 ? t.grupoRuta : t.recorrido}>
            {paso < 0 ? (
              <>
                {etapas.length > 1 && (
                  <button ref={comienzo} type="button" data-texto="" onClick={empezar}>
                    {t.recorrer}
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14m-6-6 6 6 6-6" /></svg>
                  </button>
                )}
                {conFechas.length > 0 && (
                  <button ref={botonAnos} type="button" data-texto="" onClick={empezarAnos}>
                    {t.anos.boton}
                  </button>
                )}
              </>
            ) : (
              <>
                <button type="button" aria-label={t.anterior} title={t.anterior} aria-disabled={paso === 0 || undefined} onClick={() => irAParada(paso - 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 6l-6 6 6 6" /></svg>
                </button>
                {/* aria-live: al cambiar de parada, el lector de pantalla dice el club y por cuál va. */}
                <p className="etiqueta" aria-live="polite" aria-atomic="true">
                  <span className="sr-only">{nombreDe(paso)}, </span>
                  {paso + 1} {t.de} {etapas.length}
                </p>
                <button ref={siguiente} type="button" aria-label={t.siguiente} title={t.siguiente} aria-disabled={paso === etapas.length - 1 || undefined} onClick={() => irAParada(paso + 1)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M9 6l6 6-6 6" /></svg>
                </button>
                <button type="button" aria-label={t.salir} title={t.salir} onClick={salir}>
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
                </button>
              </>
            )}
          </div>
        )}

        <div className="mapa-botones">
          <button type="button" aria-label={t.ampliar} title={t.ampliar} aria-disabled={tope === "max" || undefined} onClick={() => motor.current?.ampliar(2)}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" /></svg>
          </button>
          <button type="button" aria-label={t.reducir} title={t.reducir} aria-disabled={tope === "min" || undefined} onClick={() => motor.current?.ampliar(0.5)}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14" /></svg>
          </button>
          <button type="button" aria-label={t.restablecer} title={t.restablecer} onClick={() => motor.current?.restablecer()}>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          </button>
        </div>

        {estado === "cargando" && lento && <p className="mapa-aviso etiqueta" role="status">{t.cargando}</p>}
        {estado === "fallo" && (
          <div className="mapa-aviso" role="alert">
            <p className="text-sm text-gris">{t.fallo}</p>
            <button type="button" className="boton-secundario mt-4" onClick={() => motor.current?.cargar()}>{t.reintentar}</button>
          </div>
        )}
        <p className="mapa-pista" data-visible={pista.visible ? "" : undefined} aria-hidden="true">{pista.texto}</p>

        {abiertos.length === 0 && eseAno && (
          // «Año a año», sin ningún lugar abierto: qué había abierto ya ese año y qué cuentan de él las fichas.
          <div ref={tarjeta} className="mapa-tarjeta" data-ano="" role="region" aria-label={`${t.anos.grupo}: ${ano}`} tabIndex={0}>
            <div aria-live="polite" aria-atomic="true">
              <h2 className="titular text-lg">{ano}</h2>
              <p className="etiqueta mt-1.5 leading-normal">{eseAno.abiertos.length ? `${t.anos.abiertos}: ${eseAno.abiertos.map((l) => l.rotulo).join(", ")}` : t.anos.ninguno}</p>
              {eseAno.dudosos.length > 0 && (
                <p className="etiqueta mt-1.5 leading-normal">
                  {t.anos.dudosos}: {eseAno.dudosos.map((l) => `${l.rotulo} (${enMinuscula(periodo(l) ?? "")})`).join(", ")}
                </p>
              )}
            </div>
            {eseAno.hechos.length > 0 && (
              <>
                <h3 className="etiqueta mt-4">{t.anos.hechos}</h3>
                <ul className="text-sm">
                  {eseAno.hechos.map((h) => (
                    <li key={`${h.id}-${h.texto}`} className="pt-3">
                      <Link href={ruta(idioma, `/videos/${h.id}`)} transitionTypes={A_FICHA} lang={h.lang} className="enlace">
                        {h.nombre && <strong>{h.nombre}. </strong>}
                        {h.texto}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {abiertos.length > 0 && (
          <div
            ref={tarjeta}
            key={abiertos[0].id}
            className="mapa-tarjeta"
            data-uno={abiertos.length === 1 && abiertos[0].videos.length === 1 ? "" : undefined}
            role="dialog"
            aria-labelledby={`${id}-lugar`}
            tabIndex={-1}
          >
            {abiertos.map((l, n) => (
              <section key={l.id} className="mapa-club">
                <div className="mapa-tarjeta-cabeza">
                  <div className="min-w-0">
                    <h2 id={n === 0 ? `${id}-lugar` : undefined} className="titular text-lg">{l.rotulo}</h2>
                    <p className="etiqueta mt-1.5 leading-normal">
                      <span lang={langSitio}>{l.sitio}</span>
                      {l.aproximado && ` · ${t.aproximado}`}
                    </p>
                    {periodo(l) && <p className="etiqueta mt-1.5 leading-normal">{periodo(l)}</p>}
                  </div>
                  {n === 0 && (
                    <button type="button" className="mapa-cerrar" aria-label={t.cerrar} title={t.cerrar} onClick={() => cerrar(true)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                  )}
                </div>
                <ul>
                  {l.videos.map((v) => (
                    <li key={v.id}>
                      <Link href={ruta(idioma, `/videos/${v.id}`)} transitionTypes={A_FICHA} className="mapa-video" lang={v.lang}>
                        {/* La miniatura se convierte en la portada de la ficha (transiciones.ts): en esta página nadie más lleva su nombre. */}
                        <ViewTransition name={portada(v.id)} share={COMPARTE} default="none">
                          <span className="mapa-miniatura">
                            <Image src={`/portadas/${v.id}.webp`} alt="" width={720} height={1280} sizes="72px" quality={70} />
                          </span>
                        </ViewTransition>
                        <span className="mapa-video-texto">
                          <span className="mapa-video-titulo">{v.titulo}</span>
                          <span className="boton" lang={v.lang ? idioma : undefined}>
                            {t.verFicha}
                            <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>

      <div className="mapa-leyenda etiqueta">
        <span className="mapa-escala" aria-hidden="true">
          <span ref={barra} />
          <span ref={distancia} />
        </span>
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="enlace">{t.atribucion}</a>
      </div>
    </div>
  );
}
