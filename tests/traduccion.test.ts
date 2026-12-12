import { readFileSync, readdirSync } from "node:fs";
import matter from "gray-matter";
import { describe, expect, it } from "vitest";
import { type Traduccion, RESUMEN_MAXIMO, aYaml, arreglo, comprobar, glosarioDeSeries, leerFicha, peticion, ponerEn, sistema } from "../scripts/traduccion";
import { VideoFrontmatterSchema } from "../src/lib/schema";

// La traducción de fichas con Claude (scripts/traducir.ts): todo lo que no es la llamada a la API. Las fichas publicadas,
// con su traducción ya revisada, son el banco de pruebas: lo que el script comprueba y escribe tiene que valer para todas.

const DIR = "content/videos";
const fichas = readdirSync(DIR)
  .filter((f) => f.endsWith(".md"))
  .sort()
  .map((f) => ({ id: f.slice(0, -3), bruto: readFileSync(`${DIR}/${f}`, "utf8") }));
const ficha = (id: string) => fichas.find((f) => f.id === id)!.bruto;
const leida = (id: string) => leerFicha(ficha(id)) as { original: ReturnType<typeof leerFicha>["original"]; en: Traduccion };

describe("lo que se manda a traducir", () => {
  const florida = leida("florida");

  it("es lo que se lee en la página: ni el guion, ni las fuentes, ni lo no dicho, ni el lugar", () => {
    expect(Object.keys(florida.original).sort()).toEqual(["cifras", "correcciones", "creditos", "cuerpo", "resumen", "serie", "titulo"]);
    const enviado = peticion(florida.original);
    const datos = matter(ficha("florida")).data as { guion: { texto: string }[]; fuentes: { clave: string; url?: string }[]; lugar: { lat: number }; instagram: string };
    expect(datos.guion.length).toBeGreaterThan(0);
    for (const linea of datos.guion.slice(0, 3)) expect(enviado).not.toContain(linea.texto);
    for (const f of datos.fuentes) expect(enviado).not.toContain(`"${f.clave}"`);
    expect(enviado).not.toContain(String(datos.lugar.lat));
    expect(enviado).not.toContain(datos.instagram);
    // Las cifras van sin su fuente: solo el dato y su frase.
    expect(Object.keys(florida.original.cifras[0])).toEqual(["dato", "texto"]);
  });
  it("lee la traducción que la ficha ya tiene, con lo que no tiene como null o lista vacía", () => {
    expect(florida.en.titulo).toBe("Florida 135: Spain's most important club?");
    expect(florida.en.serie).toBe("Spanish scene · Clubs");
    expect(florida.en.creditos.imagenes).toEqual([]);
    expect(florida.en.creditos.voz).toBeNull();
    expect(florida.en.cuerpo.startsWith("Florida 135 is a nightclub in Fraga")).toBe(true);
  });
  it("una ficha sin YAML o sin texto no se manda", () => {
    expect(() => leerFicha("solo texto")).toThrow();
    expect(() => leerFicha("---\ntitulo: Hola\nresumen: Un resumen cualquiera\n---\n")).toThrow();
  });
  it("las instrucciones llevan las series ya traducidas y los ejemplos, y no cambian de una vez a otra", () => {
    const series = glosarioDeSeries(fichas.map((f) => f.bruto));
    expect(series).toContainEqual(["Escena española · Ruta del Bakalao", "Spanish scene · Ruta del Bakalao"]);
    expect(series.map(([es]) => es)).toEqual([...series.map(([es]) => es)].sort((a, b) => a.localeCompare(b, "es")));
    const ejemplos = [leida("florida"), leida("actv")];
    const texto = sistema(series, ejemplos);
    // El mismo texto, byte a byte, aunque las fichas lleguen en otro orden: es lo que deja guardarlo en caché.
    expect(sistema(glosarioDeSeries(fichas.map((f) => f.bruto).reverse()), ejemplos)).toBe(texto);
    expect(texto).toContain(`${RESUMEN_MAXIMO} characters`);
    expect(texto).toContain("Florida 135 is a nightclub in Fraga");
    expect(texto).not.toMatch(/\b20\d\d-\d\d-\d\dT/);
  });
  it("el arreglo es una petición entera: la ficha, el borrador y lo que falla", () => {
    const texto = arreglo(florida.original, florida.en, ["el resumen tiene 190 caracteres y caben 160"]);
    expect(texto).toContain(peticion(florida.original));
    expect(texto).toContain(florida.en.titulo);
    expect(texto).toContain("- el resumen tiene 190 caracteres y caben 160");
  });
});

describe("lo que se comprueba al volver", () => {
  it("las traducciones publicadas, ya revisadas a mano, pasan sin errores", () => {
    for (const f of fichas) {
      const { original, en } = leerFicha(f.bruto);
      expect(en, f.id).not.toBeNull();
      expect(comprobar(original, en!).errores, f.id).toEqual([]);
    }
  });
  it("avisa de lo que falta, sobra o no cabe", () => {
    const { original, en } = leida("chocolate");
    const con = (cambios: Partial<Traduccion>) => comprobar(original, { ...en, ...cambios }).errores.join(" | ");
    expect(con({ cifras: en.cifras.slice(1) })).toMatch(/cifras: el original tiene \d+ y la traducción \d+/);
    expect(con({ resumen: "x".repeat(RESUMEN_MAXIMO + 1) })).toContain(`caben ${RESUMEN_MAXIMO}`);
    expect(con({ serie: null })).toContain("falta la serie");
    expect(con({ cuerpo: "Too short." })).toContain("demasiado corto");
    expect(con({ creditos: { ...en.creditos, musica: null, otros: [...en.creditos.otros, "An invented credit."] } })).toMatch(/otros créditos|crédito «musica»/);
    expect(con({ correcciones: [{ error: "An invented mistake.", correccion: "And its fix." }] })).toContain("correcciones");
  });
  it("un enlace perdido, cambiado o inventado es un error", () => {
    const original = { ...leida("florida").original, cuerpo: `${"Texto. ".repeat(40)}Más en [la web](https://ejemplo.org/a).` };
    const en = { ...leida("florida").en, cuerpo: `${"Text. ".repeat(40)}More on [the website](https://ejemplo.org/a).` };
    expect(comprobar(original, en).errores).toEqual([]);
    expect(comprobar(original, { ...en, cuerpo: en.cuerpo.replace("https://ejemplo.org/a", "https://ejemplo.org/b") }).errores.join(" ")).toMatch(/faltan enlaces.*hay enlaces que el original no tiene/);
    expect(comprobar(original, { ...en, cuerpo: "Text. ".repeat(40) }).errores.join(" ")).toContain("faltan enlaces del original: https://ejemplo.org/a");
  });
  it("las comillas « », una exclamación de más o un número distinto en un dato son avisos, no errores", () => {
    const { original, en } = leida("chocolate");
    const r = comprobar(original, { ...en, titulo: "«Chocolate»!", cifras: en.cifras.map((c, i) => (i === 0 ? { ...c, dato: "1982" } : c)) });
    expect(r.errores).toEqual([]);
    expect(r.avisos.join(" | ")).toMatch(/comillas « ».*exclamación.*cifra 1/);
  });
});

describe("cómo se escribe en la ficha", () => {
  it("cada traducción publicada se escribe y se vuelve a leer igual, y la ficha sigue validando", () => {
    for (const f of fichas) {
      const { en } = leerFicha(f.bruto);
      const nueva = ponerEn(f.bruto, en!);
      expect(leerFicha(nueva).en, f.id).toEqual(en);
      expect(VideoFrontmatterSchema.safeParse(matter(nueva).data).success, f.id).toBe(true);
      // Solo cambia el bloque en:: el resto del YAML y el texto en español quedan como estaban.
      const sinEn = (t: string) => t.replace(/\nen:\n[\s\S]*?\n---\n/, "\n---\n");
      expect(sinEn(nueva), f.id).toBe(sinEn(f.bruto));
    }
  });
  it("el bloque va al final del YAML, con la forma de la ficha modelo", () => {
    const yaml = aYaml(leida("florida").en);
    expect(yaml.split("\n").slice(0, 4)).toEqual(["en:", '  titulo: "Florida 135: Spain\'s most important club?"', '  serie: "Spanish scene · Clubs"', expect.stringMatching(/^ {2}resumen: "/)]);
    expect(yaml).toContain("\n  cuerpo: |\n    Florida 135 is a nightclub in Fraga");
    const sin = ficha("florida").replace(/\nen:\n[\s\S]*?\n---\n/, "\n---\n");
    expect(leerFicha(sin).en).toBeNull();
    const con = ponerEn(sin, leida("florida").en);
    expect(con.split("\n---\n")[0].split("\n").findLast((l) => /^\S/.test(l))).toBe("en:");
    // Y una ficha que ya la tenía se queda con una sola.
    expect(ponerEn(con, leida("florida").en).match(/^en:$/gm)).toHaveLength(1);
  });
  it("lo que haría un YAML ambiguo (comillas, dos puntos, almohadillas, saltos de línea) se escribe sin romperlo", () => {
    const en: Traduccion = {
      titulo: 'A "quoted": title # with a hash',
      serie: null,
      resumen: "Yes: no, null, 1984 and a backslash \\ in one summary that is long enough.",
      cifras: [{ dato: "- 12:30", texto: "A line\nbreak, a tab\tand “curly” quotes." }],
      correcciones: [{ error: "{braces}", correccion: "[brackets] & *stars*" }],
      creditos: { imagenes: ["Photo: someone, CC BY-SA 4.0."], musica: null, mapa: "Map: © OpenStreetMap contributors (ODbL).", voz: null, otros: [] },
      cuerpo: `## A heading\n\n${"A paragraph with a [link](https://ejemplo.org/x?a=1&b=2) and a colon: here. ".repeat(4).trim()}\n\n- a list item\n  indented: text\n\n---\n\nAfter a rule.`,
    };
    const nueva = ponerEn(ficha("florida"), en);
    expect(leerFicha(nueva).en).toEqual(en);
    expect(matter(nueva).content.trim()).toBe(matter(ficha("florida")).content.trim());
  });
});
