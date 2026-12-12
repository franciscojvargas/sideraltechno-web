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

/**
 * Con el menú abierto, la página de debajo no se desplaza: lo dice un atributo en <html> (globals.css) que se pone al
 * abrir y se quita aquí. Antes lo deducía el CSS de que el menú estuviera abierto (`html:has(.menu[open])`), y en Safari
 * del iPhone la página se quedaba bloqueada cuando el menú se cerraba de cualquier forma que no fuera el aspa.
 */
const soltarPagina = () => document.documentElement.removeAttribute("data-menu");

/** `directo`: sin fundido de salida, cuando lo que viene detrás es otra página. */
function cerrar(d: HTMLDialogElement | null, directo = false) {
  if (!d?.open) return;
  if (directo) d.dataset.directo = "";
  d.close();
  soltarPagina();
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
    document.documentElement.setAttribute("data-menu", "");
    // El foco, al botón de cerrar: ocupa el sitio del que se acaba de pulsar.
    cierre.current?.focus();
    setAbierto(true);
  };

  // Un enlace que saca del navegador (el correo, Instagram o TikTok en su aplicación) no cierra el menú en el mismo
  // toque. En el móvil el navegador pasa a segundo plano justo entonces, y cerrar el menú en ese instante (con lo que la
  // página de debajo vuelve a poder desplazarse) dejaba la página sin desplazamiento al volver. El menú se cierra cuando
  // la página vuelve a verse; si no llega a ocultarse (un ordenador, o nadie atiende el enlace), al cabo de un segundo.
  const alVolver = useRef<(() => void) | null>(null);
  const cerrarAlVolver = () => {
    alVolver.current?.();
    const intentar = () => {
      if (document.visibilityState !== "visible") return;
      soltar();
      // Un fotograma después, con la página ya pintándose otra vez; y con el fundido de siempre, como con el aspa.
      requestAnimationFrame(() => cerrar(dialogo.current));
    };
    const reloj = setTimeout(intentar, 1000);
    const soltar = () => {
      clearTimeout(reloj);
      document.removeEventListener("visibilitychange", intentar);
      window.removeEventListener("pageshow", intentar);
      window.removeEventListener("focus", intentar);
      alVolver.current = null;
    };
    document.addEventListener("visibilitychange", intentar);
    window.addEventListener("pageshow", intentar);
    window.addEventListener("focus", intentar);
    alVolver.current = soltar;
  };
  useEffect(() => () => alVolver.current?.(), []);

  // La página nunca se queda bloqueada sin menú: si se vuelve a ella desde otra (también restaurada de la caché del
  // navegador) o la cabecera se desmonta, y el menú no está abierto, se suelta.
  useEffect(() => {
    const repasar = () => !dialogo.current?.open && soltarPagina();
    window.addEventListener("pageshow", repasar);
    return () => {
      window.removeEventListener("pageshow", repasar);
      soltarPagina();
    };
  }, []);

  // Un enlace del menú que lleva a otra página de la web no lo cierra todavía: el menú espera a que la página llegue y
  // se va con ella (más abajo), sin que asome entre medias la página de la que se sale. El otro idioma y la página en
  // la que ya se está lo cierran en el acto. Next ya ha anulado el clic de sus navegaciones internas.
  const alPulsar = (e: MouseEvent<HTMLDialogElement>) => {
    const a = (e.target as Element).closest("a");
    if (!a) return;
    const fuera = (a.protocol !== "https:" && a.protocol !== "http:") || a.origin !== window.location.origin || a.target === "_blank";
    if (fuera) return cerrarAlVolver();
    const aOtraPagina = e.defaultPrevented && a.pathname !== window.location.pathname;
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
      <dialog
        ref={dialogo}
        className="menu"
        aria-label={textos.titulo}
        onClose={() => {
          // Cerrado, por lo que sea (el aspa, Esc, el gesto de «Atrás», otra página): la página vuelve a desplazarse y ya
          // no queda nada pendiente de cerrar al volver.
          soltarPagina();
          alVolver.current?.();
          setAbierto(false);
        }}
        onClick={alPulsar}
      >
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
