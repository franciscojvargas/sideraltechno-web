// Los ficheros del mapa, pedidos una sola vez por visita. Módulo mínimo y sin dependencias: lo carga toda la web (la
// navegación los adelanta cuando alguien apunta a un enlace al mapa) y no debe arrastrar el resto de src/lib/mapa.ts.
// El número de cada nombre cambia con su formato o su proyección. Su contenido cambia además con cada vídeo en un sitio
// nuevo (`npm run mapa`): por eso el navegador los guarda una hora y, pasada, los usa mientras comprueba si hay otros.

/** El atlas (public/mapas/mundo-1.json): el mundo y las regiones, a poco detalle, y el índice de las hojas de detalle. */
export const URL_ATLAS = "/mapas/mundo-1.json";

/** La hoja de la Ruta (public/mapas/ruta-2.json): Valencia y su entorno con detalle. Es por donde se abre el mapa. */
export const URL_HOJA_RUTA = "/mapas/ruta-2.json";

/** El minimapa de la portada y de las fichas (public/mapas/ruta-mini-2.svg). */
export const URL_MINIMAPA = "/mapas/ruta-mini-2.svg";

const pedidos = new Map<string, Promise<unknown>>();

/** Un JSON del mapa, sin validar (lo valida quien lo dibuja). Si falla, se puede volver a pedir. */
export function pedirMapa(url: string): Promise<unknown> {
  let pedido = pedidos.get(url);
  if (!pedido) {
    pedido = fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url}: ${r.status}`))))
      .catch((e: unknown) => {
        pedidos.delete(url);
        throw e;
      });
    pedidos.set(url, pedido);
  }
  return pedido;
}

/**
 * Adelanta la descarga cuando hay intención de ir al mapa (el cursor sobre su enlace, el dedo que lo pulsa, el foco).
 * `fuera`: el enlace lleva a un lugar que no es de la Ruta; su hoja, la mayor, no hará falta y solo se adelanta el atlas.
 */
export function adelantarMapaBase(fuera = false): void {
  for (const url of fuera ? [URL_ATLAS] : [URL_HOJA_RUTA, URL_ATLAS]) pedirMapa(url).catch(() => {});
}
