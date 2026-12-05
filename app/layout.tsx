import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { JetBrains_Mono, Poppins } from 'next/font/google'
import './globals.css'

const poppins = Poppins({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-poppins',
  display: 'swap',
})

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-jetbrains',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'Koma — frame extractor',
  description:
    'Step through any video frame by frame and pull stills out as PNG, JPEG or a ZIP. Everything runs in your browser — the video is never uploaded.',
  applicationName: 'Koma',
  generator: 'v0.app',
  keywords: ['frame extractor', 'video frames', 'screenshot video', 'client side', 'no upload'],
  openGraph: {
    title: 'Koma — frame extractor',
    description:
      'Step through any video frame by frame and pull stills out. Nothing is uploaded — the file never leaves your device.',
    type: 'website',
  },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  colorScheme: 'light',
  themeColor: '#fcfaf3',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`${poppins.variable} ${jetbrains.variable} bg-paper`}>
      <body className="min-h-dvh bg-paper text-ink">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
