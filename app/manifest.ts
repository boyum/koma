import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Koma',
    short_name: 'Koma',
    description: 'Pick the best frames from a video or photo shoot.',
    start_url: '/',
    display: 'standalone',
    background_color: '#fcfaf3',
    theme_color: '#fcfaf3',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  }
}
