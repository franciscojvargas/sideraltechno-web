# Sideral Techno

Cultura techno en vídeos cortos. Cada dato, con su fuente.

**[sideraltechno.com](https://sideraltechno.com)** · [Instagram](https://www.instagram.com/sideral_techno/) · [TikTok](https://www.tiktok.com/@sideraltechno)

Sideral Techno cuenta la historia de clubs, festivales, artistas y la ciencia del sonido en la pista. En vídeos cortos para Instagram y TikTok.
Esta web es su archivo: cada vídeo tiene su página con un texto breve, las cifras que se dicen y las fuentes de cada una.

## Cómo trabajamos

- **Cada cifra tiene una fuente.** Si no se puede comprobar, no se dice.
- **Si dos fuentes se contradicen**, el dato no se usa o se dice «según…».
- **Los errores se corrigen en público.** Quedan anotados en la página del vídeo y, si hace falta, se corrigen en un vídeo nuevo.

## ¿Un dato mal o una fuente mejor?

Escríbenos a **[admin@sideraltechno.com](mailto:admin@sideraltechno.com)**. Cada página de vídeo tiene un enlace que abre el correo con el asunto ya escrito.

## Cómo está hecha

Una web estática con [Next.js](https://nextjs.org) y [Tailwind CSS](https://tailwindcss.com). Sin base de datos, sin formularios y sin cookies.

```
content/videos/   un fichero Markdown por vídeo: datos, cifras, fuentes y texto
public/portadas/  la portada de cada vídeo
src/              la web
src/lib/textos.ts los textos de la interfaz en cada idioma
tests/            pruebas del contenido y del repositorio
```

El esquema de `src/lib/schema.ts` valida cada ficha al compilar: una cifra sin fuente o una fecha mal escrita impiden publicar.

### El índice

La portada lleva en su HTML solo los 24 vídeos más recientes, así que pesa lo mismo con 50 vídeos que con 500.
«Ver más», los temas (el campo `tipo` de cada ficha), el orden y el buscador trabajan en el navegador con dos ficheros estáticos
que solo descarga quien los usa: `/catalogo.json` (las tarjetas) y `/indice.json` (el texto de cada ficha, para buscar).
Los filtros quedan en la URL (`/?tema=club&orden=antiguos`), así que se pueden compartir.
Sin JavaScript, «Ver más» lleva a `/pagina/2`, `/pagina/3`…, páginas estáticas con su paginación.

### Idiomas

La web se lee entera en español (`/`) y en inglés (`/en`): interfaz, fichas, metadatos, imágenes para redes y canal RSS (`/feed.xml` y `/en/feed.xml`).
Cada ficha lleva su traducción en el bloque `en` (título, serie, resumen, texto, cifras, créditos y correcciones); las fuentes y los enlaces son los del original.
Un vídeo publicado sin traducción no pasa la validación. Cada página declara sus alternativas (`hreflang`) y el sitemap también.
Los textos de la interfaz están en `src/lib/textos.ts`; las pruebas comprueban que no falte ninguna clave.

```bash
npm install
npm run dev        # http://localhost:3000
npm run comprobar  # validación, tipos, lint y pruebas
npm run build
```

## Seguridad

Si encuentras un fallo de seguridad, escríbenos al correo de arriba (también en [`/.well-known/security.txt`](public/.well-known/security.txt)). Por favor, no lo publiques antes de que podamos corregirlo.

## Derechos

© 2026 Sideral Techno. El código, los textos y las portadas son de Sideral Techno; todos los derechos reservados.
Las imágenes de terceros se usan con permiso o con licencia libre, y el crédito de cada una está en la página de su vídeo.
Mapas © colaboradores de OpenStreetMap (ODbL). La voz de los vídeos está generada con IA y etiquetada como tal.
