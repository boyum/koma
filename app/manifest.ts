import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Koma — frame extractor',
    short_name: 'Koma',
    description:
      'Step through any video frame by frame and pull stills out. Everything runs in your browser.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fcfaf3',
    theme_color: '#fcfaf3',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
