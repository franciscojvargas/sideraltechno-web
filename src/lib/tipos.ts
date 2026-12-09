// Los temas del índice: el campo «tipo» de cada ficha. Sin dependencias, porque lo usan el esquema, el servidor y el buscador.
// Un tipo nuevo necesita su nombre en src/lib/textos.ts (buscador.temas, en cada idioma); las pruebas lo vigilan.
export const TIPOS_VIDEO = ["club", "festival", "escena", "cultura", "dj", "artista", "correccion", "homenaje"] as const;

export type TipoVideo = (typeof TIPOS_VIDEO)[number];

export function esTipo(valor: unknown): valor is TipoVideo {
  return typeof valor === "string" && (TIPOS_VIDEO as readonly string[]).includes(valor);
}
