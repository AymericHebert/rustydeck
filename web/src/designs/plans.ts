import { draw, type Plan } from './deck.svelte.ts'

const codes = {
  me: 'media', ck: 'clock', vo: 'volume', gp: 'gpu', cp: 'cpu', te: 'temperature', fr: 'frames', li: 'light', mi: 'mic', qu: 'quiet',
  gm: 'game', ct: 'chat', ga: 'games', di: 'discord', st: 'steam', sp: 'spotify', fi: 'firefox', fl: 'files', tr: 'terminal',
  sc: 'screenshot', co: 'copy', pa: 'paste', de: 'desktop', lo: 'lock', cl: 'clip', ba: 'backup', bu: 'buy', ti: 'timer',
}

/** The same tiles for every design, placed to suit its grid. Each page keeps some empty places: to hold for edit mode, and to let tiles grow. */
export const glass: Plan = {
  wide: { cols: 8, rows: 5 },
  tall: { cols: 6, rows: 7 },
  desk: draw([
    'ck ck me me me vo gp gp',
    'di fi me me me vo cp cp',
    'st sp fl tr sc mi li li',
    'ga ga cl cl ba qu li li',
    'ga ga de lo .. .. .. ..',
  ], codes),
  game: draw([
    'cl cl fr fr te te gm ct',
    'cl cl fr fr cp cp gm ct',
    'bu ti li li me me gm ct',
    'mi qu li li me me .. ..',
    'di sp sc ba me me .. ..',
  ], codes),
}

export const console: Plan = {
  wide: { cols: 8, rows: 4 },
  tall: { cols: 6, rows: 6 },
  desk: draw([
    'me me me vo gp gp li li',
    'me me me vo cp cp li li',
    'di sp fi st fl tr mi qu',
    'ga cl cl sc ba .. .. ..',
  ], codes),
  game: draw([
    'cl cl fr fr te st gm ct',
    'cl cl fr fr cp mi gm ct',
    'bu ti qu di me me me ..',
    'sc ba .. .. me me me ..',
  ], codes),
}

export const blocks: Plan = {
  wide: { cols: 6, rows: 4 },
  tall: { cols: 4, rows: 6 },
  desk: draw([
    'me me me ck ck vo',
    'me me me gp cp vo',
    'di sp ga mi li li',
    'cl ba .. .. li li',
  ], codes),
  game: draw([
    'cl cl fr fr gm ct',
    'cl cl te cp gm ct',
    'bu ti mi qu me me',
    'di ba .. .. me me',
  ], codes),
}
