import { enElMapa, lugaresDelMapa, todosLosVideos, videosDeLaRuta } from "../src/lib/content.ts";
import { CAJA_BASE, conjuntos, dentro, proyectar } from "../src/lib/mapa.ts";

try {
  const videos = todosLosVideos();
  const publicados = videos.filter((v) => v.estado === "publicado").length;
  const fuentes = videos.reduce((n, v) => n + v.fuentes.length, 0);
  const sinUrl = videos.flatMap((v) => v.fuentes.filter((f) => !f.url).map((f) => `${v.id}:${f.clave}`));
  console.log(`OK: ${videos.length} vídeos (${publicados} publicados), ${fuentes} fuentes, ${sinUrl.length} sin enlace.`);
  for (const v of videos) {
    const avisos: string[] = [];
    if (v.cifras.length === 0) avisos.push("sin cifras");
    if (v.estado === "publicado" && !v.instagram) avisos.push("sin reel de Instagram");
    if (!v.tipo) avisos.push("sin «tipo»: no saldrá en ningún tema del índice");
    // Un texto corrido se lee de un tirón: hasta 180 palabras. Los artículos con apartados (##) pueden ser largos.
    const palabras = v.cuerpoPlano.split(" ").length;
    const conApartados = /^##\s/m.test(v.cuerpo);
    if (!conApartados && palabras > 180) avisos.push(`texto largo (${palabras} palabras; sin apartados, mejor entre 90 y 180)`);
    if (v.resumen.length > 160) avisos.push(`resumen de ${v.resumen.length} caracteres: Google corta hacia los 160`);
    if (v.en && v.en.resumen.length > 160) avisos.push(`resumen en inglés de ${v.en.resumen.length} caracteres: Google corta hacia los 160`);
    if (v.relacionadosPendientes?.length) avisos.push(`relacionados aún sin publicar: ${v.relacionadosPendientes.join(", ")}`);
    // El mapa de la Ruta (/mapa) se llena con las fichas: la etiqueta «ruta del bakalao» y las coordenadas del club.
    if (videosDeLaRuta([v]).length && v.tipo === "club" && !enElMapa(v)) avisos.push("es un club de la Ruta sin coordenadas (lugar.lat y lugar.lon): no saldrá en el mapa");
    if (enElMapa(v) && !dentro(CAJA_BASE, proyectar(v.lugar.lat, v.lugar.lon))) avisos.push("está fuera del mapa base: amplía ENCUADRE (src/lib/mapa.ts) y lanza «npm run mapa»");
    if (avisos.length) console.log(`  Aviso ${v.id}: ${avisos.join("; ")}`);
  }
  // Dos clubes tan juntos que el mapa no los separa ni de cerca van en la misma marca y en la misma tarjeta. Está previsto
  // (dos locales pared con pared), pero si son el mismo club con las coordenadas apuntadas dos veces, conviene igualarlas.
  const lugares = lugaresDelMapa(videosDeLaRuta(videos), "es");
  for (const c of conjuntos(lugares).filter((c) => c.ids.length > 1)) {
    const nombres = c.ids.map((id) => lugares.find((l) => l.id === id)?.rotulo ?? id);
    console.log(`  Aviso mapa: ${nombres.join(" y ")} comparten marca (están a menos de 125 m). Si son el mismo club, iguala lugar.lat y lugar.lon.`);
  }
} catch (e) {
  console.error("Error: " + (e instanceof Error ? e.message : String(e)));
  process.exit(1);
}
