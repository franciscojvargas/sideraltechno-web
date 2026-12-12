"use client";

import { usePathname } from "next/navigation";
import { type MouseEvent, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LineaCarga } from "./LineaCarga";

type Props = {
  textos: { titulo: string; abrir: string; cerrar: string };
  /** El logotipo, en el mismo sitio que en la cabecera: al abrir, solo cambia el botón. */
  marca: ReactNode;
  children: ReactNode;
};

const Rayas = () => (
  <span aria-hidden="true" className="rayas">
    <span />
    <span />
    <span />
  </span>
);

/** `directo`: sin fundido de salida, cuando lo que viene detrás es otra página. */
function cerrar(d: HTMLDialogElement | null, directo = false) {
  if (!d?.open) return;
  if (directo) d.dataset.directo = "";
  d.close();
}

/**
 * El menú del móvil: un botón en la cabecera y un <dialog> modal a pantalla completa. El navegador pone lo difícil
 * (foco atrapado, Esc, el resto de la página inerte y el foco de vuelta al botón al cerrar). Sin JS el botón no se
 * enseña y la cabecera lleva los enlaces a la vista (globals.css).
 */
export function Menu({ textos, marca, children }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const cierre = useRef<HTMLButtonElement>(null);
  const [abierto, setAbierto] = useState(false);

  const abrir = () => {
    const d = dialogo.current;
    if (!d || d.open) return;
    delete d.dataset.directo;
    d.showModal();
    // El foco, al botón de cerrar: ocupa el sitio del que se acaba de pulsar.
    cierre.current?.focus();
    setAbierto(true);
  };

  // Un enlace del menú que lleva a otra página de la web no lo cierra todavía: el menú espera a que la página llegue y
  // se va con ella (más abajo), sin que asome entre medias la página de la que se sale. Lo demás (el correo, el otro
  // idioma, la página en la que ya se está) lo cierra en el acto. Next ya ha anulado el clic de sus navegaciones internas.
  const alPulsar = (e: MouseEvent<HTMLDialogElement>) => {
    const a = (e.target as Element).closest("a");
    if (!a) return;
    const aOtraPagina = e.defaultPrevented && a.origin === window.location.origin && a.pathname !== window.location.pathname;
    if (!aOtraPagina) cerrar(dialogo.current, true);
  };

  // La página nueva ya está pintada: el menú se quita en el mismo cambio (y, con transiciones de vista, se funde sobre ella).
  const camino = usePathname();
  useLayoutEffect(() => cerrar(dialogo.current, true), [camino]);

  // Si la pantalla crece hasta el diseño ancho (al girar el móvil), la cabecera ya enseña todo: el menú sobra.
  // Y con «Atrás» o «Adelante» cambia la página de debajo: el menú, que vive en la cabecera, no se queda abierto encima.
  useEffect(() => {
    const ancho = window.matchMedia("(min-width: 40rem)");
    const alCambiar = () => ancho.matches && cerrar(dialogo.current, true);
    const alNavegar = () => cerrar(dialogo.current, true);
    ancho.addEventListener("change", alCambiar);
    window.addEventListener("popstate", alNavegar);
    return () => {
      ancho.removeEventListener("change", alCambiar);
      window.removeEventListener("popstate", alNavegar);
    };
  }, []);

  return (
    <>
      <button type="button" className="menu-boton sm:hidden" aria-label={textos.abrir} aria-haspopup="dialog" aria-expanded={abierto} onClick={abrir}>
        <Rayas />
      </button>
      <dialog ref={dialogo} className="menu" aria-label={textos.titulo} onClose={() => setAbierto(false)} onClick={alPulsar}>
        <div className="cabecera marco flex items-center justify-between gap-4 pb-3">
          {marca}
          <button ref={cierre} type="button" className="menu-boton" aria-label={textos.cerrar} onClick={() => cerrar(dialogo.current)}>
            <Rayas />
          </button>
          <LineaCarga />
        </div>
        {children}
      </dialog>
    </>
  );
}
