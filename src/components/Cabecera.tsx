import { idiomaActual } from "@/lib/idioma-actual";
import { TEXTOS } from "@/lib/textos";
import { Redes } from "./Redes";
import { SelectorIdioma } from "./SelectorIdioma";
import { Wordmark } from "./Wordmark";

export async function Cabecera() {
  const idioma = await idiomaActual();
  return (
    // Con nombre propio en las transiciones de vista: la cabecera no se mueve mientras la página cambia por debajo.
    <header className="cabecera marco flex items-center justify-between gap-4 pb-3 sm:gap-6 sm:pb-5 sm:pt-5" style={{ viewTransitionName: "cabecera" }}>
      <Wordmark />
      <div className="flex items-center gap-3 sm:gap-5">
        <Redes />
        <SelectorIdioma idioma={idioma} etiqueta={TEXTOS[idioma].idioma} />
      </div>
    </header>
  );
}
