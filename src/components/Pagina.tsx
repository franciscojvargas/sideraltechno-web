import { type ReactNode, ViewTransition } from "react";
import { PAGINA } from "@/lib/transiciones";
import { Pie } from "./Pie";

/**
 * Envuelve el contenido de cada page.tsx con su <main> y el pie (no van en el layout, que no se desmonta al navegar).
 * Con un enlace de tipo `a-ficha` o `a-portada`, la página que sale se funde y la que llega sube 8 px. El pie va dentro:
 * fuera, cambiaría de sitio de golpe y React tendría que animar la raíz. Sin tipo (atrás, adelante, idioma), nada se mueve.
 */
export function Pagina({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={PAGINA} exit={PAGINA} default="none">
      <main id="contenido" className="flex-1">
        {children}
      </main>
      <Pie />
    </ViewTransition>
  );
}
