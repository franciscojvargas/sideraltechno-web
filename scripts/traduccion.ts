// La traducción de una ficha al inglés (el bloque `en:`), sin la llamada a Claude: qué se manda a traducir, con qué
// instrucciones, cómo se comprueba lo que vuelve y cómo se escribe en la ficha. Lo usa scripts/traducir.ts y lo prueba
// tests/traduccion.test.ts. Va fuera de src/ a propósito: Tailwind saca clases de cualquier palabra que encuentre allí.
import matter from "gray-matter";
import { z } from "zod";

/** Lo que se traduce de una ficha: lo que se lee en su página. El guion, las fuentes, lo no dicho y el lugar no se traducen. */
export type Original = {
  titulo: string;
  serie: string | null;
  resumen: string;
  cifras: { dato: string; texto: string }[];
  correcciones: { error: string; correccion: string }[];
  creditos: { imagenes: string[]; musica: string | null; mapa: string | null; voz: string | null; otros: string[] };
  cuerpo: string;
};

/**
 * La forma en que Claude devuelve la traducción. Todos los campos son obligatorios (lo que la ficha no tiene vuelve como
 * null o como lista vacía): así la salida estructurada no puede saltarse ninguno.
 */
export const EsquemaTraduccion = z.object({
  titulo: z.string(),
  serie: z.string().nullable(),
  resumen: z.string(),
  cifras: z.array(z.object({ dato: z.string(), texto: z.string() })),
  correcciones: z.array(z.object({ error: z.string(), correccion: z.string() })),
  creditos: z.object({
    imagenes: z.array(z.string()),
    musica: z.string().nullable(),
    mapa: z.string().nullable(),
    voz: z.string().nullable(),
    otros: z.array(z.string()),
  }),
  cuerpo: z.string(),
});
export type Traduccion = z.infer<typeof EsquemaTraduccion>;

/** El resumen es la descripción que enseña Google: corta hacia los 160 caracteres. */
export const RESUMEN_MAXIMO = 160;

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;
const texto = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "") : []);
const objeto = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Lee una ficha: lo que hay que traducir y, si ya la tiene, su traducción. Falla si le falta algo imprescindible. */
export function leerFicha(bruto: string): { original: Original; en: Traduccion | null } {
  if (!FRONTMATTER.test(bruto)) throw new Error("la ficha no empieza por un bloque YAML entre ---");
  const { data, content } = matter(bruto);
  const titulo = texto(data.titulo);
  const resumen = texto(data.resumen);
  const cuerpo = content.trim();
  if (!titulo || !resumen || !cuerpo) throw new Error("a la ficha le falta el título, el resumen o el texto");
  const pares = (v: unknown, a: string, b: string) =>
    (Array.isArray(v) ? v : []).map(objeto).flatMap((o) => {
      const [x, y] = [texto(o[a]), texto(o[b])];
      return x && y ? [[x, y] as const] : [];
    });
  const creditos = objeto(data.creditos);
  const original: Original = {
    titulo,
    serie: texto(data.serie),
    resumen,
    cifras: pares(data.cifras, "dato", "texto").map(([dato, t]) => ({ dato, texto: t })),
    correcciones: pares(data.correcciones, "error", "correccion").map(([error, correccion]) => ({ error, correccion })),
    creditos: { imagenes: lista(creditos.imagenes), musica: texto(creditos.musica), mapa: texto(creditos.mapa), voz: texto(creditos.voz), otros: lista(creditos.otros) },
    cuerpo,
  };
  const en = EsquemaTraduccion.safeParse(normalizar(objeto(data.en)));
  return { original, en: data.en === undefined || !en.success ? null : en.data };
}

/** Un bloque `en:` tal como está en la ficha (sin los campos que no tiene), con la forma completa del esquema. */
function normalizar(en: Record<string, unknown>): unknown {
  const creditos = objeto(en.creditos);
  return {
    ...en,
    serie: texto(en.serie),
    cifras: en.cifras ?? [],
    correcciones: en.correcciones ?? [],
    creditos: { imagenes: lista(creditos.imagenes), musica: texto(creditos.musica), mapa: texto(creditos.mapa), voz: texto(creditos.voz), otros: lista(creditos.otros) },
    cuerpo: typeof en.cuerpo === "string" ? en.cuerpo.trim() : en.cuerpo,
  };
}

/** Las series que ya tienen traducción, de las fichas publicadas: la misma serie se llama igual en todas. */
export function glosarioDeSeries(fichas: string[]): [es: string, en: string][] {
  const series = new Map<string, string>();
  for (const bruto of fichas) {
    const { data } = matter(bruto);
    const [es, en] = [texto(data.serie), texto(objeto(data.en).serie)];
    if (es && en && !series.has(es)) series.set(es, en);
  }
  return [...series].sort(([a], [b]) => a.localeCompare(b, "es"));
}

// ── Lo que se le pide a Claude ────────────────────────────────────────────────────────────────────────────────────────

const INSTRUCCIONES = `You translate the public page of a short video about techno and club culture from Spanish into British English, for sideraltechno.com. The page is the documented version of the video: every figure cites a source, and what the sources do not agree on is said as a doubt. People who do not read Spanish, and search engines, will read your translation in place of the original, so it has to say what the Spanish says: no more and no less.

What that means in practice:
- Be faithful. Same facts, same order, same paragraphs and headings. Nothing added, nothing dropped, nothing made more certain: a hedge stays a hedge («según X» is “according to X”, «hacia 1980» is “around 1980”).
- Names of clubs, festivals, people, labels and works are not translated. Places take their usual English name when they have one (Berlin, Seville) and otherwise stay as the Spanish text writes them. Authors and licences in the credits (CC BY-SA 4.0) stay as they are.
- Plain British English in the register of the examples: one idea per sentence, no exclamation marks, nothing promotional. Dates in British order (19 September 2026) and numbers in English format (1,500).
- Quotations take “ ” instead of « ».
- Keep the Markdown as it is: headings, emphasis and links. Every URL in the Spanish text appears, unchanged, in the English text.
- "resumen" is the description search engines show: ${RESUMEN_MAXIMO} characters at most, spaces included.
- "cifras" are the same entries in the same order: "dato" is a short label (a year, a number, a few words) and "texto" is its sentence.
- "creditos" and "correcciones": translate the entries that exist, in the same order. Where the original has null or an empty list, return null or an empty list.
- "serie": when the Spanish series is in the list of series below, use that translation exactly. Otherwise translate it following the same pattern.

You receive the Spanish page as JSON and return the English page with the same fields.`;

/**
 * El mensaje de sistema: las instrucciones, las series ya traducidas y fichas publicadas como ejemplo. No cambia de una
 * ficha a otra (va en orden fijo y sin fechas), así que el prefijo se puede guardar en caché al traducir varias seguidas.
 */
export function sistema(series: [string, string][], ejemplos: { original: Original; en: Traduccion }[]): string {
  const glosario = series.length ? `Series already translated:\n${series.map(([es, en]) => `- ${JSON.stringify(es)} → ${JSON.stringify(en)}`).join("\n")}` : "No series has been translated yet.";
  const muestras = ejemplos.map(({ original, en }, n) => `Example ${n + 1}, Spanish page:\n${JSON.stringify(original, null, 2)}\n\nExample ${n + 1}, English page:\n${JSON.stringify(en, null, 2)}`);
  return [INSTRUCCIONES, glosario, ...muestras].join("\n\n");
}

/** La ficha que hay que traducir, como se le manda a Claude. */
export const peticion = (original: Original) => `Spanish page:\n${JSON.stringify(original, null, 2)}`;

/**
 * La petición de arreglo: la ficha, el borrador que no cumple y lo que le falla. Es una conversación nueva, no la
 * continuación de la anterior: así no hay que reenviar su respuesta (ni decidir qué bloques de ella se pueden reenviar).
 */
export const arreglo = (original: Original, borrador: Traduccion, errores: string[]) =>
  `${peticion(original)}\n\nA draft of the English page:\n${JSON.stringify(borrador, null, 2)}\n\nA check in code found these problems in the draft (the check reports in Spanish):\n${errores.map((e) => `- ${e}`).join("\n")}\n\nReturn the whole English page with those problems fixed and nothing else changed.`;

// ── Comprobar lo que vuelve ───────────────────────────────────────────────────────────────────────────────────────────

const urls = (t: string) => [...new Set(t.match(/https?:\/\/[^\s)>\]"”»]+/g) ?? [])].sort();
const cifrasDe = (t: string) => (t.match(/\d[\d.,]*\d|\d/g) ?? []).map((n) => n.replace(/[.,]/g, "")).sort();
const titulos = (t: string) => (t.match(/^#{1,6}\s/gm) ?? []).length;
const parrafos = (t: string) => t.split(/\n\s*\n/).filter((p) => p.trim() !== "").length;

/**
 * Lo que la traducción tiene que cumplir y se puede comprobar sin leerla: que no falte ni sobre nada. `errores` impiden
 * escribirla en la ficha; `avisos` son cosas que conviene mirar a mano. Que diga lo mismo que el original lo decide quien la revisa.
 */
export function comprobar(original: Original, en: Traduccion): { errores: string[]; avisos: string[] } {
  const errores: string[] = [];
  const avisos: string[] = [];
  const igual = (que: string, es: number, ing: number) => {
    if (es !== ing) errores.push(`${que}: el original tiene ${es} y la traducción ${ing}`);
  };
  if (!en.titulo.trim()) errores.push("falta el título");
  if (en.cuerpo.trim().length < 200) errores.push("el texto en inglés es demasiado corto");
  if (en.resumen.length > RESUMEN_MAXIMO) errores.push(`el resumen tiene ${en.resumen.length} caracteres y caben ${RESUMEN_MAXIMO}`);
  if (en.resumen.length < 20) errores.push("el resumen es demasiado corto");
  if ((original.serie === null) !== (en.serie === null)) errores.push(original.serie === null ? "la ficha no tiene serie y la traducción sí" : "falta la serie");
  igual("cifras", original.cifras.length, en.cifras.length);
  igual("correcciones", original.correcciones.length, en.correcciones.length);
  igual("créditos de imágenes", original.creditos.imagenes.length, en.creditos.imagenes.length);
  igual("otros créditos", original.creditos.otros.length, en.creditos.otros.length);
  for (const clave of ["musica", "mapa", "voz"] as const) {
    if ((original.creditos[clave] === null) !== (en.creditos[clave] === null)) errores.push(`crédito «${clave}»: ${original.creditos[clave] === null ? "el original no lo tiene y la traducción sí" : "falta en la traducción"}`);
  }
  const [aqui, alli] = [urls(original.cuerpo), urls(en.cuerpo)];
  const faltan = aqui.filter((u) => !alli.includes(u));
  const sobran = alli.filter((u) => !aqui.includes(u));
  if (faltan.length) errores.push(`faltan enlaces del original: ${faltan.join(", ")}`);
  if (sobran.length) errores.push(`hay enlaces que el original no tiene: ${sobran.join(", ")}`);
  igual("títulos de apartado (#)", titulos(original.cuerpo), titulos(en.cuerpo));
  if (parrafos(original.cuerpo) !== parrafos(en.cuerpo)) avisos.push(`el original tiene ${parrafos(original.cuerpo)} párrafos y la traducción ${parrafos(en.cuerpo)}`);

  const todo = [en.titulo, en.serie ?? "", en.resumen, ...en.cifras.flatMap((c) => [c.dato, c.texto]), ...en.correcciones.flatMap((c) => [c.error, c.correccion]), ...en.creditos.imagenes, ...en.creditos.otros, en.cuerpo].join("\n");
  if (/[«»]/.test(todo)) avisos.push("quedan comillas « » (en inglés van “ ”)");
  const delOriginal = [original.titulo, original.resumen, original.cuerpo, ...original.cifras.map((c) => c.texto)].join("\n");
  if (todo.includes("!") && !delOriginal.includes("!")) avisos.push("hay una exclamación que el original no tiene");
  // Los números de cada dato: «6-nov-2004» y “6 Nov 2004” llevan los mismos; «1.500» y “1,500”, también.
  original.cifras.slice(0, en.cifras.length).forEach((c, i) => {
    if (cifrasDe(c.dato).join(" ") !== cifrasDe(en.cifras[i].dato).join(" ")) avisos.push(`cifra ${i + 1}: «${c.dato}» se ha traducido como “${en.cifras[i].dato}” y los números no coinciden`);
  });
  return { errores, avisos };
}

// ── Escribirla en la ficha ────────────────────────────────────────────────────────────────────────────────────────────

/** El bloque `en:` con la forma de content/videos/florida.md: cadenas entre comillas y el texto como bloque literal. */
export function aYaml(en: Traduccion): string {
  const c = (s: string) => JSON.stringify(s.trim());
  const lineas = ["en:", `  titulo: ${c(en.titulo)}`];
  if (en.serie) lineas.push(`  serie: ${c(en.serie)}`);
  lineas.push(`  resumen: ${c(en.resumen)}`);
  if (en.cifras.length) {
    lineas.push("  cifras:");
    for (const { dato, texto: t } of en.cifras) lineas.push(`    - dato: ${c(dato)}`, `      texto: ${c(t)}`);
  }
  if (en.correcciones.length) {
    lineas.push("  correcciones:");
    for (const { error, correccion } of en.correcciones) lineas.push(`    - error: ${c(error)}`, `      correccion: ${c(correccion)}`);
  }
  const creditos: string[] = [];
  if (en.creditos.imagenes.length) creditos.push("    imagenes:", ...en.creditos.imagenes.map((i) => `      - ${c(i)}`));
  if (en.creditos.musica) creditos.push(`    musica: ${c(en.creditos.musica)}`);
  if (en.creditos.mapa) creditos.push(`    mapa: ${c(en.creditos.mapa)}`);
  if (en.creditos.voz) creditos.push(`    voz: ${c(en.creditos.voz)}`);
  if (en.creditos.otros.length) creditos.push("    otros:", ...en.creditos.otros.map((o) => `      - ${c(o)}`));
  if (creditos.length) lineas.push("  creditos:", ...creditos);
  lineas.push("  cuerpo: |");
  for (const linea of en.cuerpo.trim().split("\n")) lineas.push(linea.trim() === "" ? "" : `    ${linea.replace(/\s+$/, "")}`);
  return lineas.join("\n");
}

/**
 * La ficha con el bloque `en:` puesto como último campo del YAML. Si ya tenía uno, lo sustituye. Comprueba que, al
 * volver a leerla, la traducción es la misma que se quiso escribir: un YAML mal formado no llega al disco.
 */
export function ponerEn(bruto: string, en: Traduccion): string {
  const m = FRONTMATTER.exec(bruto);
  if (!m) throw new Error("la ficha no empieza por un bloque YAML entre ---");
  const yaml = m[1].split("\n");
  const desde = yaml.findIndex((l) => /^en:\s*$/.test(l));
  if (desde >= 0) {
    // El bloque anterior llega hasta la siguiente clave de primer nivel (o hasta el final).
    const siguiente = yaml.findIndex((l, i) => i > desde && /^[^\s#]/.test(l));
    yaml.splice(desde, (siguiente < 0 ? yaml.length : siguiente) - desde);
  }
  while (yaml.length && yaml.at(-1)!.trim() === "") yaml.pop();
  const nueva = `---\n${yaml.join("\n")}\n${aYaml(en)}\n---\n${bruto.slice(m[0].length)}`;
  const leida = leerFicha(nueva).en;
  if (JSON.stringify(leida) !== JSON.stringify(limpia(en))) throw new Error("el bloque en: no se lee igual que se escribió (revisa caracteres raros en la traducción)");
  return nueva;
}

/** La traducción como queda tras escribirla: sin espacios sobrantes y con lo vacío como null. */
function limpia(en: Traduccion): Traduccion {
  const t = (s: string | null) => (s === null || s.trim() === "" ? null : s.trim());
  return {
    titulo: en.titulo.trim(),
    serie: t(en.serie),
    resumen: en.resumen.trim(),
    cifras: en.cifras.map((c) => ({ dato: c.dato.trim(), texto: c.texto.trim() })),
    correcciones: en.correcciones.map((c) => ({ error: c.error.trim(), correccion: c.correccion.trim() })),
    creditos: { imagenes: en.creditos.imagenes.map((i) => i.trim()), musica: t(en.creditos.musica), mapa: t(en.creditos.mapa), voz: t(en.creditos.voz), otros: en.creditos.otros.map((o) => o.trim()) },
    cuerpo: en.cuerpo
      .trim()
      .split("\n")
      .map((l) => l.replace(/\s+$/, ""))
      .join("\n"),
  };
}
