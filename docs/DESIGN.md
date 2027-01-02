# Design

The owner chose **Glass** on 2027-01-01 from three designs, with its own mixer. This file says what it is made of,
so that new parts look as if they had always been there. The values live in `web/src/deck/tokens.css`. Change them there, not here.

## The idea

rustymix's sibling: quiet frosted panes and thin lines over a picture. **Colour only where it means something**: a mixer channel, something
that is on, a value, a result. Everything else is ink on glass. If a page looks busy, take colour away first.

## Colours

| Variable | Use |
|---|---|
| `--ink`, `--soft` | Text and icons; explanations and units |
| `--ink-inverse` | On top of ink, such as the main button of a dialog |
| `--pane`, `--pane-strong`, `--pane-pressed` | Tiles; dialogs and a tile in the hand; a tile under a finger |
| `--chosen`, `--field`, `--track`, `--edge` | The current page; buttons and fields; the empty part of a slider; the thin line around a pane |
| `--coral` Game, `--blue` Chat, `--violet` Media, `--green` Aux, `--pink` Mic | The mixer channels, the same as in rustymix. Tiles can use them too |
| `--teal`, `--danger` | Volume and master; failures and Delete |
| `--grey`, `--red`, `--orange`, `--yellow`, `--lime`, `--indigo`, `--magenta`, `--brown` | Only for tiles, to choose from. White can be read on each light value, and ink on each dark one (at least 4.5 to 1) |
| `--around` | Before a wallpaper is there. The wallpapers have their own colours, in `web/src/deck/wallpapers.ts` |

Every colour has a light and a dark value, through `light-dark()`. Colours are deeper on light and brighter on dark, as in rustymix.
An element with `data-tone="blue"` gets that colour as `--tone`. `plain` is ink.

## Glass

A pane is `--pane`, blurred with `--frost`, with a one-point line in `--edge`. Glass needs a picture behind it, so the picture stays still while
pages slide over it. Don't lay a pane on another pane, except for an open folder.

## Wallpaper

Six are ready-made: Hills, Dunes, Waves, Aurora, Embers and Slate. They are drawn, not photographed, and each has a light and a dark version. An own picture
gets a thin veil, white or black, so that words on the glass stay easy to read. The deck has one wallpaper, a page can have its own, and the PC's window has
another one. A new one fades in over the old one.

## Space and shape

- A page has large, normal or small tiles: 6 by 4, 8 by 5 or 9 by 6 places sideways, and 4 by 6, 6 by 7 or 7 by 8 upright. Icons and labels follow, through
  `data-tiles`. `--gap` between tiles and `--pad` around the page stay the same.
- Round corners: `--round-tile`, `--round-panel`, `--round-folder`, and `--round-small` for fields.
- Anything to tap is at least `--finger` high. That is for fingers: the PC's window has its own, smaller measures.

## Text and icons

- Figtree, in `--text-small`, `--text`, `--text-label`, `--text-title`, `--text-song` and `--text-number`. Large numbers are thin, labels medium.
- Phosphor icons in the regular weight. 42 points on a tile, top left, with the label at the bottom left. An emoji, a program's own icon or an own picture can
  take that place, and is then a little larger, because it has no thin lines.

## Tiles

The dial is only on the example page so far, at `/example`.

| Kind | Look |
|---|---|
| Button | Icon in its colour, and a label. Small arrows at the top right if it also reacts to swiping up or down |
| Toggle | A button with a switch. The icon turns grey when off |
| Slider, mixer channel | rustymix's slider: number, thin rail, white pill, label. Grey and "Off" when muted |
| Dial | Three quarters of a ring, with the number in the middle |
| Now playing | The concept **Card**: the cover, with a blurred copy of it tinting the whole tile. See below |
| PC stat | One of four designs. **Duo**: a large number over its last minute, the others as chips. **Rings**: one for each part of the PC, usage outside and temperature inside. **Bars**: a list. **Lines**: the last minute of each number, one above the other, never two scales in one graph. Only a temperature changes colour: `--orange` when warm, `--red` when hot, from the degrees in Settings. The newest is on the right, and a dash stands where there is no number |
| Clock | Thin digits and the date |
| Discord call | **Strip**: the channel and the server, faces with names, then Mute, Deafen and Leave. Shows what fits: one wide row, a small stack of faces with Mute only, or faces in rows when it is two or more high. People who don't fit are behind “+5” |
| Folder | Small pictures of what is inside. Opens as a pane in the middle while the page behind it fades |

**Now playing** fits itself to its tile. The owner chose these three:

| Shape | What is on it |
|---|---|
| Wide (4 by 2) | Cover on the left; song, seek bar with times, and the buttons on the right |
| Square (2 by 2) | Cover on top, song and buttons below. A taller one has the seek bar too |
| Strip (2 by 1) | Small cover, song, play and next. A longer one has “previous” too |

“Nothing is playing” stands there otherwise. Without a length, such as for a live stream, there is no seek bar. What a program doesn't allow is pale.

**Background:** glass is the normal one. A tile can also be filled with its colour, and then everything on it is in `--ink-inverse`, or with its own picture,
and then the label is white on a shadow. Both are for a few tiles that matter most, such as the microphone in the Gaming Deck.

**What a tile shows while it works:** the icon turns into a spinner, then a green check, or a red warning with the reason in place of the label. A folder closes half a second after something in it worked, and stays open if it failed.
A failure also shakes the tile once and stays longer.

**The tile with a slider or a switch** shows by itself that it worked, so it has no check. It still shakes when it fails.

**The Discord call:** who talks has a ring in `--green`. A face without a picture has the first letter of the name, in a colour that stays the same for that person. What is off is `--danger` on a face and
filled with `--pink` on a key, as for the microphone in rustymix. Live is a label in `--danger`, and only ever on the owner. Loudness opens in a dialog, which a tap beside it also closes. While there is no call, two lines
say why and what to do. The tile has no colour or background to choose, because its colours already mean something.

**The mixer** is a whole page, without tiles. On top one pane with Master, ChatMix and the headset, below it five panes: Game, Chat, Media, Aux, Mic. Each has its name and number, a tall fader with the live level inside the rail,
mute, and its apps. A small dot in the channel's colour means that an app plays. A carried app is solid and casts a shadow, its old place turns pale, and the column it would go to gets a border in its colour. While the headset's wheel
sets the ChatMix, the knob is only a thin line. If there is no mixer, one pane says why in a few words, and below what helps, with a button if it can start rustymix.

## Messages

- **Dialog** (`Dialog.svelte`): a question or an explanation in `--pane-strong`, in the middle, with the deck darker behind it. The button that goes on is in ink
  and says what it does, such as “Shut down the PC”. Never “OK” for something that can't be undone. For choosing from many things it is `large`: it keeps its
  size while the contents change, and they scroll between the title and the buttons.
- **A sentence below the pages**, when a reason doesn't fit on a tile. It leaves by itself.
- **No connection:** the tiles turn paler, and the bar says “Looking for your PC…”.

## The dock

The pages, and at the end a **lock**, only if a page comes up by itself with a program. Open: pages change by themselves. Closed and pale behind: this page stays. A sentence says so after each tap.

## Other pages

Pairing and the page about the certificate have the same picture, with their text on `--pane-strong`. The look of the second is in `web/src/pages/look.css`.

## Movement

| What | How |
|---|---|
| Under a finger | At once (`--time-press`): the tile shrinks to 95% and brightens, then springs back (`--spring`) |
| Holding | A line in the tile's colour runs around it, and closes when the hold counts. It starts after 0.1 s, so a tap shows nothing of it. A hold takes 1, 3, 5 or 10 seconds, as set on the PC. Letting go before it counts does nothing, not even the tap. Only on tiles that do something when held |
| Tiles moving, panels | `--time-move` with `--ease` |
| Pages | Follow the finger, then `--time-page` with `--ease` |

If the iPad is set to reduce motion, all of this is instant. A hold then shows a pale line, which turns strong when it counts: what tells something is never simply left out.

## Touch

- Sideways changes the page, also from a tile or an upright fader. Dials, the seek bar, and the master and Game-Chat sliders keep the finger.
- Tap, hold, swipe up and swipe down are four separate actions of a tile.
- Values follow the finger from where they were. They never jump.
- Nothing on the iPad starts editing.

## The window on the PC

The owner said of 0.5.0 that it “looks like a mobile app”. So this is a **desktop window**, for a mouse and a keyboard, and not the deck made larger. It fills the browser
window, whatever its size, and nothing floats.

| Column | What is in it |
|---|---|
| Left, 228 points | **Pages**, then **Add a tile**, with one click for each kind. Below: iPads, Add an iPad, Settings |
| Middle | A bar with Undo, Redo, the name, Sideways or Upright, and whether everything is saved. Under it the iPad, as large as there is room for. iPads and Settings take this place |
| Right, 296 points | The chosen **tile**, or the **page** if none is chosen. Small things change at once. What needs a choice from many opens a dialog |

- **Measures:** words 14 points, buttons and fields 32 high, corners 6 round. They are the same variables as on the iPad, set again in `web/src/pc/pc.css`. The drawn
  iPad (`.ipad`) takes the normal ones, so that it looks exactly as on the real one.
- **Colours:** `--side`, `--middle` and `--raised` for the columns and dialogs, `--control` for buttons and fields, `--hover` under the mouse, `--line` for thin lines. The
  wallpaper shines through a little, blurred, as in Windows 11. The line in coral on the left shows where you are.
- **Mouse:** everything that can be pressed changes under it. The corner of a tile shows only there, or when the tile is chosen. A right click has a menu on tiles, beside them and on pages.
  A double click opens a folder, or asks what the tile should do. Pages are dragged to sort them.
- **Keys:** Ctrl+Z, Ctrl+Y, Ctrl+C, X, V and D, Delete, F2 for the name, arrows to move a tile and Shift with arrows for its size, Page Up and Page Down, and Esc.
  Menus and tooltips name them.

| Part | Use |
|---|---|
| `.line` | A row on the left |
| `.push`, `.tool` | A button with words; one with only an icon, which needs a `title` |
| `.field`, `.segments` | Something to type or to choose from a list; two or three choices that exclude each other |
| `.chip` | One of a few choices in a dialog. In ink when chosen |
| `.part` | A block in the right column, with a line below it |
| `.group` | A block in iPads |
| `.card` in `Settings.svelte` | A block in Settings: an icon, a name and one line about it, and what is chosen beside or below it. It follows its own width with `@container`, never that of the window |
| `Miniature.svelte` | The owner's page, or this window, as a small picture. For choosing how something looks |
