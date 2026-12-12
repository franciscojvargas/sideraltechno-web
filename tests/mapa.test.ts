import { existsSync, readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { enElMapa, hechosDeLaRuta, lugaresDelMapa, videosDeLaRuta, videosPublicados } from "../src/lib/content";
import {
  type Atlas,
  type LugarMapa,
  ANOS_RUTA,
  CAJA_BASE,
  CAJA_MINIMAPA,
  CAJA_RUTA,
  CLASES_VIA,
  ENCUADRE,
  K_MAX,
  K_RECORRIDO,
  PARAMETRO_LUGAR,
  URL_ATLAS,
  URL_HOJA_RUTA,
  URL_MINIMAPA,
  ZONAS,
  aMapa,
  aPantalla,
  agrupar,
  anoDeUrl,
  cajaDe,
  cajaDeZona,
  centrar,
  cercanos,
  codificar,
  colocarRotulos,
  conjuntos,
  dentro,
  descodificar,
  encuadrar,
  esAtlas,
  escalaQueSepara,
  escalar,
  estadoEn,
  geografico,
  kMinima,
  kmPorUnidad,
  limitar,
  lugarDeUrl,
  paradas,
  pasoRedondo,
  proyectar,
  trayecto,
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
  it("el encuadre es el mundo, con el norte arriba, y la hoja de la Ruta cae dentro", () => {
    expect(CAJA_BASE[0]).toBeLessThan(CAJA_BASE[2]);
    expect(CAJA_BASE[1]).toBeLessThan(CAJA_BASE[3]);
    expect(dentro(CAJA_BASE, proyectar((ENCUADRE.norte + ENCUADRE.sur) / 2, (ENCUADRE.este + ENCUADRE.oeste) / 2))).toBe(true);
    // Barcelona, Berlín, Detroit y Arica caben; la hoja de la Ruta es solo Valencia y su entorno.
    for (const [lat, lon] of [[41.38, 2.17], [52.51, 13.44], [42.33, -83.05], [-18.47, -70.32]]) expect(dentro(CAJA_BASE, proyectar(lat, lon))).toBe(true);
    expect(dentro(CAJA_RUTA, proyectar(39.47, -0.37))).toBe(true);
    expect(dentro(CAJA_RUTA, proyectar(41.38, 2.17))).toBe(false);
    for (const esquina of [[CAJA_RUTA[0], CAJA_RUTA[1]], [CAJA_RUTA[2], CAJA_RUTA[3]]] as const) expect(dentro(CAJA_BASE, [...esquina])).toBe(true);
  });
  it("proyectar y geografico son inversas, y lejos de la Ruta una unidad del mapa ya no es un kilómetro", () => {
    for (const [lat, lon] of [[39.32, -0.3], [52.51, 13.44], [-18.47, -70.32], [70, 179]]) {
      const g = geografico(proyectar(lat, lon));
      expect(g.lat).toBeCloseTo(lat, 9);
      expect(g.lon).toBeCloseTo(lon, 9);
    }
    expect(kmPorUnidad(proyectar(39.32, 0)[1])).toBeCloseTo(1, 9);
    // En Berlín el mapa estira las distancias (una unidad son 787 m) y en el trópico las encoge.
    expect(kmPorUnidad(proyectar(52.51, 0)[1])).toBeCloseTo(0.787, 2);
    expect(kmPorUnidad(proyectar(-18.47, 0)[1])).toBeCloseTo(1.226, 2);
    // De Berghain al Lokschuppen de Berlín hay unos 700 m; sin corregir, el mapa diría casi 900.
    const berghain = proyectar(52.5113, 13.4432);
    const lokschuppen = proyectar(52.5072, 13.4511);
    const enElMapa = Math.hypot(berghain[0] - lokschuppen[0], berghain[1] - lokschuppen[1]);
    expect(enElMapa).toBeGreaterThan(0.85);
    expect(enElMapa * kmPorUnidad(berghain[1])).toBeCloseTo(0.7, 1);
  });
  it("las zonas del mapa son cajas dentro del mundo, y la de la Ruta cabe en su hoja", () => {
    for (const z of ZONAS) {
      const c = cajaDeZona(z.id);
      expect(c[0]).toBeLessThan(c[2]);
      expect(c[1]).toBeLessThan(c[3]);
      expect(dentro(CAJA_BASE, [c[0], c[1]]) && dentro(CAJA_BASE, [c[2], c[3]])).toBe(true);
    }
    const r = cajaDeZona("ruta");
    expect(dentro(CAJA_RUTA, [r[0], r[1]]) && dentro(CAJA_RUTA, [r[2], r[3]])).toBe(true);
  });
});

const leer = (url: string) => readFileSync(`public${url}`);
const leerAtlas = (url: string) => JSON.parse(leer(url).toString("utf8")) as Atlas;

describe("formato de los ficheros del mapa", () => {
  it("una línea va y vuelve con menos de 5 m de error, o con el paso que se le diga", () => {
    const linea: [number, number][] = [[-12.3456, 4.321], [-12.3, 4.4], [0, 0], [33.3333, -71.0001]];
    const vuelta = descodificar(codificar(linea));
    linea.forEach(([x, y], i) => {
      expect(Math.abs(vuelta[i * 2] - x)).toBeLessThan(0.005);
      expect(Math.abs(vuelta[i * 2 + 1] - y)).toBeLessThan(0.005);
    });
    const lejos: [number, number][] = [[-15000.2, 9000.4], [1200.7, -5900.1], [0, 0]];
    const mundo = descodificar(codificar(lejos, 0.5), 0.5);
    lejos.forEach(([x, y], i) => {
      expect(Math.abs(mundo[i * 2] - x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(mundo[i * 2 + 1] - y)).toBeLessThanOrEqual(0.5);
    });
  });
  it("dos puntos seguidos en el mismo paso son uno", () => {
    expect(codificar([[1, 1], [1.001, 1.001], [2, 2]])).toHaveLength(4);
  });

  const ruta = leerAtlas(URL_HOJA_RUTA);
  const atlas = leerAtlas(URL_ATLAS);
  it("la hoja de la Ruta y el atlas publicados tienen el formato que espera el navegador y no pesan de más", () => {
    expect(esAtlas(ruta)).toBe(true);
    expect(ruta.hojas).toHaveLength(1);
    expect(ruta.hojas[0].caja).toEqual(CAJA_RUTA);
    expect(leer(URL_HOJA_RUTA).length).toBeLessThan(420 * 1024);
    expect(esAtlas(atlas)).toBe(true);
    expect(leer(URL_ATLAS).length).toBeLessThan(330 * 1024);
  });
  it("lo que no es un fichero del mapa se rechaza", () => {
    const [h] = ruta.hojas;
    const con = (hoja: unknown) => ({ ...ruta, hojas: [hoja] });
    expect(esAtlas(null)).toBe(false);
    expect(esAtlas([])).toBe(false);
    expect(esAtlas({ ...ruta, v: 1 })).toBe(false);
    expect(esAtlas({ ...ruta, hojas: [] })).toBe(false);
    expect(esAtlas(con({ ...h, costa: [[1, 2, "3", 4]] }))).toBe(false);
    expect(esAtlas(con({ ...h, costa: [[1, 2, 3]] }))).toBe(false);
    expect(esAtlas(con({ ...h, vias: h.vias.slice(1) }))).toBe(false);
    expect(esAtlas(con({ ...h, lugares: [[0, 0, 7, 1]] }))).toBe(false);
    expect(esAtlas(con({ ...h, caja: [0, 0, 1] }))).toBe(false);
    expect(esAtlas(con({ ...h, paso: 0 }))).toBe(false);
    // Las hojas de detalle solo pueden venir de /mapas/: nada de otra carpeta ni de otro servidor.
    const hoja = (url: unknown) => ({ ...atlas, detalle: [{ caja: CAJA_RUTA, desde: 1, url }] });
    expect(esAtlas(hoja("/mapas/hoja-x-1.json"))).toBe(true);
    for (const url of ["https://ejemplo.com/mapas/a.json", "//ejemplo.com/a.json", "/mapas/../a.json", "/otra/a.json", "/mapas/a.json?x=1", 7]) expect(esAtlas(hoja(url))).toBe(false);
  });
  it("la hoja de la Ruta lleva la costa, la Albufera, la CV-500, los ríos, las cuatro clases de vía y València", () => {
    const [b] = ruta.hojas;
    expect(b.mar.length).toBeGreaterThan(0);
    expect(b.agua.length).toBeGreaterThan(0);
    expect(b.saler.length).toBeGreaterThan(0);
    expect(b.rios.length).toBeGreaterThan(0);
    expect(b.vias).toHaveLength(CLASES_VIA);
    for (const clase of b.vias) expect(clase.length).toBeGreaterThan(0);
    const valencia = b.lugares.find((l) => l[2] === "València");
    expect(valencia?.[3]).toBe(0);
    // Los nombres en dos lenguas se quedan con la primera: Castelló no se pierde por largo.
    expect(b.lugares.find((l) => l[2] === "Castelló de la Plana")?.[3]).toBe(0);
    expect(b.lugares.filter((l) => l[2].includes(" / "))).toEqual([]);
    // Las poblaciones caen dentro de la hoja.
    for (const [x, y] of b.lugares) expect(dentro(CAJA_RUTA, [x * b.paso, y * b.paso])).toBe(true);
  });
  it("el atlas empieza por el mundo entero, sigue por las regiones y nombra las ciudades en los dos idiomas", () => {
    const [mundo, ...regiones] = atlas.hojas;
    expect(mundo.desde).toBe(0);
    expect(mundo.caja).toEqual(CAJA_BASE);
    expect(mundo.mar.length).toBeGreaterThan(10);
    expect(mundo.costa.length).toBeGreaterThan(10);
    expect(regiones.length).toBeGreaterThan(0);
    for (const r of regiones) {
      expect(r.desde).toBeGreaterThan(0);
      expect(dentro(CAJA_BASE, [r.caja[0], r.caja[1]]) && dentro(CAJA_BASE, [r.caja[2], r.caja[3]])).toBe(true);
      expect(r.mar.length).toBeGreaterThan(0);
    }
    // Las hojas van de menos a más detalle: así las pinta el navegador.
    expect(atlas.hojas.map((h) => h.desde)).toEqual([...atlas.hojas.map((h) => h.desde)].sort((a, b) => a - b));
    const londres = mundo.lugares.find((l) => l[2] === "Londres");
    expect(londres?.[5]).toBe("London");
    expect(regiones.flatMap((r) => r.lugares).some((l) => l[2] === "Madrid")).toBe(true);
  });
  it("cada hoja de detalle del índice existe, es la que dice y no pesa de más; y no sobra ninguna", () => {
    expect(atlas.detalle[0]).toEqual({ caja: CAJA_RUTA, desde: ruta.hojas[0].desde, url: URL_HOJA_RUTA });
    for (const d of atlas.detalle) {
      expect(existsSync(`public${d.url}`)).toBe(true);
      const hoja = leerAtlas(d.url);
      expect(esAtlas(hoja)).toBe(true);
      expect(hoja.hojas).toHaveLength(1);
      expect(hoja.hojas[0].caja).toEqual(d.caja);
      expect(hoja.hojas[0].desde).toBe(d.desde);
      expect(hoja.detalle).toEqual([]);
      if (d.url !== URL_HOJA_RUTA) expect(leer(d.url).length).toBeLessThan(140 * 1024);
    }
    const enDisco = readdirSync("public/mapas").filter((f) => f.endsWith(".json")).map((f) => `/mapas/${f}`);
    expect(enDisco.sort()).toEqual([URL_ATLAS, ...atlas.detalle.map((d) => d.url)].sort());
  });
  // Que cada lugar con vídeo tenga su hoja de detalle no se exige aquí: sin ella el mapa se ve igual, con menos dibujo,
  // y una ficha nueva no debe esperar a `npm run mapa`. Lo avisa `npm run validar`.
  it("las hojas de detalle caen dentro del mundo y ningún rótulo va en un alfabeto que el mapa no sabe escribir", () => {
    const latino = /^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]+$/u;
    const hojas = [...atlas.hojas, ...atlas.detalle.flatMap((d) => leerAtlas(d.url).hojas)];
    for (const h of hojas) {
      expect(dentro(CAJA_BASE, [h.caja[0], h.caja[1]]) && dentro(CAJA_BASE, [h.caja[2], h.caja[3]])).toBe(true);
      for (const l of h.lugares) {
        expect(l[2], l[2]).toMatch(latino);
        if (l[5] !== undefined) expect(l[5], l[5]).toMatch(latino);
      }
    }
  });
  it("fuera de España las ciudades llevan su nombre en cada idioma; en España, el de allí", () => {
    const berlin = leerAtlas(atlas.detalle.find((d) => d.url.includes("berghain"))!.url).hojas[0].lugares.find((l) => l[5] === "Berlin");
    expect(berlin?.[2]).toBe("Berlín");
    expect(berlin?.[4]).toBeNull();
    const ciudades = atlas.hojas.slice(1).flatMap((r) => r.lugares);
    expect(ciudades.find((l) => l[2] === "València")?.[5]).toBeUndefined();
    expect(ciudades.some((l) => l[2] === "Valencia")).toBe(false);
  });
  it("una ciudad que ya se rotulaba en el mundo no desaparece al entrar en su región", () => {
    const [mundo, ...regiones] = atlas.hojas;
    for (const r of regiones) {
      for (const l of r.lugares) {
        const [x, y] = [l[0] * r.paso, l[1] * r.paso];
        if (mundo.lugares.some((m) => Math.hypot(m[0] * mundo.paso - x, m[1] * mundo.paso - y) < 25)) expect(l[4], l[2]).toBe(r.desde);
      }
    }
  });
});

describe("dibujo", () => {
  const [base] = leerAtlas(URL_HOJA_RUTA).hojas;
  const atlas = leerAtlas(URL_ATLAS);
  const textos = { mar: "Mar\nMediterráneo", saler: "Carretera de El Saler", ingles: false };
  const dibujo = preparar(base, textos);

  it("prepara las líneas en trozos con su caja y no pierde ninguna capa", () => {
    for (const capa of [dibujo.costa, dibujo.orilla, dibujo.saler, dibujo.rios, ...dibujo.vias]) {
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
    expect(dibujo.caja).toEqual(base.caja);
    expect(dibujo.desde).toBe(base.desde);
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
  it("ningún rótulo de una hoja sale antes que su hoja", () => {
    for (const hoja of [base, ...atlas.hojas]) for (const r of preparar(hoja, textos).rotulos) expect(r.desde).toBeGreaterThanOrEqual(hoja.desde);
  });
  it("lo que es de la Ruta (la CV-500, la Albufera, el nombre del mar) no sale en las demás hojas", () => {
    // El mundo, las regiones y las hojas de detalle de fuera: algunas tienen lagos, pero ninguno es la Albufera.
    const otras = [...atlas.hojas, ...atlas.detalle.filter((d) => d.url !== URL_HOJA_RUTA).flatMap((d) => leerAtlas(d.url).hojas)];
    expect(otras.some((h) => h.orilla.length > 0)).toBe(true);
    for (const hoja of otras) {
      const d = preparar(hoja, textos);
      expect(d.rotulos.filter((r) => r.estilo === "via" || r.estilo === "agua")).toEqual([]);
      expect(d.saler).toEqual([]);
    }
  });
  it("las ciudades del mundo se rotulan en el idioma de la página y caen donde están", () => {
    const [mundo] = atlas.hojas;
    const es = preparar(mundo, textos).rotulos.map((r) => r.texto);
    const en = preparar(mundo, { ...textos, ingles: true }).rotulos.map((r) => r.texto);
    expect(es).toContain("Londres");
    expect(en).toContain("London");
    expect(en).not.toContain("Londres");
    const londres = preparar(mundo, textos).rotulos.find((r) => r.texto === "Londres")!;
    const [x, y] = proyectar(51.5, -0.12);
    expect(Math.hypot(londres.x - x, londres.y - y)).toBeLessThan(15);
  });
  it("la escala gráfica da distancias redondas, también lejos de la Ruta", () => {
    expect(escalaGrafica(12.3)).toEqual({ px: 62, texto: "5 km" });
    expect(escalaGrafica(240)).toEqual({ px: 120, texto: "500 m" });
    expect(escalaGrafica(3.4).texto).toBe("20 km");
    expect(escalaGrafica(0.04).texto).toBe("2000 km");
    // En Berlín una unidad del mapa son 787 m: los mismos píxeles miden menos.
    expect(escalaGrafica(12.3, 0.787)).toEqual({ px: 78, texto: "5 km" });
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

describe("vuelos largos", () => {
  const ruta = { x: 0, y: 0, k: 12 };
  const berlin = { x: 1180, y: -1617, k: 40 };
  const todo = { x: -2900, y: 1800, k: 0.04 };
  const pasos = Array.from({ length: 41 }, (_, i) => i / 40);

  it.each([
    ["de la Ruta a Berlín", ruta, berlin],
    ["de Berlín a la Ruta", berlin, ruta],
    ["de la Ruta a todo", ruta, todo],
    ["de todo a Berlín", todo, berlin],
  ])("%s: sale de una vista, llega a la otra y no se desvía del camino entre las dos", (_, a, b) => {
    const via = trayecto(a, b, ancho);
    const v0 = via(0);
    expect(v0.x).toBeCloseTo(a.x, 6);
    expect(v0.y).toBeCloseTo(a.y, 6);
    expect(v0.k).toBeCloseTo(a.k, 6);
    expect(via(1)).toEqual(b);
    const largo = Math.hypot(b.x - a.x, b.y - a.y);
    let antes = -1e-9;
    for (const e of pasos) {
      const v = via(e);
      // Siempre sobre el segmento que une los dos centros, y siempre hacia delante.
      const avance = ((v.x - a.x) * (b.x - a.x) + (v.y - a.y) * (b.y - a.y)) / largo ** 2;
      expect(avance).toBeGreaterThanOrEqual(antes - 1e-9);
      expect(avance).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs((v.x - a.x) * (b.y - a.y) - (v.y - a.y) * (b.x - a.x)) / largo).toBeLessThan(1e-6);
      expect(Number.isFinite(v.k) && v.k > 0).toBe(true);
      antes = avance;
    }
  });
  it("entre dos sitios lejanos a la misma escala se aleja a mitad de camino hasta ver los dos", () => {
    const valencia = { x: 0, y: 0, k: 40 };
    const via = trayecto(valencia, berlin, ancho);
    const medio = via(0.5);
    expect(medio.k).toBeLessThan(1);
    // Desde arriba se ve mucho más que al salir, pero no más que el mundo entero.
    expect(medio.k).toBeGreaterThan(0.01);
  });
  it("sin moverse del sitio solo cambia la escala, sin dividir por cero", () => {
    const via = trayecto(ruta, { ...ruta, k: 48 }, movil);
    expect(via(0.5)).toEqual({ x: 0, y: 0, k: 24 });
    expect(via(1)).toEqual({ x: 0, y: 0, k: 48 });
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

describe("los lugares del mapa salen de las fichas", () => {
  const videos = videosPublicados();
  const ruta = videosDeLaRuta(videos);
  const lugares = lugaresDelMapa(videos, "es");
  const clubes = lugares.filter((l) => l.ruta);

  it("cada vídeo con coordenadas está en el mapa, una sola vez, y los demás no", () => {
    expect(ruta.length).toBeGreaterThan(0);
    const enMapa = videos.filter(enElMapa);
    expect(enMapa.length).toBeGreaterThan(ruta.length);
    expect(lugares.flatMap((l) => l.videos.map((v) => v.id)).sort()).toEqual(enMapa.map((v) => v.id).sort());
    expect(new Set(lugares.map((l) => l.id)).size).toBe(lugares.length);
  });
  it("son de la Ruta los lugares con algún vídeo de la Ruta, y solo esos: por ellos pasa el recorrido", () => {
    const ruteros = new Set(ruta.map((v) => v.id));
    expect(clubes.length).toBeGreaterThan(0);
    for (const l of lugares) expect(l.ruta === true, l.id).toBe(l.videos.some((v) => ruteros.has(v.id)));
    for (const l of clubes) expect(dentro(CAJA_RUTA, [l.x, l.y]), l.id).toBe(true);
    // Solo con los vídeos de la Ruta salen los mismos clubes: es lo que enseñan la portada y las fichas.
    expect(lugaresDelMapa(ruta, "es").map((l) => l.id).sort()).toEqual(clubes.map((l) => l.id).sort());
    expect(paradas(clubes).flatMap((p) => p.ids).sort()).toEqual(clubes.map((l) => l.id).sort());
  });
  it("todos caen dentro del mapa y llevan nombre, sitio y título", () => {
    for (const l of lugares) {
      expect(dentro(CAJA_BASE, [l.x, l.y])).toBe(true);
      expect(l.rotulo.trim()).not.toBe("");
      expect(l.rotulo.length, `${l.id}: «${l.rotulo}» es largo para el mapa; pon un nombre corto en lugar.rotulo`).toBeLessThanOrEqual(24);
      expect(l.sitio.trim()).not.toBe("");
      expect(l.videos.length).toBeGreaterThan(0);
      for (const v of l.videos) expect(v.titulo.trim()).not.toBe("");
    }
  });
  it("las zonas de Ibiza, Berlín y España tienen lugares, y la de la Ruta, sus clubes", () => {
    const en = (id: (typeof ZONAS)[number]["id"]) => lugares.filter((l) => dentro(cajaDeZona(id), [l.x, l.y])).map((l) => l.id);
    expect(en("ibiza")).toEqual(expect.arrayContaining(["amnesia", "dc10", "ku"]));
    expect(en("berlin")).toEqual(expect.arrayContaining(["berghain", "berlinmakina"]));
    expect(en("espana")).toEqual(expect.arrayContaining(["florida", "sonar", "spaceofsound", "barraca", "amnesia"]));
    expect(en("espana")).not.toContain("berghain");
    expect(en("ruta")).toEqual(expect.arrayContaining(["actv", "spook", "chocolate", "barraca"]));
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
      const l = clubes.find((x) => x.id === id)!;
      expect(dentro(CAJA_MINIMAPA, [l.x, l.y])).toBe(true);
    }
  });
  it("dos vídeos del mismo sitio son un solo punto con el id del primero que se hizo", () => {
    const barraca = lugares.find((l) => l.videos.some((v) => v.id === "barraca2"));
    expect(barraca?.id).toBe("barraca");
    expect(barraca?.videos.map((v) => v.id)).toEqual(["barraca2", "barraca"]);
  });
  it("dos fichas del mismo local con las coordenadas apuntadas con un decimal distinto siguen siendo un solo punto", () => {
    const barraca = videos.find((v) => v.id === "barraca")!;
    const copia = { ...barraca, id: "copia", numero: "999", lugar: { ...barraca.lugar!, lat: barraca.lugar!.lat! + 0.00006, lon: barraca.lugar!.lon! - 0.00004 } };
    const con = lugaresDelMapa([copia, ...videos], "es");
    expect(con).toHaveLength(lugares.length);
    expect(con.find((l) => l.id === "barraca")?.videos.map((v) => v.id)).toEqual(["copia", "barraca2", "barraca"]);
    // Y el punto es el de la primera ficha que se hizo, no el de la copia.
    expect(con.find((l) => l.id === "barraca")?.x).toBe(lugares.find((l) => l.id === "barraca")?.x);
  });
  it("en inglés llevan los títulos traducidos y los mismos sitios", () => {
    const en = lugaresDelMapa(videos, "en");
    expect(en.map((l) => [l.id, l.x, l.y])).toEqual(lugares.map((l) => [l.id, l.x, l.y]));
    const titulos = new Map(videos.map((v) => [v.id, v.en?.titulo]));
    for (const l of en) for (const v of l.videos) expect(v.titulo).toBe(titulos.get(v.id));
  });
});

describe("la Ruta año a año", () => {
  const videos = videosPublicados();
  const clubes = lugaresDelMapa(videos, "es").filter((l) => l.ruta);
  const club = (id: string) => clubes.find((l) => l.id === id)!;
  const anos = Array.from({ length: ANOS_RUTA[1] - ANOS_RUTA[0] + 1 }, (_, i) => ANOS_RUTA[0] + i);

  it("un lugar pasa de no haber abierto a haber abierto, con la duda entre medias si las fuentes no coinciden", () => {
    expect(estadoEn({}, 1985)).toBe("sin");
    const seguro = { abre: [1984, 1984] as [number, number] };
    expect([1983, 1984, 1996].map((a) => estadoEn(seguro, a))).toEqual(["antes", "abierto", "abierto"]);
    // Entre la primera versión y la última, dudoso; el año de la última ya había abierto según todas.
    const dudoso = { abre: [1985, 1988] as [number, number], cierra: [1996, 1999] as [number, number] };
    expect([1984, 1985, 1987, 1988, 1995].map((a) => estadoEn(dudoso, a))).toEqual(["antes", "dudoso", "dudoso", "abierto", "abierto"]);
    // El año en que cierra según la primera versión aún estuvo abierto; después, dudoso; pasada la última, cerrado.
    expect([1996, 1997, 1999, 2000].map((a) => estadoEn(dudoso, a))).toEqual(["abierto", "dudoso", "dudoso", "cerrado"]);
    const cerro = { abre: [1980, 1980] as [number, number], cierra: [1990, 1990] as [number, number] };
    expect([1990, 1991].map((a) => estadoEn(cerro, a))).toEqual(["abierto", "cerrado"]);
  });
  it("los clubes de la Ruta llevan sus fechas, y dos fichas del mismo club dan la misma", () => {
    expect(club("barraca").abre).toEqual([1965, 1968]);
    expect(club("chocolate").abre).toEqual([1980, 1980]);
    expect(club("spook").abre).toEqual([1984, 1984]);
    expect(club("actv")).toMatchObject({ abre: [1985, 1988], cierra: [1996, 1999] });
    // Año a año: Barraca y Chocolate desde el principio, Spook desde 1984 y ACTV, con duda, desde mediados de los ochenta.
    const abiertos = (ano: number) => clubes.filter((l) => estadoEn(l, ano) === "abierto").map((l) => l.id).sort();
    expect(abiertos(1980)).toEqual(["barraca", "chocolate"]);
    expect(abiertos(1984)).toEqual(["barraca", "chocolate", "spook"]);
    expect(clubes.filter((l) => estadoEn(l, 1986) === "dudoso").map((l) => l.id)).toEqual(["actv"]);
    expect(abiertos(1988)).toEqual(["actv", "barraca", "chocolate", "spook"]);
    const fichas = videos.filter((v) => v.lugar?.abre !== undefined);
    for (const v of fichas) for (const otra of fichas) if (v.lugar!.lat === otra.lugar!.lat && v.lugar!.lon === otra.lugar!.lon) expect(otra.lugar!.abre, `${v.id} y ${otra.id}`).toEqual(v.lugar!.abre);
  });
  it("ninguna fecha es nueva: cada año de `abre` y `cierra` está ya en las cifras, el texto o lo no dicho de su ficha", () => {
    const conFechas = videos.filter((v) => v.lugar?.abre !== undefined || v.lugar?.cierra !== undefined);
    expect(conFechas.length).toBeGreaterThan(0);
    for (const v of conFechas) {
      const dicho = [...v.cifras.flatMap((c) => [c.dato, c.texto]), v.cuerpo, ...v.noDicho].join(" ");
      const fechas = [v.lugar!.abre, v.lugar!.cierra].flatMap((e) => (e === undefined ? [] : typeof e === "number" ? [e] : [e.desde, e.hasta]));
      for (const ano of fechas) expect(dicho, `${v.id}: ${ano}`).toContain(String(ano));
    }
  });
  it("los hechos de cada año salen de las cifras de las fichas de la Ruta, en el idioma de la página", () => {
    const es = hechosDeLaRuta(videos, "es");
    const ruta = new Set(videosDeLaRuta(videos).map((v) => v.id));
    expect(es.length).toBeGreaterThan(3);
    for (const h of es) {
      expect(ruta.has(h.id)).toBe(true);
      expect(anos).toContain(h.ano);
      const v = videos.find((x) => x.id === h.id)!;
      const cifra = v.cifras.find((c) => c.texto === h.texto)!;
      expect(cifra.dato, h.id).toContain(String(h.ano));
    }
    expect(es.map((h) => h.ano)).toEqual([...es.map((h) => h.ano)].sort((a, b) => a - b));
    // Un club no repite año (dos fichas de Barraca hablan de 1980), y de 1984 habla Spook, no la ficha general.
    expect(new Set(es.filter((h) => h.nombre).map((h) => `${h.ano} ${h.nombre}`)).size).toBe(es.filter((h) => h.nombre).length);
    expect(es.filter((h) => h.ano === 1984).map((h) => h.nombre)).toEqual(["Spook"]);
    const en = hechosDeLaRuta(videos, "en");
    expect(en.map((h) => [h.ano, h.id])).toEqual(es.map((h) => [h.ano, h.id]));
    expect(en.find((h) => h.ano === 1984)!.texto).not.toBe(es.find((h) => h.ano === 1984)!.texto);
  });
  it("el año de la URL solo vale si es uno de los que se recorren", () => {
    const de = (q: string) => anoDeUrl(new URLSearchParams(q));
    expect(de("ano=1984")).toBe(1984);
    expect(de(`ano=${ANOS_RUTA[0]}`)).toBe(ANOS_RUTA[0]);
    expect(de(`ano=${ANOS_RUTA[1]}`)).toBe(ANOS_RUTA[1]);
    for (const q of ["", "ano=", "ano=1979", "ano=1997", "ano=84", "ano=1984.5", "ano=1984abc", "ano=<script>", "ano=-1984"]) expect(de(q)).toBeNull();
  });
});
