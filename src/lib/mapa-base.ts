// El mapa base de /mapa, pedido una sola vez por visita. Módulo mínimo y sin dependencias: lo carga toda la web (la
// navegación lo adelanta cuando alguien apunta a un enlace al mapa) y no debe arrastrar el resto de src/lib/mapa.ts.

/** Dónde se sirve el mapa base (public/mapas/ruta-1.json). El número cambia con el formato: es la clave de su caché. */
export const URL_MAPA_BASE = "/mapas/ruta-1.json";

/** El minimapa de la portada (public/mapas/ruta-mini-1.svg): mismo origen de datos, misma regla para el número. */
export const URL_MINIMAPA = "/mapas/ruta-mini-1.svg";

let pedido: Promise<unknown> | null = null;

/** El JSON del mapa base, sin validar (lo valida quien lo dibuja). Si falla, se puede volver a pedir. */
export function pedirMapaBase(): Promise<unknown> {
  return (pedido ??= fetch(URL_MAPA_BASE)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${URL_MAPA_BASE}: ${r.status}`))))
    .catch((e: unknown) => {
      pedido = null;
      throw e;
    }));
}

/** Adelanta la descarga cuando hay intención de ir al mapa (el cursor sobre su enlace, el dedo que lo pulsa, el foco). */
export function adelantarMapaBase(): void {
  pedirMapaBase().catch(() => {});
}
