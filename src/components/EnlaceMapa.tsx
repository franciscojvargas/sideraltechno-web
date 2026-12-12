"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { adelantarMapaBase } from "@/lib/mapa-base";
import { A_PORTADA } from "@/lib/transiciones";

/**
 * Un enlace al mapa. Navega como cualquier otro, pero pide el mapa base en cuanto hay intención de ir: el cursor
 * encima, el foco del teclado o la pulsación. Al llegar, el dibujo ya está (o casi). Con el dedo solo cuenta la
 * pulsación: un dedo que pasa por encima está desplazando la página, no eligiendo.
 */
export function EnlaceMapa(props: Omit<ComponentProps<typeof Link>, "transitionTypes" | "onPointerEnter" | "onFocus" | "onClick">) {
  return (
    <Link
      {...props}
      transitionTypes={A_PORTADA}
      onPointerEnter={(e) => e.pointerType === "mouse" && adelantarMapaBase()}
      onFocus={adelantarMapaBase}
      onClick={adelantarMapaBase}
    />
  );
}
