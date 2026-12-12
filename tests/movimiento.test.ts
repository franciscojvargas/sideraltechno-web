import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// El movimiento nuevo (transiciones de vista, tarjetas que entran, el menú del móvil y la tarjeta del mapa) solo existe con
// «sin preferencia» de movimiento, es breve y no usa nada que cueste fluidez. Con «reducir movimiento», las transiciones de
// vista se apagan.

const sinComentarios = (f: string) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const CSS = {
  globals: sinComentarios("src/app/globals.css"),
  indice: sinComentarios("src/app/[lang]/indice.css"),
  portada: sinComentarios("src/app/[lang]/portada.css"),
  minimapa: sinComentarios("src/components/minimapa.css"),
  mapa: sinComentarios("src/app/[lang]/mapa/mapa.css"),
};

/** El contenido de cada bloque @media que contiene `condicion`, con sus llaves equilibradas. */
function bloques(css: string, condicion: RegExp): string[] {
  const salida: string[] = [];
  for (const m of css.matchAll(/@media[^{]*\{/g)) {
    if (!condicion.test(m[0])) continue;
    let n = 0;
    for (let k = m.index + m[0].length - 1; k < css.length; k++) {
      if (css[k] === "{") n++;
      else if (css[k] === "}" && --n === 0) {
        salida.push(css.slice(m.index + m[0].length, k));
        break;
      }
    }
  }
  return salida;
}

const SIN_PREFERENCIA = /prefers-reduced-motion:\s*no-preference/;

describe("movimiento", () => {
  it("las animaciones de las transiciones de vista y las tarjetas que entran solo existen sin preferencia de movimiento", () => {
    for (const css of Object.values(CSS)) {
      const fuera = bloques(css, SIN_PREFERENCIA).reduce((resto, b) => resto.replace(b, ""), css);
      expect(fuera).not.toMatch(/::view-transition-(old|new)\([^)]*\)\s*\{[^}]*animation:(?!\s*none)/);
      expect(fuera).not.toMatch(/@starting-style/);
      expect(fuera).not.toMatch(/data-entra/);
      expect(fuera).not.toMatch(/allow-discrete/);
    }
  });
  it("el menú del móvil y la tarjeta del mapa entran solo con @starting-style, dentro de «sin preferencia»", () => {
    expect(bloques(CSS.globals, SIN_PREFERENCIA).join("\n")).toMatch(/@starting-style\s*\{[^@]*\.menu\[open\]/);
    expect(bloques(CSS.mapa, SIN_PREFERENCIA).join("\n")).toMatch(/@starting-style\s*\{[^@]*\.mapa-tarjeta/);
  });
  it("con «reducir movimiento» se apagan las transiciones de vista", () => {
    const reduce = bloques(CSS.globals, /prefers-reduced-motion:\s*reduce/).join("\n");
    expect(reduce).toMatch(/::view-transition-group\(\*\)[\s\S]*animation:\s*none\s*!important/);
  });
  it("lo nuevo dura poco: nada pasa de 400 ms, contando la cascada", () => {
    const dentro = Object.values(CSS).flatMap((css) => bloques(css, SIN_PREFERENCIA)).join("\n");
    const ms = [...dentro.matchAll(/(\d+)ms/g)].map((m) => Number(m[1]));
    expect(Math.max(...ms)).toBeLessThanOrEqual(400);
    // Las tarjetas: duración + el retraso de la última de la cascada.
    const [, dur] = /\.reja\[data-entra\][^{]*\{[^}]*opacity (\d+)ms/.exec(dentro) ?? [];
    const [, tope, paso] = /min\(var\(--i, 0\), (\d+)\) \* (\d+)ms/.exec(dentro) ?? [];
    expect(Number(dur) + Number(tope) * Number(paso)).toBeLessThanOrEqual(400);
  });
  it("nada de lo que cuesta fluidez o no se para", () => {
    for (const css of Object.values(CSS)) expect(css).not.toMatch(/scroll-behavior:\s*smooth|will-change|backdrop-filter|infinite|animation-timeline/);
  });
});
