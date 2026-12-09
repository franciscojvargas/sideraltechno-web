import { describe, expect, it } from "vitest";
import {
  POR_PAGINA,
  SIN_FILTROS,
  type Tarjeta,
  conFiltros,
  filtrar,
  filtrosEnUrl,
  leerFiltros,
  pagina,
  paginasVisibles,
  temas,
  totalPaginas,
} from "../src/lib/catalogo";
import { tarjeta, videosPublicados } from "../src/lib/content";
import { IDIOMAS } from "../src/lib/idiomas";
import { TEXTOS } from "../src/lib/textos";
import { TIPOS_VIDEO } from "../src/lib/tipos";

const T: Tarjeta[] = [
  { id: "d", titulo: "Masía: la Ruta del Bakalao", serie: "Escena española · Ruta", tipo: "club" },
  { id: "c", titulo: "Sónar en un museo", tipo: "festival" },
  { id: "b", titulo: "Berghain y su portero", tipo: "cultura" },
  { id: "a", titulo: "Barraca, la más antigua", tipo: "club" },
];

describe("filtros del índice", () => {
  it("la URL se lee con cuidado: lo desconocido se ignora", () => {
    expect(leerFiltros(new URLSearchParams(""))).toEqual(SIN_FILTROS);
    expect(leerFiltros(new URLSearchParams("tema=club&orden=antiguos&q=masia"))).toEqual({ q: "masia", tema: "club", orden: "antiguos" });
    expect(leerFiltros(new URLSearchParams("tema=<script>&orden=x"))).toEqual(SIN_FILTROS);
    expect(leerFiltros(new URLSearchParams(`q=${"a".repeat(500)}`)).q).toHaveLength(80);
  });
  it("la URL de unos filtros vuelve a dar los mismos filtros", () => {
    const f = { q: "ruta bakalao", tema: "club" as const, orden: "antiguos" as const };
    expect(leerFiltros(new URLSearchParams(filtrosEnUrl(f)))).toEqual(f);
    expect(filtrosEnUrl(SIN_FILTROS)).toBe("");
    expect(conFiltros(SIN_FILTROS)).toBe(false);
  });
  it("tema, consulta y orden se combinan", () => {
    expect(filtrar(T, { ...SIN_FILTROS, tema: "club" }).map((t) => t.id)).toEqual(["d", "a"]);
    expect(filtrar(T, { ...SIN_FILTROS, tema: "club", orden: "antiguos" }).map((t) => t.id)).toEqual(["a", "d"]);
    expect(filtrar(T, { ...SIN_FILTROS, q: "SONAR" }).map((t) => t.id)).toEqual(["c"]);
    expect(filtrar(T, { ...SIN_FILTROS, q: "ruta", tema: "festival" })).toEqual([]);
  });
  it("con el índice completo se busca también en el texto", () => {
    expect(filtrar(T, { ...SIN_FILTROS, q: "fotografo" }, { b: "berghain portero fotografo berlin" }).map((t) => t.id)).toEqual(["b"]);
  });
  it("los temas van del que más vídeos tiene al que menos", () => {
    expect(temas(T, TIPOS_VIDEO)).toEqual([
      { tipo: "club", n: 2 },
      { tipo: "festival", n: 1 },
      { tipo: "cultura", n: 1 },
    ]);
  });
});

describe("páginas del índice", () => {
  it("las tandas llenan 2, 3, 4 y 6 columnas", () => {
    for (const columnas of [2, 3, 4, 6]) expect(POR_PAGINA % columnas).toBe(0);
  });
  it("cuenta y corta las páginas", () => {
    expect(totalPaginas(0)).toBe(1);
    expect(totalPaginas(POR_PAGINA)).toBe(1);
    expect(totalPaginas(POR_PAGINA + 1)).toBe(2);
    const lista = Array.from({ length: 50 }, (_, i) => i);
    expect(pagina(lista, 1)).toEqual(lista.slice(0, POR_PAGINA));
    expect(pagina(lista, 3)).toEqual([48, 49]);
  });
  it("la paginación salta páginas con puntos y nunca un hueco de una", () => {
    expect(paginasVisibles(2, 2)).toEqual([1, 2]);
    expect(paginasVisibles(2, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(paginasVisibles(2, 6)).toEqual([1, 2, 3, null, 6]);
    expect(paginasVisibles(4, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(paginasVisibles(6, 12)).toEqual([1, null, 5, 6, 7, null, 12]);
  });
});

describe("temas de las fichas", () => {
  it.each(IDIOMAS)("%s nombra todos los temas", (i) => {
    for (const tipo of TIPOS_VIDEO) expect(TEXTOS[i].buscador.temas[tipo]).toBeTruthy();
  });
  it("cada vídeo publicado tiene tema", () => {
    expect(videosPublicados().filter((v) => !v.tipo).map((v) => v.id)).toEqual([]);
  });
  it("una tarjeta no lleva campos vacíos (viaja en el catálogo)", () => {
    for (const v of videosPublicados()) {
      const t = tarjeta(v, "es");
      expect(Object.values(t).every((x) => x !== undefined && x !== "")).toBe(true);
    }
  });
});
