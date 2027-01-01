import type { Delay } from './delay.ts'
import type { VideoResult } from './video.ts'

/** What this page tells the PC. Matches `Report` in `src/state.rs`. */
export interface Report {
  id: string
  firstSeen: number
  visits: number
  homeScreen: boolean
  fullScreen: boolean
  secure: boolean
  address: string
  keyInAddress: boolean
  keySaved: boolean
  reconnections: number
  browser: string
  screen: string
  delay: Delay | null
  video: VideoResult | null
  wakeLock: boolean
  serviceWorker: boolean
  webCodecs: boolean
}

export type Device = Omit<Report, 'reconnections' | 'delay' | 'video'>

/** Looks at the browser, and leaves a note in its storage to find again next time. */
export function lookAround(): Device {
  const key = new URLSearchParams(location.hash.slice(1)).get('key')
  // Read before writing: this shows what was left from before
  const keySaved = localStorage.getItem('key') !== null
  const id = localStorage.getItem('id') ?? newId()
  const firstSeen = Number(localStorage.getItem('firstSeen') ?? Math.floor(Date.now() / 1000))
  const visits = Number(localStorage.getItem('visits') ?? 0) + 1
  localStorage.setItem('id', id)
  localStorage.setItem('firstSeen', String(firstSeen))
  localStorage.setItem('visits', String(visits))
  // The key stays in the address, so that "Add to Home Screen" saves it
  if (key) localStorage.setItem('key', key)

  const homeScreen = matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
  return {
    id,
    firstSeen,
    visits,
    homeScreen,
    fullScreen: homeScreen && innerHeight >= (innerWidth > innerHeight ? Math.min : Math.max)(screen.width, screen.height) - 1,
    secure: isSecureContext,
    address: `${location.protocol}//${location.host}`,
    keyInAddress: key !== null,
    keySaved,
    browser: navigator.userAgent.slice(0, 400),
    screen: `${innerWidth}x${innerHeight} at ${devicePixelRatio}x`,
    wakeLock: 'wakeLock' in navigator,
    serviceWorker: 'serviceWorker' in navigator,
    webCodecs: 'VideoDecoder' in window,
  }
}

// crypto.randomUUID needs https
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
