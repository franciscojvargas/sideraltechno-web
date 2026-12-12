import type { CSSProperties } from "react";
import { idiomaActual } from "@/lib/idioma-actual";
import { ruta } from "@/lib/idiomas";
import { mailto } from "@/lib/sitio";
import { TEXTOS } from "@/lib/textos";
import { LineaCarga } from "./LineaCarga";
import { Menu } from "./Menu";
import { type EnlaceNav, Navegacion } from "./Navegacion";
import { Redes } from "./Redes";
import { SelectorIdioma } from "./SelectorIdioma";
import { Wordmark } from "./Wordmark";

export async function Cabecera() {
  const idioma = await idiomaActual();
  const t = TEXTOS[idioma];
  const secciones: EnlaceNav[] = [
    { seccion: "videos", href: `${ruta(idioma)}#videos`, texto: t.nav.videos, apoyo: t.menu.videos },
    { seccion: "mapa", href: ruta(idioma, "/mapa"), texto: t.nav.mapa, apoyo: t.menu.mapa },
  ];
  const contacto: EnlaceNav = { href: mailto(), texto: t.nav.contacto, apoyo: t.pie.pregunta };
  return (
    // Con nombre propio en las transiciones de vista: la cabecera no se mueve mientras la página cambia por debajo.
    <header className="cabecera marco flex items-center justify-between gap-4 pb-3 sm:gap-6 sm:pb-5 sm:pt-5" style={{ viewTransitionName: "cabecera" }}>
      <Wordmark />
      {/* Pantallas anchas (y cualquiera sin JS): todo a la vista. En el móvil, lo mismo va en el menú. */}
      <div className="cabecera-ancha hidden items-center gap-3 sm:flex sm:gap-5">
        <Navegacion etiqueta={t.nav.principal} enlaces={secciones} />
        <Redes className="cabecera-redes" />
        <SelectorIdioma idioma={idioma} etiqueta={t.idioma} />
      </div>
      <Menu textos={{ titulo: t.menu.titulo, abrir: t.menu.abrir, cerrar: t.menu.cerrar }} marca={<Wordmark />}>
        <Navegacion etiqueta={t.nav.principal} enlaces={[...secciones, contacto]} enMenu />
        <div className="menu-pie marco">
          <div className="menu-fila" style={{ "--i": 3 } as CSSProperties}>
            <p className="etiqueta">{t.idioma}</p>
            <SelectorIdioma idioma={idioma} etiqueta={t.idioma} />
          </div>
          <div className="menu-fila" style={{ "--i": 4 } as CSSProperties}>
            <p className="etiqueta">{t.menu.redes}</p>
            <Redes className="-mr-2.5" />
          </div>
        </div>
      </Menu>
      <LineaCarga />
    </header>
  );
}
