import type { MetadataRoute } from 'next';

/** What a phone or a desktop needs to install the CRM as an application. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'AqarCode CRM',
    short_name: 'AqarCode',
    description: 'Customer acquisition and sales management for the Aqar platform.',
    lang: 'ar',
    dir: 'rtl',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0e0c08',
    theme_color: '#0e0c08',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
