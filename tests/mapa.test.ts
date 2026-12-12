import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enElMapa, lugaresDelMapa, todosLosVideos, videosDeLaRuta, videosPublicados } from "../src/lib/content";
import {
  type LugarMapa,
  type MapaBase,
  CAJA_BASE,
  CAJA_MINIMAPA,
  CLASES_VIA,
  ENCUADRE,
  K_MAX,
  K_RECORRIDO,
  PARAMETRO_LUGAR,
  URL_MAPA_BASE,
  URL_MINIMAPA,
  aMapa,
  aPantalla,
  agrupar,
  cajaDe,
  centrar,
  cercanos,
  codificar,
  colocarRotulos,
  conjuntos,
  dentro,
  descodificar,
  encuadrar,
  esMapaBase,
  escalaQueSepara,
  escalar,
  kMinima,
  limitar,
  lugarDeUrl,
  paradas,
  pasoRedondo,
  proyectar,
} from "../src/lib/mapa";
import { escalaGrafica, preparar } from "../src/lib/mapa-dibujo";

const movil = { ancho: 390, alto: 560 };
const ancho = { ancho: 1320, alto: 600 };

describe("proyección", () => {
  it("el norte queda arriba, el este a la derecha y las distancias salen en km", () => {
    const actv = proyectar(39.473, -0.3251);
    const barraca = proyectar(39.25492, -0.26663);
    expect(actv[1]).toBeLessThan(barraca[1]);
    expect(actv[0]).toBeLessThan(barraca[0]);
    // De ACTV a Barraca hay unos 24,7 km en línea recta.
    expect(Math.hypot(actv[0] - barraca[0], actv[1] - barraca[1])).toBeGreaterThan(24.2);
    expect(Math.hypot(actv[0] - barraca[0], actv[1] - barraca[1])).toBeLessThan(25.2);
    // Chocolate, a medio kilómetro de Barraca (519 m medidos sobre el mapa).
    const chocolate = proyectar(39.25193, -0.27126);
    expect(Math.hypot(chocolate[0] - barraca[0], chocolate[1] - barraca[1])).toBeCloseTo(0.52, 1);
  });
  it("el encuadre es una caja con el norte arriba", () => {
    expect(CAJA_BASE[0]).toBeLessThan(CAJA_BASE[2]);
    expect(CAJA_BASE[1]).toBeLessThan(CAJA_BASE[3]);
    expect(dentro(CAJA_BASE, proyectar((ENCUADRE.norte + ENCUADRE.sur) / 2, (ENCUADRE.este + ENCUADRE.oeste) / 2))).toBe(true);
    expect(dentro(CAJA_BASE, proyectar(41.38, 2.17))).toBe(false);
  });
});

describe("formato del mapa base", () => {
  it("una línea va y vuelve con menos de 5 m de error", () => {
    const linea: [number, number][] = [[-12.3456, 4.321], [-12.3, 4.4], [0, 0], [33.3333, -71.0001]];
    const vuelta = descodificar(codificar(linea));
    linea.forEach(([x, y], i) => {
      expect(Math.abs(vuelta[i * 2] - x)).toBeLessThan(0.005);
      expect(Math.abs(vuelta[i * 2 + 1] - y)).toBeLessThan(0.005);
    });
  });
  it("dos puntos seguidos en el mismo paso son uno", () => {
    expect(codificar([[1, 1], [1.001, 1.001], [2, 2]])).toHaveLength(4);
  });

  const bruto = readFileSync(`public${URL_MAPA_BASE}`);
  const base: unknown = JSON.parse(bruto.toString("utf8"));
  it("el mapa base publicado tiene el formato que espera el navegador y no pesa de más", () => {
    expect(esMapaBase(base)).toBe(true);
    expect(bruto.length).toBeLessThan(400 * 1024);
  });
  it("lo que no es un mapa base se rechaza", () => {
    const b = base as MapaBase;
    expect(esMapaBase(null)).toBe(false);
    expect(esMapaBase([])).toBe(false);
    expect(esMapaBase({ ...b, v: 2 })).toBe(false);
    expect(esMapaBase({ ...b, costa: [[1, 2, "3", 4]] })).toBe(false);
    expect(esMapaBase({ ...b, costa: [[1, 2, 3]] })).toBe(false);
    expect(esMapaBase({ ...b, vias: b.vias.slice(1) })).toBe(false);
    expect(esMapaBase({ ...b, lugares: [[0, 0, 7, 1]] })).toBe(false);
  });
  it("lleva la costa, la Albufera, la CV-500, las cuatro clases de vía y València", () => {
    const b = base as MapaBase;
    expect(b.mar.length).toBeGreaterThan(0);
    expect(b.agua.length).toBeGreaterThan(0);
    expect(b.saler.length).toBeGreaterThan(0);
    expect(b.vias).toHaveLength(CLASES_VIA);
    for (const clase of b.vias) expect(clase.length).toBeGreaterThan(0);
    const valencia = b.lugares.find((l) => l[2] === "València");
    expect(valencia?.[3]).toBe(0);
    // Los nombres en dos lenguas se quedan con la primera: Castelló no se pierde por largo.
    expect(b.lugares.find((l) => l[2] === "Castelló de la Plana")?.[3]).toBe(0);
    expect(b.lugares.filter((l) => l[2].includes(" / "))).toEqual([]);
    // Las poblaciones caen dentro del encuadre.
    for (const [x, y] of b.lugares) expect(dentro(CAJA_BASE, [x * 0.005, y * 0.005])).toBe(true);
  });
});

describe("dibujo", () => {
  const base = JSON.parse(readFileSync(`public${URL_MAPA_BASE}`, "utf8")) as MapaBase;
  const dibujo = preparar(base, { mar: "Mar\nMediterráneo", saler: "Carretera de El Saler" });

  it("prepara las líneas en trozos con su caja y no pierde ninguna capa", () => {
    for (const capa of [dibujo.costa, dibujo.orilla, dibujo.saler, ...dibujo.vias]) {
      expect(capa.length).toBeGreaterThan(0);
      for (const t of capa.slice(0, 50)) {
        expect(t.pts.length).toBeGreaterThanOrEqual(4);
        for (let i = 0; i < t.pts.length; i += 2) {
          expect(t.pts[i]).toBeGreaterThanOrEqual(t.caja[0] - 1e-3);
          expect(t.pts[i]).toBeLessThanOrEqual(t.caja[2] + 1e-3);
          expect(t.pts[i + 1]).toBeGreaterThanOrEqual(t.caja[1] - 1e-3);
          expect(t.pts[i + 1]).toBeLessThanOrEqual(t.caja[3] + 1e-3);
        }
      }
    }
    expect(dibujo.mar.length).toBe(base.mar.length);
  });
  it("rotula la CV-500 sobre la carretera, la Albufera, el mar y València", () => {
    const escudos = dibujo.rotulos.filter((r) => r.estilo === "via");
    expect(escudos.map((r) => r.texto)).toEqual(["CV-500", "CV-500", "CV-500"]);
    // Cada escudo cae encima de la carretera (a menos de 50 m de alguno de sus puntos).
    const carretera = base.saler.flatMap((l) => [...descodificar(l)]);
    for (const e of escudos) {
      let cerca = Infinity;
      for (let i = 0; i < carretera.length; i += 2) cerca = Math.min(cerca, Math.hypot(carretera[i] - e.x, carretera[i + 1] - e.y));
      expect(cerca).toBeLessThan(0.05);
    }
    expect(dibujo.rotulos.filter((r) => r.estilo === "agua").map((r) => r.texto)).toEqual(["L’Albufera", "Mar\nMediterráneo", "Mar\nMediterráneo", "Mar\nMediterráneo"]);
    expect(dibujo.rotulos.find((r) => r.estilo === "capital")?.texto).toBe("València");
    // La Albufera se rotula dentro de la laguna: al oeste de la carretera y entre El Saler y El Perelló.
    const albufera = dibujo.rotulos.find((r) => r.texto === "L’Albufera")!;
    expect(albufera.x).toBeLessThan(proyectar(39.33, -0.31)[0]);
    expect(albufera.y).toBeGreaterThan(proyectar(39.39, 0)[1]);
    expect(albufera.y).toBeLessThan(proyectar(39.28, 0)[1]);
  });
  it("la escala gráfica da distancias redondas", () => {
    expect(escalaGrafica(12.3)).toEqual({ px: 62, texto: "5 km" });
    expect(escalaGrafica(240)).toEqual({ px: 120, texto: "500 m" });
    expect(escalaGrafica(3.4).texto).toBe("20 km");
  });
});

describe("vista", () => {
  const centro = { x: 0, y: 0, k: 20 };
  it("pantalla y mapa son inversas", () => {
    const p = aPantalla(centro, movil, [3.2, -7.5]);
    const m = aMapa(centro, movil, p);
    expect(m[0]).toBeCloseTo(3.2, 9);
    expect(m[1]).toBeCloseTo(-7.5, 9);
    expect(aPantalla(centro, movil, [0, 0])).toEqual([movil.ancho / 2, movil.alto / 2]);
  });
  it.each([movil, ancho])("la vista nunca enseña el borde del mapa base ni pasa de la escala máxima (%o)", (t) => {
    for (const v of [{ x: -9999, y: 9999, k: 0.01 }, { x: 9999, y: -9999, k: 5 }, { x: 0, y: 0, k: 99999 }, { x: 80, y: 80, k: 30 }]) {
      const l = limitar(v, t);
      expect(l.k).toBeGreaterThanOrEqual(kMinima(t) - 1e-9);
      expect(l.k).toBeLessThanOrEqual(K_MAX);
      const [x0, y0] = aMapa(l, t, [0, 0]);
      const [x1, y1] = aMapa(l, t, [t.ancho, t.alto]);
      expect(x0).toBeGreaterThanOrEqual(CAJA_BASE[0] - 1e-6);
      expect(y0).toBeGreaterThanOrEqual(CAJA_BASE[1] - 1e-6);
      expect(x1).toBeLessThanOrEqual(CAJA_BASE[2] + 1e-6);
      expect(y1).toBeLessThanOrEqual(CAJA_BASE[3] + 1e-6);
    }
  });
  it("al ampliar, el punto bajo el dedo no se mueve", () => {
    const dedo: [number, number] = [120, 400];
    const antes = aMapa(centro, movil, dedo);
    const despues = aMapa(escalar(centro, movil, dedo, 60), movil, dedo);
    expect(despues[0]).toBeCloseTo(antes[0], 6);
    expect(despues[1]).toBeCloseTo(antes[1], 6);
    expect(escalar(centro, movil, dedo, 1e9).k).toBe(K_MAX);
    expect(escalar(centro, movil, dedo, 0).k).toBeCloseTo(kMinima(movil), 9);
  });
  it("encuadrar deja la caja entera dentro del hueco libre", () => {
    const caja = cajaDe([proyectar(39.5, -0.47), proyectar(39.14, -0.2)]);
    const margen = { arriba: 30, derecha: 70, abajo: 160, izquierda: 30 };
    const v = encuadrar(caja, movil, margen);
    const [x0, y0] = aPantalla(v, movil, [caja[0], caja[1]]);
    const [x1, y1] = aPantalla(v, movil, [caja[2], caja[3]]);
    expect(x0).toBeGreaterThanOrEqual(margen.izquierda - 0.5);
    expect(y0).toBeGreaterThanOrEqual(margen.arriba - 0.5);
    expect(x1).toBeLessThanOrEqual(movil.ancho - margen.derecha + 0.5);
    expect(y1).toBeLessThanOrEqual(movil.alto - margen.abajo + 0.5);
  });
  it("centrar pone el punto en medio de lo que la tarjeta deja libre", () => {
    const p = proyectar(39.25492, -0.26663);
    const margen = { arriba: 0, derecha: 0, abajo: 200, izquierda: 0 };
    const [x, y] = aPantalla(centrar(p, 90, movil, margen), movil, p);
    expect(x).toBeCloseTo(movil.ancho / 2, 6);
    expect(y).toBeCloseTo((movil.alto - 200) / 2, 6);
  });
  it("los pasos de la cuadrícula y de la escala son redondos", () => {
    expect(pasoRedondo(4.1)).toBe(5);
    expect(pasoRedondo(5)).toBe(5);
    expect(pasoRedondo(0.23)).toBeCloseTo(0.5, 9);
    expect(pasoRedondo(11)).toBe(20);
    expect(pasoRedondo(1)).toBe(1);
  });
});

describe("marcas", () => {
  const p = (id: string, lat: number, lon: number) => ({ id, x: proyectar(lat, lon)[0], y: proyectar(lat, lon)[1] });
  const lugares = [p("barraca", 39.25492, -0.26663), p("spook", 39.41063, -0.33529), p("chocolate", 39.25193, -0.27126), p("actv", 39.473, -0.3251)];

  it("de lejos, Barraca y Chocolate son una sola marca; de cerca, dos", () => {
    const lejos = agrupar(lugares, 12);
    expect(lejos.map((g) => g.ids)).toEqual([["barraca", "chocolate"], ["spook"], ["actv"]]);
    const cerca = agrupar(lugares, 90);
    expect(cerca).toHaveLength(4);
    // La marca de un grupo va en el centro de sus clubes.
    expect(lejos[0].x).toBeCloseTo((lugares[0].x + lugares[2].x) / 2, 9);
  });
  it("la escala que separa un grupo lo deshace de verdad", () => {
    const k = escalaQueSepara([lugares[0], lugares[2]]);
    expect(k).toBeLessThanOrEqual(K_MAX);
    expect(agrupar([lugares[0], lugares[2]], k)).toHaveLength(2);
    // Dos vídeos del mismo punto no se separan con ninguna escala: van en el mismo lugar, no en un grupo.
    expect(escalaQueSepara([lugares[0], lugares[0]])).toBe(K_MAX);
  });
  it("dos clubes pared con pared no se separan ni de cerca: son un conjunto, y los demás van solos", () => {
    // 60 m al norte de Barraca: a la escala máxima quedarían a 14 px.
    const vecino = { id: "vecino", x: lugares[0].x, y: lugares[0].y - 0.06 };
    const juntos = conjuntos([...lugares, vecino]);
    expect(juntos.map((c) => c.ids)).toEqual([["barraca", "vecino"], ["spook"], ["chocolate"], ["actv"]]);
    expect(conjuntos(lugares).every((c) => c.ids.length === 1)).toBe(true);
    // Para deshacer un grupo se miran los conjuntos, no los clubes: la escala que separa Barraca+vecino de Chocolate existe.
    const centros = juntos.filter((c) => c.ids.includes("barraca") || c.ids.includes("chocolate"));
    expect(escalaQueSepara(centros)).toBeLessThan(K_MAX);
  });
  it("el recorrido para en cada club de norte a sur, y dos clubes pared con pared son una sola parada", () => {
    expect(paradas(lugares).map((c) => c.ids)).toEqual([["actv"], ["spook"], ["barraca"], ["chocolate"]]);
    const vecino = { id: "vecino", x: lugares[0].x, y: lugares[0].y - 0.06 };
    expect(paradas([vecino, ...lugares]).map((c) => c.ids)).toEqual([["actv"], ["spook"], ["vecino", "barraca"], ["chocolate"]]);
    expect(paradas([])).toEqual([]);
    // A la escala del recorrido, Barraca y Chocolate aún se pisan: el mapa se acerca más para separarlos.
    expect(agrupar([lugares[0], lugares[2]], K_RECORRIDO)).toHaveLength(1);
    expect(K_RECORRIDO).toBeLessThan(K_MAX);
  });
  it("los clubes cercanos salen del más próximo al más lejano, sin el propio club y con su distancia en km", () => {
    const [barraca] = lugares;
    const cerca = cercanos(barraca, lugares);
    expect(cerca.map((c) => c.lugar.id)).toEqual(["chocolate", "spook", "actv"]);
    expect(cerca[0].km).toBeCloseTo(0.52, 1);
    expect(cerca[2].km).toBeGreaterThan(24);
    expect(cercanos(barraca, lugares, 1)).toHaveLength(1);
    expect(cercanos(barraca, [barraca])).toEqual([]);
  });
  it("agrupar no depende del desplazamiento, solo de la escala y del orden", () => {
    const corridos = lugares.map((l) => ({ ...l, x: l.x + 37, y: l.y - 12 }));
    expect(agrupar(corridos, 12).map((g) => g.ids)).toEqual(agrupar(lugares, 12).map((g) => g.ids));
  });
  it("el rótulo va a la derecha; si pisa a otro, a la izquierda; y si tampoco cabe, no sale", () => {
    const caja = { ancho: 90, alto: 26 };
    expect(colocarRotulos([{ x: 0, y: 0, ...caja }], 1)).toEqual(["der"]);
    // Dos marcas en la misma línea, la segunda justo a la derecha: su rótulo taparía… nada; el de la primera, sí la segunda.
    expect(colocarRotulos([{ x: 0, y: 0, ...caja }, { x: 40, y: 0, ...caja }], 1)).toEqual(["izq", "der"]);
    // Tres en fila apretada: la del medio se queda sin rótulo.
    expect(colocarRotulos([{ x: 0, y: 0, ...caja }, { x: 80, y: 0, ...caja }, { x: 40, y: 0, ...caja }], 1)).toEqual(["izq", "der", null]);
  });
});

describe("el club de la URL", () => {
  const lugares: LugarMapa[] = [
    { id: "barraca", rotulo: "Barraca", sitio: "Sueca, Valencia", x: 0, y: 0, videos: [{ id: "barraca2", titulo: "b" }, { id: "barraca", titulo: "a" }] },
    { id: "spook", rotulo: "Spook", sitio: "València, Valencia", x: 1, y: 1, videos: [{ id: "spook", titulo: "s" }] },
  ];
  const de = (q: string) => lugarDeUrl(new URLSearchParams(q), lugares)?.id ?? null;
  it("vale el id del club o el de cualquiera de sus vídeos", () => {
    expect(de(`${PARAMETRO_LUGAR}=spook`)).toBe("spook");
    expect(de(`${PARAMETRO_LUGAR}=barraca2`)).toBe("barraca");
  });
  it("lo desconocido o raro se ignora", () => {
    expect(de("")).toBeNull();
    expect(de(`${PARAMETRO_LUGAR}=`)).toBeNull();
    expect(de(`${PARAMETRO_LUGAR}=florida`)).toBeNull();
    expect(de(`${PARAMETRO_LUGAR}=<script>`)).toBeNull();
    expect(de(`${PARAMETRO_LUGAR}=../../etc`)).toBeNull();
    expect(de(`${PARAMETRO_LUGAR}=SPOOK`)).toBeNull();
  });
});

describe("los clubes del mapa salen de las fichas", () => {
  const videos = videosPublicados();
  const ruta = videosDeLaRuta(videos);
  const lugares = lugaresDelMapa(ruta, "es");

  it("hay vídeos de la Ruta y cada club con coordenadas está en el mapa, una sola vez", () => {
    expect(ruta.length).toBeGreaterThan(0);
    const enMapa = ruta.filter(enElMapa);
    expect(lugares.flatMap((l) => l.videos.map((v) => v.id)).sort()).toEqual(enMapa.map((v) => v.id).sort());
    expect(new Set(lugares.map((l) => l.id)).size).toBe(lugares.length);
  });
  it("ningún vídeo que no sea de la Ruta se cuela, tenga o no coordenadas", () => {
    const ids = new Set(lugares.flatMap((l) => l.videos.map((v) => v.id)));
    for (const v of todosLosVideos()) if (!videosDeLaRuta([v]).length) expect(ids.has(v.id)).toBe(false);
  });
  it("todos caen dentro del mapa base y llevan nombre, sitio y título", () => {
    for (const l of lugares) {
      expect(dentro(CAJA_BASE, [l.x, l.y])).toBe(true);
      expect(l.rotulo.trim()).not.toBe("");
      expect(l.rotulo.length).toBeLessThanOrEqual(24);
      expect(l.sitio.trim()).not.toBe("");
      expect(l.videos.length).toBeGreaterThan(0);
      for (const v of l.videos) expect(v.titulo.trim()).not.toBe("");
    }
  });
  it("el minimapa de la portada existe, tiene la proporción de su encuadre y deja dentro a los clubes de la costa", () => {
    const svg = readFileSync(`public${URL_MINIMAPA}`, "utf8");
    const [, ancho, alto] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg) ?? [];
    expect(Number(ancho) / Number(alto)).toBeCloseTo((CAJA_MINIMAPA[2] - CAJA_MINIMAPA[0]) / (CAJA_MINIMAPA[3] - CAJA_MINIMAPA[1]), 2);
    expect(Number(ancho) / Number(alto)).toBeCloseTo(1.6, 2);
    expect(svg).toContain("OpenStreetMap");
    expect(svg).not.toMatch(/<script|<image|href=|on\w+=/i);
    expect(Buffer.byteLength(svg)).toBeLessThan(40 * 1024);
    for (const id of ["actv", "spook", "chocolate", "barraca"]) {
      const l = lugares.find((x) => x.id === id)!;
      expect(dentro(CAJA_MINIMAPA, [l.x, l.y])).toBe(true);
    }
  });
  it("dos vídeos del mismo sitio son un solo punto con el id del primero que se hizo", () => {
    const barraca = lugares.find((l) => l.videos.some((v) => v.id === "barraca2"));
    expect(barraca?.id).toBe("barraca");
    expect(barraca?.videos.map((v) => v.id)).toEqual(["barraca2", "barraca"]);
  });
  it("dos fichas del mismo local con las coordenadas apuntadas con un decimal distinto siguen siendo un solo punto", () => {
    const barraca = ruta.find((v) => v.id === "barraca")!;
    const copia = { ...barraca, id: "copia", numero: "999", lugar: { ...barraca.lugar!, lat: barraca.lugar!.lat! + 0.00006, lon: barraca.lugar!.lon! - 0.00004 } };
    const con = lugaresDelMapa([copia, ...ruta], "es");
    expect(con).toHaveLength(lugares.length);
    expect(con.find((l) => l.id === "barraca")?.videos.map((v) => v.id)).toEqual(["copia", "barraca2", "barraca"]);
    // Y el punto es el de la primera ficha que se hizo, no el de la copia.
    expect(con.find((l) => l.id === "barraca")?.x).toBe(lugares.find((l) => l.id === "barraca")?.x);
  });
  it("en inglés llevan los títulos traducidos y los mismos sitios", () => {
    const en = lugaresDelMapa(ruta, "en");
    expect(en.map((l) => [l.id, l.x, l.y])).toEqual(lugares.map((l) => [l.id, l.x, l.y]));
    const titulos = new Map(videos.map((v) => [v.id, v.en?.titulo]));
    for (const l of en) for (const v of l.videos) expect(v.titulo).toBe(titulos.get(v.id));
  });
});
