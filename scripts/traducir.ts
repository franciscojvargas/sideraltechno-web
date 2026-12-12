// Redacta con Claude la versión en inglés de una ficha: el bloque `en:` que toda ficha publicada necesita para validar.
// Es un borrador para revisar, no una traducción automática que se publique sola: la web sigue siendo estática y
// este script solo se lanza a mano, en local, al preparar una ficha.
//
//   npm run traducir -- <id>               enseña el bloque `en:` propuesto, sin tocar la ficha
//   npm run traducir -- <id> --escribir    lo escribe en content/videos/<id>.md como último campo del YAML
//   npm run traducir -- <id> --escribir --rehacer    sustituye la traducción que la ficha ya tenga
//
// Credenciales: ANTHROPIC_API_KEY en el entorno o en un fichero .env.claude (no se sube: .gitignore), o una sesión
// de `ant auth login`. Cada ficha cuesta unos céntimos. A Claude se le manda solo lo que se lee en la página (título,
// serie, resumen, cifras, créditos, correcciones y texto): ni el guion, ni las fuentes, ni lo no dicho, ni el lugar.
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import matter from "gray-matter";
import { VideoFrontmatterSchema } from "../src/lib/schema.ts";
import { type Traduccion, EsquemaTraduccion, aYaml, arreglo, comprobar, glosarioDeSeries, leerFicha, peticion, ponerEn, sistema } from "./traduccion.ts";

const MODELO = "claude-opus-5-5";
/** Fichas publicadas que sirven de ejemplo: la ficha modelo y una con créditos de imágenes y citas. */
const EJEMPLOS = ["florida", "actv"];
const RAIZ = path.join(import.meta.dirname, "..");
const FICHAS = path.join(RAIZ, "content", "videos");

// La clave puede estar en .env.claude, que no se sube. No se usa .env.local: ese lo lee también Next al construir la web.
try {
  process.loadEnvFile(path.join(RAIZ, ".env.claude"));
} catch {
  // Sin fichero: las credenciales salen del entorno o de `ant auth login`.
}

const args = process.argv.slice(2);
const id = args.find((a) => !a.startsWith("--"));
const escribir = args.includes("--escribir");
const rehacer = args.includes("--rehacer");
const desconocidas = args.filter((a) => a.startsWith("--") && !["--escribir", "--rehacer"].includes(a));

function fin(mensaje: string): never {
  console.error(`Error: ${mensaje}`);
  process.exit(1);
}

if (!id || desconocidas.length) fin(`uso: npm run traducir -- <id> [--escribir] [--rehacer]${desconocidas.length ? ` (no conozco ${desconocidas.join(", ")})` : ""}`);
// El id acaba en una ruta de fichero: solo letras y cifras, como en el esquema de las fichas.
if (!/^[a-z0-9]+$/.test(id)) fin("el id de una ficha solo lleva minúsculas y cifras");
const fichero = path.join(FICHAS, `${id}.md`);
if (!fs.existsSync(fichero)) fin(`no existe content/videos/${id}.md`);

const bruto = fs.readFileSync(fichero, "utf8");
const { original, en: anterior } = leerFicha(bruto);
if (anterior && escribir && !rehacer) fin(`${id} ya tiene traducción: añade --rehacer para sustituirla`);

// Las series ya traducidas y los ejemplos salen de las demás fichas. No se leen con content.ts, que valida todas: la
// que se va a traducir, si está publicada y aún no tiene `en:`, no validaría.
const otras = fs
  .readdirSync(FICHAS)
  .filter((f) => f.endsWith(".md") && f !== `${id}.md`)
  .sort()
  .map((f) => ({ id: f.slice(0, -3), bruto: fs.readFileSync(path.join(FICHAS, f), "utf8") }));
const ejemplos = EJEMPLOS.flatMap((e) => {
  const ficha = otras.find((o) => o.id === e);
  const leida = ficha && leerFicha(ficha.bruto);
  return leida?.en ? [{ original: leida.original, en: leida.en }] : [];
});
if (!ejemplos.length) fin(`no encuentro ninguna ficha de ejemplo con traducción (${EJEMPLOS.join(", ")})`);

const client = new Anthropic();
const instrucciones = sistema(glosarioDeSeries(otras.map((o) => o.bruto)), ejemplos);

/** Una petición a Claude: un solo mensaje, y de vuelta la traducción con la forma del esquema. */
async function pedir(mensaje: string): Promise<Traduccion> {
  const respuesta = await client.beta.messages.parse({
    model: MODELO,
    max_tokens: 16000,
    // Si Claude Opus 5.5 declina la petición, la API la repite ella misma en el modelo de respaldo que corresponda.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    // Las instrucciones y los ejemplos no cambian entre fichas: se guardan en caché al traducir varias seguidas.
    system: [{ type: "text", text: instrucciones, cache_control: { type: "ephemeral" } }],
    output_config: { effort: "high", format: betaZodOutputFormat(EsquemaTraduccion) },
    messages: [{ role: "user", content: mensaje }],
  });
  const u = respuesta.usage;
  console.error(`  ${respuesta.model}: ${u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0)} tokens de entrada (${u.cache_read_input_tokens ?? 0} de caché), ${u.output_tokens} de salida`);
  if (respuesta.stop_reason === "refusal") fin(`Claude ha declinado traducir esta ficha${respuesta.stop_details?.explanation ? `: ${respuesta.stop_details.explanation}` : "."}`);
  if (respuesta.stop_reason === "max_tokens") fin("la traducción se ha cortado por longitud; la ficha es más larga de lo que este script espera");
  if (!respuesta.parsed_output) fin("la respuesta no trae una traducción con la forma esperada");
  return respuesta.parsed_output;
}

let en: Traduccion;
let revision: ReturnType<typeof comprobar>;
try {
  console.error(`Traduciendo ${id} con ${MODELO}…`);
  en = await pedir(peticion(original));
  revision = comprobar(original, en);
  if (revision.errores.length) {
    // Un solo intento de arreglo: lo que falla se puede contar (un resumen largo, una cifra de menos, un enlace perdido).
    console.error(`  Hay que corregir: ${revision.errores.join("; ")}`);
    en = await pedir(arreglo(original, en, revision.errores));
    revision = comprobar(original, en);
  }
} catch (e) {
  if (e instanceof Anthropic.AuthenticationError) fin("Claude no acepta las credenciales. Pon ANTHROPIC_API_KEY en el entorno o en .env.claude, o entra con `ant auth login`.");
  if (e instanceof Anthropic.PermissionDeniedError) fin(`la clave no tiene permiso para usar ${MODELO} (${e.message})`);
  if (e instanceof Anthropic.RateLimitError) fin("se ha llegado al límite de peticiones; espera un momento y vuelve a lanzarlo");
  if (e instanceof Anthropic.APIConnectionError) fin("no se ha podido conectar con la API de Claude");
  if (e instanceof Anthropic.APIError) fin(`la API de Claude ha respondido ${e.status ?? "con un error"}: ${e.message}`);
  // Sin ninguna credencial, el SDK falla antes de enviar nada (con un error suyo que no es de la API).
  if (e instanceof Anthropic.AnthropicError) fin(`no hay credenciales para la API de Claude: pon ANTHROPIC_API_KEY en el entorno o en .env.claude, o entra con \`ant auth login\`. (${e.message})`);
  throw e;
}

for (const aviso of revision.avisos) console.error(`  Aviso: ${aviso}`);
if (revision.errores.length) {
  console.log(aYaml(en));
  fin(`la traducción no cumple y no se escribe: ${revision.errores.join("; ")}`);
}

if (!escribir) {
  console.log(aYaml(en));
  console.error(`\nEs un borrador: léelo junto al original. Para escribirlo en la ficha: npm run traducir -- ${id} --escribir${anterior ? " --rehacer" : ""}`);
} else {
  const nueva = ponerEn(bruto, en);
  // La ficha entera tiene que seguir validando con su traducción puesta.
  const valida = VideoFrontmatterSchema.safeParse(matter(nueva).data);
  if (!valida.success) fin(`la ficha no valida con la traducción: ${valida.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  fs.writeFileSync(fichero, nueva);
  console.error(`Escrito en content/videos/${id}.md. Es un borrador: revísalo con el original delante y pasa «npm run comprobar».`);
}
