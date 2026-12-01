const PAGINAS = 'index|login|aula|admin|terapias|pendulo|clase-pendulo|tarot|clase-tarot|formacion|meditacion|sala|links';

/** @type {import('next').NextConfig} */
export default {
  // Enlaces antiguos: /aula.html -> /aula (y /index.html -> /)
  async redirects() {
    return [
      { source: '/index.html', destination: '/', permanent: true },
      { source: `/:pagina(${PAGINAS}).html`, destination: '/:pagina', permanent: true },
      // Ocultas por ahora (1 dic 2026): Tarot y las clases gratis llevan a una página activa. Las de gracias y replay (/clase-*/gracias, /clase-*/replay) siguen funcionando.
      { source: '/tarot', destination: '/', permanent: false },
      { source: '/clase-tarot', destination: '/', permanent: false },
      { source: '/clase-pendulo', destination: '/pendulo', permanent: false },
      { source: '/sala', destination: '/', permanent: false },
    ];
  },
  async headers() {
    return [
      { source: '/assets/img/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      ...[1, 2, 3, 4, 5].map((n) => ({ source: `/assets/n${n}/:path*`, headers: [{ key: 'Cache-Control', value: 'private, max-age=604800' }] })),
      { source: '/curso/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-cache' }] },
    ];
  },
};
