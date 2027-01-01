// Phosphor icons (MIT, https://phosphoricons.com), in their regular weight.
const folder = '/node_modules/@phosphor-icons/core/assets/regular/'
const all = import.meta.glob<string>(
  '/node_modules/@phosphor-icons/core/assets/regular/{discord-logo,steam-logo,spotify-logo,globe,folder,terminal-window,camera,copy,clipboard,desktop,lock,film-strip,hard-drives,microphone,microphone-slash,moon,lightbulb,speaker-high,speaker-slash,squares-four,pencil-simple,arrow-u-up-left,plus,trash,check,x,warning,play,pause,skip-forward,skip-back,game-controller,sliders-horizontal,chat-circle,music-notes,headphones,cpu,graphics-card,thermometer,clock,crosshair,timer,chart-line,caret-up,caret-down,rocket,star,heart,flag-checkered,users,puzzle-piece,circle-notch,circle-half}.svg',
  { query: '?raw', import: 'default', eager: true },
)

export const svg = (name: string) => all[`${folder}${name}.svg`]

/** Offered in the editor. */
export const choices = ['star', 'heart', 'rocket', 'globe', 'folder', 'camera', 'terminal-window', 'game-controller', 'music-notes', 'chat-circle', 'lightbulb', 'timer']
