import type { Wallpaper } from './deck.svelte.ts'

/** A colour for light and one for dark */
type Two = [light: string, dark: string]
interface Ready {
  name: string
  /** From top to bottom */
  sky: [Two, Two]
  /** Soft, blurred light */
  glows?: { x: number; y: number; r: number; colour: Two }[]
  sun?: { x: number; y: number; r: number; colour: Two }
  shapes?: { d: string; colour: Two }[]
}

/** The pictures that come with rustydeck, for a canvas of 1366 by 1024. They are quiet in the middle, where the tiles are. */
export const ready: Record<string, Ready> = {
  hills: {
    name: 'Hills',
    sky: [['#dfe3ea', '#24242b'], ['#dfe3ea', '#24242b']],
    sun: { x: 980, y: 330, r: 150, colour: ['#ff9d7c', '#ff8b66'] },
    shapes: [
      { d: 'M0 470C180 380 300 420 470 480S820 560 1000 440s260-60 366-20v604H0z', colour: ['#b9c6d4', '#4b3f52'] },
      { d: 'M0 610c150-90 330-60 520 10s360 60 520-40 250-70 326-30v474H0z', colour: ['#9db3c4', '#37384a'] },
      { d: 'M0 730c200-40 300 60 500 70s330-130 520-120 260 60 346 40v304H0z', colour: ['#7d9bb0', '#26303f'] },
      { d: 'M0 900c160-70 360-60 560-10s420 50 806-50v184H0z', colour: ['#5f8299', '#18202b'] },
    ],
  },
  dunes: {
    name: 'Dunes',
    sky: [['#f6e7d8', '#2a1f2e'], ['#f3cdb0', '#6b3a3d']],
    sun: { x: 360, y: 300, r: 110, colour: ['#fff6e6', '#ffc79a'] },
    shapes: [
      { d: 'M0 560C240 420 420 470 640 560S1120 660 1366 500v524H0z', colour: ['#e9b48f', '#6a3b3c'] },
      { d: 'M0 720C300 600 480 560 760 690S1180 800 1366 700v324H0z', colour: ['#dc9a73', '#4f2b32'] },
      { d: 'M0 800C200 820 420 960 700 900S1160 760 1366 840v184H0z', colour: ['#c97f5b', '#351d27'] },
    ],
  },
  waves: {
    name: 'Waves',
    sky: [['#d5edf0', '#0c2430'], ['#a9d9df', '#12475a']],
    shapes: [
      { d: 'M0 420c170-70 340-70 510 0s340 70 510 0 240-60 346-20v624H0z', colour: ['#8fcbd4', '#14566a'] },
      { d: 'M0 570c150 70 320 70 480 0s330-70 490 0 270 70 396 10v444H0z', colour: ['#6bb4c1', '#104456'] },
      { d: 'M0 730c170-70 340-70 510 0s340 70 510 0 240-60 346-20v314H0z', colour: ['#4b9aaa', '#0c3342'] },
      { d: 'M0 880c150 60 320 60 480 0s330-60 490 0 270 60 396 10v134H0z', colour: ['#357f90', '#08232f'] },
    ],
  },
  aurora: {
    name: 'Aurora',
    sky: [['#e6ecf5', '#0b1020'], ['#d3e6e4', '#101c30']],
    glows: [
      { x: 300, y: 260, r: 480, colour: ['#9fe3c8', '#1c8f74'] },
      { x: 760, y: 180, r: 430, colour: ['#a7cdf7', '#2c5fb8'] },
      { x: 1180, y: 330, r: 460, colour: ['#d3bdf7', '#6a3fb0'] },
    ],
    shapes: [{ d: 'M0 850l150-110 130 80 190-170 170 150 160-90 200 140 180-120 186 110v184H0z', colour: ['#8fa5b8', '#060a14'] }],
  },
  embers: {
    name: 'Embers',
    sky: [['#f4ece8', '#1d191f'], ['#f1dcd4', '#241a20']],
    glows: [
      { x: 180, y: 880, r: 560, colour: ['#ffb59a', '#b04a2c'] },
      { x: 1240, y: 200, r: 500, colour: ['#f5b3c9', '#7d2b50'] },
      { x: 860, y: 900, r: 420, colour: ['#f8d79c', '#7a4a1e'] },
    ],
  },
  slate: { name: 'Slate', sky: [['#e4e6ea', '#2b2b31'], ['#c6cbd3', '#17171b']] },
}

export const standard: Wallpaper = { ready: 'hills' }
