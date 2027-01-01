# Design

The owner chose **Glass** on 2027-01-01 from three designs, with its own mixer and its side panel for editing. This file says what it is made of,
so that new parts look as if they had always been there. The values live in `web/src/deck/tokens.css`. Change them there, not here.

## The idea

rustymix's sibling: quiet frosted panes and thin lines over a picture. **Colour only where it means something**: a mixer channel, something
that is on, a value, a result. Everything else is ink on glass. If a page looks busy, take colour away first.

## Colours

| Variable | Use |
|---|---|
| `--ink`, `--soft` | Text and icons; explanations and units |
| `--ink-inverse` | On top of ink, such as the Done button |
| `--pane`, `--pane-strong`, `--pane-pressed` | Tiles; the editing panel and a tile in the hand; a tile under a finger |
| `--chosen`, `--field`, `--track`, `--edge` | The current page; buttons and fields in the panel; the empty part of a slider; the thin line around a pane |
| `--coral` Game, `--blue` Chat, `--violet` Media, `--green` Aux, `--pink` Mic | The mixer channels, the same as in rustymix. Tiles can use them too |
| `--teal`, `--danger` | Volume and master; failures and Delete |
| `--around` | Around the iPad in the PC's editor. The wallpapers have their own colours, in `web/src/deck/wallpapers.ts` |

Every colour has a light and a dark value, through `light-dark()`. Colours are deeper on light and brighter on dark, as in rustymix.
An element with `data-tone="blue"` gets that colour as `--tone`. `plain` is ink.

## Glass

A pane is `--pane`, blurred with `--frost`, with a one-point line in `--edge`. Glass needs a picture behind it, so the picture stays still while
pages slide over it. Don't lay a pane on another pane, except for the editing panel and an open folder.

## Wallpaper

Six are ready-made: Hills, Dunes, Waves, Aurora, Embers and Slate. They are drawn, not photographed, and each has a light and a dark version. An own picture
gets a thin veil, white or black, so that words on the glass stay easy to read. The deck has one wallpaper, a page can have its own, and the PC page has
another one. A new one fades in over the old one.

## Space and shape

- A page has large, normal or small tiles: 6 by 4, 8 by 5 or 9 by 6 places sideways, and 4 by 6, 6 by 7 or 7 by 8 upright. Icons and labels follow, through
  `data-tiles`. `--gap` between tiles and `--pad` around the page stay the same.
- Round corners: `--round-tile`, `--round-panel`, `--round-folder`, and `--round-small` for fields.
- Anything to tap is at least `--finger` high. Some small choices in the editing panel are a little narrower.

## Text and icons

- Figtree, in `--text-small`, `--text`, `--text-label`, `--text-title`, `--text-song` and `--text-number`. Large numbers are thin, labels medium.
- Phosphor icons in the regular weight. 42 points on a tile, top left, with the label at the bottom left. An emoji, a program's own icon or an own picture can
  take that place, and is then a little larger, because it has no thin lines.

## Tiles

Stat, dial, now playing and mixer channel are only on the example page so far, at `/example`.

| Kind | Look |
|---|---|
| Button | Icon in its colour, and a label. Small arrows at the top right if it also reacts to swiping up or down |
| Toggle | A button with a switch. The icon turns grey when off |
| Slider, mixer channel | rustymix's slider: number, thin rail, white pill, label. Grey and "Off" when muted |
| Dial | Three quarters of a ring, with the number in the middle |
| Stat | Name, number with a small unit, and a line with a light fill below it |
| Now playing | The cover, with a blurred copy of it tinting the whole tile. Cover on the left, or on top when the tile is tall |
| Clock | Thin digits and the date |
| Folder | Small pictures of what is inside. Opens as a pane in the middle while the page behind it fades |

**Background:** glass is the normal one. A tile can also be filled with its colour, and then everything on it is in `--ink-inverse`, or with its own picture,
and then the label is white on a shadow. Both are the owner's choice for a few tiles. Ready-made pages use only glass.

**What a tile shows while it works:** the icon turns into a spinner, then a green check, or a red warning with the reason in place of the label. A folder closes half a second after something in it worked, and stays open if it failed.
A failure also shakes the tile once and stays longer.

**The tile with a slider or a switch** shows by itself that it worked, so it has no check. It still shakes when it fails.

## Messages

- **Dialog** (`Dialog.svelte`): a question or an explanation in `--pane-strong`, in the middle, with the deck darker behind it. The button that goes on is in ink
  and says what it does, such as “Shut down the PC”. Never “OK” for something that can't be undone. For choosing from many things it is `large`: it keeps its
  size while the contents change, and they scroll between the title and the buttons.
- **A sentence below the pages**, when a reason doesn't fit on a tile. It leaves by itself.
- **No connection:** the tiles turn paler, and the bar says “Looking for your PC…”.

## Other pages

Pairing, the page about the certificate and the page on the PC have the same picture, with their text on `--pane-strong`. Their look is in `web/src/pages/look.css`.

## Movement

| What | How |
|---|---|
| Under a finger | At once (`--time-press`): the tile shrinks to 95% and brightens, then springs back (`--spring`) |
| Tiles moving, panels | `--time-move` with `--ease` |
| Pages | Follow the finger, then `--time-page` with `--ease` |

If the iPad is set to reduce motion, all of this is instant.

## Touch

- Sideways changes the page, also from a tile or an upright fader. Dials, the seek bar, and the master and Game-Chat sliders keep the finger.
- Tap, hold, swipe up and swipe down are four separate actions of a tile.
- Values follow the finger from where they were. They never jump.
- Hold an empty place, or tap Edit, to edit.

## Edit mode

Tiles shrink a little and empty places get outlines. The chosen tile gets a line in ink. Every tile has a corner to pull. The bar at the bottom turns into
Undo, Add tile, Page, Deck and Done.

One panel at a time is open, 336 points wide: about the chosen **tile** (on the side away from it), about the **page**, or about the whole **deck**. Light or dark is in
the last one. A panel holds small things that change at once. What needs a choice from many, such as an icon, a program or what a tile does, opens a dialog.

A folder opens on the left while editing, so that the panel has room. Its tiles are changed like others, and dragged to change their order.

In the PC's browser it is the same editor. The deck is drawn as an iPad, smaller if needed, and the panel stands beside it. “Turn upright” shows the other direction.

## Panels and dialogs, in parts

| Part | Use |
|---|---|
| `.field` | Something to type or to choose from a list |
| `.chip` | One of a few choices in a dialog. In ink when chosen |
| `.segments` | Two or three choices that exclude each other, in a panel |
| `.wide` | A whole line to press in a panel: an icon, words, and an arrow if it opens something |
