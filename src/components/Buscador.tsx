"use client";

import { type MouseEvent, useEffect, useRef, useState } from "react";
import {
  type Filtros,
  type Tarjeta,
  type Tema,
  MAX_CONSULTA,
  POR_PAGINA,
  SIN_FILTROS,
  buscar,
  conFiltros,
  filtrar,
  filtrosEnUrl,
  leerFiltros,
} from "@/lib/catalogo";
import type { Idioma } from "@/lib/idiomas";
import type { Textos } from "@/lib/textos";
import type { TipoVideo } from "@/lib/tipos";
import { Cuadricula } from "./Cuadricula";

type Props = {
  /** La primera tanda, ya pintada en el servidor: sin filtros, el índice se ve igual con JS y sin él. */
  inicial: Tarjeta[];
  total: number;
  temas: Tema[];
  /** La portada que ya lleva el héroe (su nombre de transición no se repite). */
  excepto?: string;
  /** Catálogo de tarjetas e índice de texto: estáticos, y solo los descarga quien filtra, busca o pide más. */
  catalogo: string;
  indice: string;
  /** /pagina/2: «Ver más» sin JS, o si el catálogo no llega. */
  siguiente: string;
  correo: string;
  idioma: Idioma;
  textos: Textos["buscador"];
};

type Entrada = { desde: number; enfocar: boolean };

/** Pide un JSON estático una sola vez; si falla, se puede volver a pedir. */
function pedirUnaVez<T>(url: string, valido: (d: unknown) => d is T) {
  let pedido: Promise<T> | null = null;
  return () =>
    (pedido ??= fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url}: ${r.status}`))))
      .then((d: unknown) => (valido(d) ? d : Promise.reject(new Error(`${url}: formato`))))
      .catch((e: unknown) => {
        pedido = null;
        throw e;
      }));
}

const esCatalogo = (d: unknown): d is Tarjeta[] => Array.isArray(d) && d.every((t) => typeof t?.id === "string" && typeof t?.titulo === "string");
const esIndice = (d: unknown): d is Record<string, string> => typeof d === "object" && d !== null && !Array.isArray(d);

const visible = (el: Element) => el.getClientRects().length > 0;

function iguales(a: Filtros, b: Filtros) {
  return a.q === b.q && a.tema === b.tema && a.orden === b.orden;
}

export function Buscador({ inicial, total, temas, excepto, catalogo: urlCatalogo, indice, siguiente, correo, idioma, textos: t }: Props) {
  // Filtros y tarjetas a la vista cambian juntos: otros filtros vuelven siempre a la primera tanda.
  const [{ filtros, mostrados }, setVista] = useState({ filtros: SIN_FILTROS, mostrados: POR_PAGINA });
  const [catalogo, setCatalogo] = useState<Tarjeta[] | null>(null);
  const [textos, setTextos] = useState<Record<string, string> | null>(null);
  const [fallo, setFallo] = useState(false);
  const [entrada, setEntrada] = useState<Entrada | null>(null);

  const [pedirCatalogo] = useState(() => pedirUnaVez(urlCatalogo, esCatalogo));
  const [pedirIndice] = useState(() => pedirUnaVez(indice, esIndice));
  const raiz = useRef<HTMLElement>(null);
  const reja = useRef<HTMLDivElement>(null);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);

  const cargarCatalogo = () =>
    pedirCatalogo().then(
      (d) => (setCatalogo(d), d),
      () => (setFallo(true), null),
    );
  const cargarIndice = () => {
    cargarCatalogo();
    pedirIndice().then(setTextos, () => {});
  };

  // La URL manda al llegar (también al volver a esta página con «Atrás»): un enlace con ?tema=club abre el índice filtrado.
  useEffect(() => {
    const deUrl = leerFiltros(new URLSearchParams(window.location.search));
    if (conFiltros(deUrl)) {
      cargarCatalogo();
      if (deUrl.q) cargarIndice();
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la URL solo se puede leer en el navegador
    setVista((v) => (iguales(v.filtros, deUrl) ? v : { filtros: deUrl, mostrados: POR_PAGINA }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al montar o volver a mostrarse
  }, []);

  // El catálogo se pide al acercarse al índice: cuando alguien pulsa un tema o «Ver más», ya está aquí.
  useEffect(() => {
    const el = raiz.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const vigia = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) {
          cargarCatalogo();
          vigia.disconnect();
        }
      },
      { rootMargin: "600px 0px" },
    );
    vigia.observe(el);
    return () => vigia.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una vez
  }, []);

  // Tras «Ver más», el foco pasa a la primera tarjeta nueva visible; el fundido de entrada se apaga al acabar.
  useEffect(() => {
    if (!entrada) return;
    if (entrada.enfocar) {
      const items = reja.current?.querySelectorAll<HTMLLIElement>(".reja > li") ?? [];
      for (let k = entrada.desde; k < items.length; k++) {
        if (visible(items[k])) {
          items[k].querySelector("a")?.focus({ preventScroll: true });
          break;
        }
      }
    }
    const fin = setTimeout(() => setEntrada(null), 700);
    return () => clearTimeout(fin);
  }, [entrada]);

  useEffect(() => () => clearTimeout(reloj.current), []);

  // En el móvil los temas se desplazan de lado: el elegido (también el que llega en la URL) se trae a la vista, sin
  // mover la página.
  useEffect(() => {
    const fila = raiz.current?.querySelector<HTMLElement>(".temas");
    const chip = fila?.querySelector<HTMLElement>(".chip[aria-pressed=true]");
    if (!fila || !chip || fila.scrollWidth <= fila.clientWidth) return;
    const margen = parseFloat(getComputedStyle(fila).paddingLeft) || 0;
    if (chip.offsetLeft - margen < fila.scrollLeft || chip.offsetLeft + chip.offsetWidth + margen > fila.scrollLeft + fila.clientWidth) {
      fila.scrollTo({ left: chip.offsetLeft - margen });
    }
  }, [filtros.tema]);

  /** Cambia los filtros por un gesto: vuelve a la primera tanda, anima lo que entra y deja la URL al día. */
  const aplicar = (nuevos: Filtros, { inmediato = true } = {}) => {
    setVista({ filtros: nuevos, mostrados: POR_PAGINA });
    setEntrada({ desde: 0, enfocar: false });
    clearTimeout(reloj.current);
    const escribir = () => {
      const url = `${window.location.pathname}${filtrosEnUrl(nuevos)}${window.location.hash}`;
      if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) window.history.replaceState(null, "", url);
    };
    // Al escribir, la URL espera a que se pare: Safari limita las llamadas a replaceState.
    if (inmediato) escribir();
    else reloj.current = setTimeout(escribir, 400);
  };

  const elegirTema = (tema: TipoVideo | null) => {
    cargarCatalogo();
    aplicar({ ...filtros, tema });
  };

  const lista = catalogo ?? inicial;
  // Con filtros y sin catálogo todavía, la rejilla espera atenuada en vez de dar resultados a medias. Si el catálogo
  // no llega, se filtra lo que hay.
  const esperando = !catalogo && !fallo && conFiltros(filtros);
  const resultado = esperando ? inicial : filtrar(lista, filtros, textos);
  const n = !catalogo && !conFiltros(filtros) ? total : resultado.length;
  const visibles = resultado.slice(0, mostrados);
  const hayMas = n > visibles.length;
  const coincidentes = buscar(lista, filtros.q, textos);
  const cuenta = (tipo: TipoVideo | null) =>
    !catalogo || !filtros.q.trim() ? (tipo ? temas.find((x) => x.tipo === tipo)?.n ?? 0 : total) : coincidentes.filter((x) => !tipo || x.tipo === tipo).length;

  const verMas = (e: MouseEvent<HTMLAnchorElement>) => {
    // Con una tecla modificadora, el enlace abre /pagina/2 como siempre.
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    // Las que escondía la fila incompleta (5 columnas) son las primeras nuevas.
    const items = [...(reja.current?.querySelectorAll<HTMLLIElement>(".reja > li") ?? [])];
    let ocultas = 0;
    while (ocultas < items.length && !visible(items[items.length - 1 - ocultas])) ocultas++;
    const mas = () => {
      setEntrada({ desde: visibles.length - ocultas, enfocar: true });
      setVista((v) => ({ ...v, mostrados: v.mostrados + POR_PAGINA }));
    };
    if (catalogo) return mas();
    cargarCatalogo().then((d) => (d ? mas() : window.location.assign(siguiente)));
  };

  const sinResultados = !esperando && resultado.length === 0;

  return (
    <section
      ref={raiz}
      id="videos"
      aria-labelledby="titulo-videos"
      className="marco"
      onPointerEnter={() => cargarCatalogo()}
      onFocus={() => cargarCatalogo()}
    >
      <div className="herramientas mb-8 border-t border-linea pt-8">
        <h2 id="titulo-videos" className="etiqueta">{t.todos}</h2>

        <div role="search" className="buscador flex w-full items-center gap-3 border-b border-gris-2 pb-2 focus-within:border-blanco">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4 shrink-0 text-gris" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <label htmlFor="buscar" className="sr-only">{t.buscar}</label>
          <input
            id="buscar"
            type="search"
            value={filtros.q}
            onChange={(e) => {
              cargarIndice();
              aplicar({ ...filtros, q: e.target.value.slice(0, MAX_CONSULTA) }, { inmediato: false });
            }}
            onFocus={cargarIndice}
            onPointerEnter={cargarIndice}
            // «Buscar» en el teclado del móvil lo cierra: los resultados ya están debajo.
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            placeholder={t.pista}
            maxLength={MAX_CONSULTA}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="search"
            className="w-full bg-transparent text-base text-blanco placeholder:text-gris-2"
          />
          <span className="etiqueta shrink-0 tabular-nums" aria-live="polite" aria-atomic="true">
            {esperando ? "…" : n}
            <span className="sr-only"> {n === 1 ? t.uno : t.varios}</span>
          </span>
        </div>

        <div role="group" aria-label={t.filtros} className="temas">
          {[null, ...temas.map((x) => x.tipo)].map((tipo) => (
            <button key={tipo ?? "todos"} type="button" className="chip" aria-pressed={filtros.tema === tipo} data-cero={cuenta(tipo) === 0 || undefined} onClick={() => elegirTema(tipo)}>
              {tipo ? t.temas[tipo] : t.todosTemas}
              <span className="chip-n">{cuenta(tipo)}</span>
            </button>
          ))}
        </div>

        <div role="group" aria-label={t.orden} className="segmento">
          {(["recientes", "antiguos"] as const).map((orden) => (
            <button key={orden} type="button" aria-pressed={filtros.orden === orden} onClick={() => filtros.orden !== orden && aplicar({ ...filtros, orden })}>
              {t[orden]}
            </button>
          ))}
        </div>
      </div>

      <div ref={reja} aria-busy={esperando || undefined} className={esperando ? "esperando" : undefined}>
        {sinResultados ? (
          <div className="border-y border-linea py-16 text-center">
            <p className="titular text-2xl">{t.nada}</p>
            <p className="mt-4 text-gris">
              {t.falta}{" "}
              <a href={`mailto:${correo}?subject=${encodeURIComponent(`${t.asunto}: ${filtros.q.trim()}`)}`} className="text-blanco underline decoration-gris-2 underline-offset-4 hover:decoration-rojo">{t.escribenos}</a>.
            </p>
            <button type="button" className="boton-secundario mt-8" onClick={() => aplicar(SIN_FILTROS)}>{t.limpiar}</button>
          </div>
        ) : (
          <Cuadricula
            tarjetas={visibles}
            idioma={idioma}
            borrador={t.borrador}
            nombres
            excepto={excepto}
            resto={hayMas ? visibles.length % 5 : 0}
            entra={entrada !== null}
            desde={entrada?.desde ?? 0}
          />
        )}
      </div>

      {(hayMas || (conFiltros(filtros) && !sinResultados)) && (
        <div className="mt-12 flex flex-col items-center gap-5 sm:mt-16">
          {hayMas && (
            <>
              <p className="etiqueta flex items-center gap-4 tabular-nums">
                <span aria-hidden="true" className="progreso">
                  <span style={{ transform: `scaleX(${Math.min(1, visibles.length / Math.max(1, n))})` }} />
                </span>
                {visibles.length} {t.de} {n}
              </p>
              {/* data-aqui: con JS no cambia de página (carga más tarjetas aquí), así que la línea de carga de la cabecera no sale. */}
              <a href={siguiente} onClick={verMas} data-aqui="" className="boton-secundario border-blanco/35 py-[0.9rem] text-[0.8125rem] font-bold">
                {t.verMas}
                <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 5v14m-6-6 6 6 6-6" /></svg>
              </a>
            </>
          )}
          {conFiltros(filtros) && (
            <button type="button" className="etiqueta enlace text-blanco/80" onClick={() => aplicar(SIN_FILTROS)}>{t.limpiar}</button>
          )}
        </div>
      )}
    </section>
  );
}
