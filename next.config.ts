import type { NextConfig } from "next";
import { IDIOMAS as idiomas, IDIOMA_ORIGINAL as original } from "./src/lib/idiomas.ts";
import { PARAMETRO_LUGAR, URL_ATLAS, URL_HOJA_RUTA } from "./src/lib/mapa.ts";

/** Una precarga en la cabecera `Link` del documento. */
const precarga = (url: string) => `<${url}>; rel=preload; as=fetch; crossorigin=anonymous`;

const desarrollo = process.env.NODE_ENV === "development";
const ID = "[a-z0-9]+";
// Páginas del índice: /pagina/2, /pagina/3… (la 1 es la portada).
const N = "[1-9]\\d{0,3}";

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${desarrollo ? " 'unsafe-eval' https://va.vercel-scripts.com" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  // La web no aloja vídeo ni audio: los reels se ven en Instagram y TikTok.
  "media-src 'none'",
  "connect-src 'self'",
  // Ni atributos on…= ni marcos ni workers: nada de eso hace falta y cierra caminos a un script inyectado.
  "script-src-attr 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join("; ");

const seguridad = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  experimental: { inlineCss: true, globalNotFound: true },
  images: {
    formats: ["image/avif", "image/webp"],
    // Las portadas originales miden 720 px de ancho: un candidato mayor sería el mismo fichero con otro nombre.
    deviceSizes: [640, 720],
    imageSizes: [192, 256, 384],
    qualities: [70],
    minimumCacheTTL: 2678400,
  },
  turbopack: {
    root: import.meta.dirname,
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  // El español no lleva prefijo: / y /videos/:id se reescriben por dentro a /es/… y cualquier /es/… externo vuelve a la URL sin prefijo.
  // Reglas explícitas, sin /:path*, para que ninguna redirección pueda salir del dominio.
  async redirects() {
    const antiguas = ["/videos", "/fuentes", "/correcciones", "/sobre", "/buscar", "/series/:slug"];
    const otros = idiomas.filter((i) => i !== original);
    return [
      ...antiguas.map((source) => ({ source, destination: "/", permanent: false })),
      ...otros.flatMap((i) => antiguas.map((source) => ({ source: `/${i}${source}`, destination: `/${i}`, permanent: false }))),
      { source: `/${original}`, destination: "/", permanent: true },
      { source: `/${original}/videos/:id(${ID})`, destination: "/videos/:id", permanent: true },
      { source: `/${original}/og.png`, destination: "/og.png", permanent: true },
      { source: `/${original}/feed.xml`, destination: "/feed.xml", permanent: true },
      { source: `/${original}/indice.json`, destination: "/indice.json", permanent: true },
      { source: `/${original}/catalogo.json`, destination: "/catalogo.json", permanent: true },
      { source: `/${original}/mapa`, destination: "/mapa", permanent: true },
      { source: "/pagina/1", destination: "/", permanent: true },
      { source: `/${original}/pagina/:n(${N})`, destination: "/pagina/:n", permanent: true },
      ...otros.map((i) => ({ source: `/${i}/pagina/1`, destination: `/${i}`, permanent: true })),
      { source: `/${original}/videos/:id(${ID})/og.png`, destination: "/videos/:id/og.png", permanent: true },
      // Un vídeo retirado lleva a la ficha del que lo sustituye: el 004 (Óscar Mulero) a The Omen (051), que cuenta su historia entera.
      { source: "/videos/mulero", destination: "/videos/omen", permanent: true },
      ...otros.map((i) => ({ source: `/${i}/videos/mulero`, destination: `/${i}/videos/omen`, permanent: true })),
      // Las imágenes sociales cambiaron de nombre: las vistas previas ya guardadas siguen funcionando.
      { source: "/opengraph-image", destination: "/og.png", permanent: true },
      { source: `/videos/:id(${ID})/opengraph-image`, destination: "/videos/:id/og.png", permanent: true },
    ];
  },
  async rewrites() {
    return {
      afterFiles: [
        // En Vercel, la precarga por segmentos de la raíz llega como /index.segments/… y la regla de "/" no la alcanza: caía en el
        // árbol genérico de /[lang] (31 KB) y, al pulsar un enlace a la portada, Next recargaba la página entera.
        { source: "/index.segments/:segmento*", destination: `/${original}.segments/:segmento*` },
        { source: "/", destination: `/${original}` },
        { source: "/og.png", destination: `/${original}/og.png` },
        { source: "/feed.xml", destination: `/${original}/feed.xml` },
        { source: "/indice.json", destination: `/${original}/indice.json` },
        { source: "/catalogo.json", destination: `/${original}/catalogo.json` },
        { source: "/mapa", destination: `/${original}/mapa` },
        { source: `/pagina/:n(${N})`, destination: `/${original}/pagina/:n` },
        { source: `/videos/:id(${ID})`, destination: `/${original}/videos/:id` },
        { source: `/videos/:id(${ID})/og.png`, destination: `/${original}/videos/:id/og.png` },
      ],
    };
  },
  async headers() {
    const sociales = ["/og.png", "/videos/:id/og.png", ...idiomas.flatMap((i) => [`/${i}/og.png`, `/${i}/videos/:id/og.png`])];
    return [
      { source: "/:path*", headers: seguridad },
      { source: "/portadas/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
      // Quien abre /mapa pide la hoja de la Ruta (por donde se abre el mapa) a la vez que el código, no después de
      // arrancarlo. Va en la cabecera del documento y no en la página (preload() o <link>): así no la descargan las páginas
      // que solo precargan un enlace al mapa. Con un lugar en la URL (/mapa?lugar=berghain) el mapa puede abrirse lejos de
      // la Ruta: entonces se adelanta el atlas, que hace falta en cualquier caso y trae el índice de las demás hojas.
      ...["/mapa", ...idiomas.filter((i) => i !== original).map((i) => `/${i}/mapa`)].flatMap((source) => [
        { source, has: [{ type: "query" as const, key: PARAMETRO_LUGAR }], headers: [{ key: "Link", value: precarga(URL_ATLAS) }] },
        { source, missing: [{ type: "query" as const, key: PARAMETRO_LUGAR }], headers: [{ key: "Link", value: precarga(URL_HOJA_RUTA) }] },
      ]),
      // Los ficheros del mapa cambian con cada vídeo en un sitio nuevo (`npm run mapa`) sin cambiar de nombre: se guardan una
      // hora y, pasada, el navegador usa su copia mientras comprueba si hay otra. Son para la propia web.
      {
        source: "/mapas/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=3600, stale-while-revalidate=604800" },
          { key: "X-Robots-Tag", value: "noindex" },
        ],
      },
      // El índice del buscador y el catálogo son para la propia web, no para los resultados de Google.
      ...["/indice.json", "/catalogo.json", ...idiomas.flatMap((i) => [`/${i}/indice.json`, `/${i}/catalogo.json`])].map((source) => ({ source, headers: [{ key: "X-Robots-Tag", value: "noindex" }] })),
      // Imágenes públicas: los lectores RSS y las vistas previas de otras webs deben poder mostrarlas.
      ...["/portadas/:path*", ...sociales].map((source) => ({ source, headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }] })),
    ];
  },
};

export default nextConfig;
