import { tarjeta, todosLosVideos, videosPublicados } from "@/lib/content";
import { IDIOMAS, esIdioma } from "@/lib/idiomas";
import { MOSTRAR_BORRADORES } from "@/lib/sitio";

// Las tarjetas de todos los vídeos, de la más reciente a la más antigua: lo que necesitan «Ver más» y los filtros.
// Estático y aparte de la portada, que solo lleva la primera tanda. Unos 120 bytes por vídeo (comprimido, menos de 30).
export function generateStaticParams() {
  return IDIOMAS.map((lang) => ({ lang }));
}

export async function GET(_peticion: Request, { params }: RouteContext<"/[lang]/catalogo.json">) {
  const { lang } = await params;
  if (!esIdioma(lang)) return new Response(null, { status: 404 });
  const videos = MOSTRAR_BORRADORES ? todosLosVideos() : videosPublicados();
  return Response.json(
    videos.map((v) => tarjeta(v, lang)),
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
