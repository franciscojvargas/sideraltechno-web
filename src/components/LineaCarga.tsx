"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * La línea roja bajo la cabecera cuando una página tarda en llegar. Casi nunca se ve: las páginas son estáticas y Next
 * las precarga, así que cambian en unas decenas de milisegundos. Pero con mala cobertura, o si se pulsa antes de que
 * acabe la precarga, la pulsación no se queda sin respuesta: a los 150 ms la línea avanza y, al llegar, se completa.
 * Sin estado de React: solo cambia un atributo del propio elemento (los estilos, en globals.css).
 */
export function LineaCarga() {
  const camino = usePathname();
  const linea = useRef<HTMLSpanElement>(null);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const alPulsar = (e: MouseEvent) => {
      // Solo las navegaciones que Next hace por dentro (su enlace ya ha anulado la del navegador) y hacia otra página.
      if (!e.defaultPrevented || e.button !== 0) return;
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
      if (!a || a.origin !== window.location.origin || a.pathname === window.location.pathname || a.dataset.aqui !== undefined) return;
      clearTimeout(reloj.current);
      reloj.current = setTimeout(() => {
        if (linea.current) linea.current.dataset.estado = "va";
        // Si la página no llega (sin red), la línea no se queda para siempre.
        reloj.current = setTimeout(() => linea.current && delete linea.current.dataset.estado, 12_000);
      }, 150);
    };
    document.addEventListener("click", alPulsar);
    return () => {
      document.removeEventListener("click", alPulsar);
      clearTimeout(reloj.current);
    };
  }, []);

  // La página nueva ya está: si la línea había salido, se completa y se va.
  useEffect(() => {
    clearTimeout(reloj.current);
    const el = linea.current;
    if (el?.dataset.estado !== "va") return;
    el.dataset.estado = "llega";
    reloj.current = setTimeout(() => delete el.dataset.estado, 400);
  }, [camino]);

  return <span ref={linea} className="linea-carga" aria-hidden="true" />;
}
