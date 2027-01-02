// Phosphor icons (MIT, https://phosphoricons.com), in their regular weight. These are always there. library.ts has the others.
const folder = '/node_modules/@phosphor-icons/core/assets/regular/'
const all = import.meta.glob<string>(
  '/node_modules/@phosphor-icons/core/assets/regular/{discord-logo,steam-logo,spotify-logo,globe,folder,terminal-window,camera,copy,clipboard,desktop,lock,film-strip,hard-drives,microphone,microphone-slash,moon,lightbulb,speaker-high,speaker-slash,squares-four,pencil-simple,arrow-u-up-left,plus,trash,check,x,warning,play,pause,skip-forward,skip-back,game-controller,sliders-horizontal,chat-circle,music-notes,headphones,cpu,graphics-card,thermometer,clock,crosshair,timer,chart-line,caret-up,caret-down,rocket,star,heart,flag-checkered,users,puzzle-piece,circle-notch,circle-half,youtube-logo,calculator,notepad,note-pencil,gear,scissors,arrow-u-up-right,magnifying-glass,floppy-disk,selection-all,power,arrow-clockwise,play-pause,cards,arrow-square-left,arrow-square-right,arrow-counter-clockwise,plus-square,x-square,keyboard,pulse,wifi-slash,app-window,folder-open,file,text-t,desktop-tower,list-numbers,hourglass,speaker-low,image,upload-simple,download-simple,caret-left,caret-right,browsers,record,stack,numpad,arrow-left,arrow-right,link,text-b,text-italic,printer,magnifying-glass-plus,magnifying-glass-minus,mask-happy,arrows-out,minus,device-tablet,device-tablet-speaker,folder-simple-plus,sign-out,push-pin,equals,asterisk,divide,number-zero,number-one,number-two,number-three,number-four,number-five,number-six,number-seven,number-eight,number-nine,key-return,monitor-play,arrow-line-left,arrow-line-right,dot-outline,toggle-right,stop,lock-open,memory,arrow-line-down,arrow-line-up,phone-disconnect,sign-in,battery-full,battery-high,battery-medium,battery-low,battery-empty,battery-charging}.svg',
  { query: '?raw', import: 'default', eager: true },
)

export const svg = (name: string) => all[`${folder}${name}.svg`]

/** Offered first in the editor. */
export const choices = [
  'star', 'heart', 'rocket', 'globe', 'folder', 'camera', 'terminal-window', 'game-controller', 'music-notes', 'chat-circle', 'lightbulb', 'timer',
  'play-pause', 'microphone', 'headphones', 'film-strip', 'desktop', 'keyboard', 'gear', 'power', 'lock', 'moon', 'floppy-disk', 'scissors',
  'copy', 'clipboard', 'magnifying-glass', 'calculator', 'note-pencil', 'users', 'trash', 'cards', 'app-window', 'discord-logo', 'steam-logo', 'spotify-logo',
]
