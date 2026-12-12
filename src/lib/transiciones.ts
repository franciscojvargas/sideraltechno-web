// Transiciones de vista entre páginas (React 19.3 <ViewTransition> y `transitionTypes` de <Link>). El CSS, en globals.css.
// Solo animan los enlaces internos que llevan un tipo. «Atrás» y «Adelante» del navegador y el cambio de idioma no llevan
// ninguno: cambian al instante, y así ninguna portada aterriza fuera de sitio por la restauración del desplazamiento.

/** Hacia una ficha: tarjetas de la rejilla, portadas del héroe, relacionados y el vídeo de una corrección. */
export const A_FICHA = ["a-ficha"];

/** Hacia la portada, el índice o el mapa: el logotipo, la navegación, la miga «Vídeos», «Ver todos» y la paginación. */
export const A_PORTADA = ["a-portada"];

/**
 * `share` de las portadas con nombre: la de la tarjeta (o la del héroe) se convierte en la de la ficha.
 * Solo hacia la ficha; de vuelta, la rejilla suele quedar fuera de la pantalla y la portada volaría hacia ninguna parte.
 */
export const COMPARTE = { "a-ficha": "portada", default: "none" } as const;

/** `enter` y `exit` de cada página (Pagina): la que sale se funde y la que llega sube 8 px mientras aparece. */
export const PAGINA = { "a-ficha": "pagina", "a-portada": "pagina", default: "none" } as const;

/**
 * Nombre de la portada de un vídeo. Tiene que ser único en la página: un nombre repetido anula la transición entera.
 * Por eso lo llevan el héroe, la rejilla del índice (menos la del héroe) y la ficha, y nunca los relacionados.
 */
export const portada = (id: string) => `portada-${id}`;
