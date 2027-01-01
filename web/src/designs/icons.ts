// Phosphor icons (MIT, https://phosphoricons.com). One family in three weights, so that each design has its own.
const root = '/node_modules/@phosphor-icons/core/assets/'
const light = import.meta.glob<string>(
  '/node_modules/@phosphor-icons/core/assets/regular/{discord-logo,steam-logo,spotify-logo,globe,folder,terminal-window,camera,copy,clipboard,desktop,lock,film-strip,hard-drives,microphone,microphone-slash,moon,lightbulb,speaker-high,speaker-slash,squares-four,pencil-simple,arrow-u-up-left,plus,trash,check,x,warning,play,pause,skip-forward,skip-back,game-controller,sliders-horizontal,chat-circle,music-notes,headphones,cpu,graphics-card,thermometer,clock,crosshair,timer,chart-line,caret-up,caret-down,rocket,star,heart,flag-checkered,users,puzzle-piece,circle-notch}.svg',
  { query: '?raw', import: 'default', eager: true },
)
const bold = import.meta.glob<string>(
  '/node_modules/@phosphor-icons/core/assets/bold/{discord-logo,steam-logo,spotify-logo,globe,folder,terminal-window,camera,copy,clipboard,desktop,lock,film-strip,hard-drives,microphone,microphone-slash,moon,lightbulb,speaker-high,speaker-slash,squares-four,pencil-simple,arrow-u-up-left,plus,trash,check,x,warning,play,pause,skip-forward,skip-back,game-controller,sliders-horizontal,chat-circle,music-notes,headphones,cpu,graphics-card,thermometer,clock,crosshair,timer,chart-line,caret-up,caret-down,rocket,star,heart,flag-checkered,users,puzzle-piece,circle-notch}-bold.svg',
  { query: '?raw', import: 'default', eager: true },
)
const fill = import.meta.glob<string>(
  '/node_modules/@phosphor-icons/core/assets/fill/{discord-logo,steam-logo,spotify-logo,globe,folder,terminal-window,camera,copy,clipboard,desktop,lock,film-strip,hard-drives,microphone,microphone-slash,moon,lightbulb,speaker-high,speaker-slash,squares-four,pencil-simple,arrow-u-up-left,plus,trash,check,x,warning,play,pause,skip-forward,skip-back,game-controller,sliders-horizontal,chat-circle,music-notes,headphones,cpu,graphics-card,thermometer,clock,crosshair,timer,chart-line,caret-up,caret-down,rocket,star,heart,flag-checkered,users,puzzle-piece,circle-notch}-fill.svg',
  { query: '?raw', import: 'default', eager: true },
)

export type Weight = 'regular' | 'bold' | 'fill'

export function svg(name: string, weight: Weight) {
  if (weight === 'regular') return light[`${root}regular/${name}.svg`]
  return weight === 'bold' ? bold[`${root}bold/${name}-bold.svg`] : fill[`${root}fill/${name}-fill.svg`]
}

/** Offered in the editor. */
export const choices = ['star', 'heart', 'rocket', 'globe', 'folder', 'camera', 'terminal-window', 'game-controller', 'music-notes', 'chat-circle', 'lightbulb', 'timer']
