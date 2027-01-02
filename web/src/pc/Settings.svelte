<script lang="ts">
  // What belongs to the whole deck, and to this window.
  import { holds, mostPages, type Page, type Theme, themes, type Wallpaper } from '../deck/deck.svelte.ts'
  import { coolest, hottest, type Limits, usual } from '../deck/gauges.ts'
  import Icon from '../deck/Icon.svelte'
  import { standard } from '../deck/wallpapers.ts'
  import type { Computer } from './computer.svelte.ts'
  import type { Desk } from './desk.svelte.ts'
  import DiscordSettings from './DiscordSettings.svelte'
  import Miniature from './Miniature.svelte'
  import WallpaperPicker from './WallpaperPicker.svelte'

  const { desk, computer }: { desk: Desk; computer: Computer } = $props()
  const deck = $derived(desk.deck)
  const tools = $derived(deck.pc.tools)
  const url = (id: string) => tools?.url(id)
  const parts: [keyof Limits, string, string][] = [['cpu', 'CPU', 'cpu'], ['gpu', 'GPU', 'graphics-card']]
  const full = $derived(deck.pages.length >= mostPages)
  const share = (degrees: number) => `${((degrees - coolest) / (hottest - coolest)) * 100}%`
</script>

{#snippet title(icon: string, name: string, about: string)}
  <header><Icon name={icon} /><h3>{name}</h3><p class="soft">{about}</p></header>
{/snippet}

{#snippet behind(icon: string, name: string, about: string, page: Page | undefined, value: Wallpaper | undefined, choose: (w: Wallpaper) => void)}
  <section class="card picture" aria-label={name}>
    <div class="now"><Miniature wallpaper={value} {url} {page} /></div>
    <div>
      {@render title(icon, name, about)}
      <WallpaperPicker {tools} {value} {choose} row />
    </div>
  </section>
{/snippet}

<div class="settings">
  <h2>Look</h2>
  <section class="card beside" aria-label="Light or dark">
    {@render title('circle-half', 'Light or dark', 'For the iPad and this window. “System” follows each of them.')}
    <div class="themes">
      {#each Object.entries(themes) as [id, name] (id)}
        <button type="button" aria-pressed={deck.theme === id} onclick={() => deck.setTheme(id as Theme)}>
          <span class="sides">
            {#each id === 'system' ? (['light', 'dark'] as const) : [id as 'light' | 'dark'] as theme (theme)}
              <span><Miniature wallpaper={deck.wallpaper} {url} page={deck.current} {theme} /></span>
            {/each}
          </span>
          {name}
        </button>
      {/each}
    </div>
  </section>
  <div class="pair">
    {@render behind('device-tablet', 'Wallpaper of the deck', 'Behind all pages on the iPad. A page can also have its own.', deck.current, deck.wallpaper, (w) => deck.setWallpaper(w))}
    {@render behind('app-window', 'Background of this window', 'Shines through softly behind everything here.', undefined, computer.info?.wallpaper ?? standard, (w) => void computer.setWallpaper(w))}
  </div>

  <h2>On the iPad</h2>
  <section class="card beside" aria-label="How long to hold">
    {@render title('timer', 'How long to hold', 'Until a tile does what it does when held. Let go before, and nothing happens.')}
    <div class="segments">
      {#each holds as seconds (seconds)}
        <button type="button" aria-pressed={deck.hold === seconds} onclick={() => deck.setHold(seconds)}>{seconds} s</button>
      {/each}
    </div>
  </section>
  <section class="card" aria-label="When a temperature is hot">
    {@render title('thermometer', 'When a temperature is hot', `From here on, it turns orange or red. rustydeck starts with ${usual.cpu.join(' and ')} °C for the CPU, and ${usual.gpu.join(' and ')} °C for the GPU.`)}
    <div class="parts">
      {#each parts as [part, name, icon] (part)}
        {const [warm, hot] = $derived(deck.limits[part])}
        <div>
          <h4><Icon name={icon} />{name}</h4>
          <div class="scale" aria-hidden="true" style:--warm={share(warm)} style:--hot={share(hot)}><i></i><i></i><i></i></div>
          <div class="ends soft" aria-hidden="true"><span>{coolest} °C</span><span>{hottest} °C</span></div>
          <div class="limits">
            {#each [['warm', 'Orange'], ['hot', 'Red']] as const as [which, colour], i (which)}
              <label data-tone={which === 'warm' ? 'orange' : 'red'}>
                <i></i><span>{colour} from</span>
                <input
                  class="field"
                  type="number"
                  aria-label={`${name}: ${colour.toLowerCase()} from`}
                  min={coolest + i}
                  max={hottest - 1 + i}
                  value={deck.limits[part][i]}
                  onchange={(e) => {
                    if (e.currentTarget.value) deck.setLimit(part, which, e.currentTarget.valueAsNumber)
                    // What doesn't fit becomes the nearest that does
                    e.currentTarget.value = String(deck.limits[part][i])
                  }}
                /> °C
              </label>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>

  <h2>Programs</h2>
  <DiscordSettings {computer} {title} />

  <h2>Pages</h2>
  <section class="card beside" aria-label="Pages in a file">
    {@render title('file', 'Pages in a file', 'For keeping a copy, or for another PC. One page alone: right-click it on the left.')}
    <div class="buttons">
      <button type="button" class="push" onclick={() => (desk.asking = { what: 'export', pages: $state.snapshot(deck.pages) as Page[] })}><Icon name="upload-simple" />Export all pages…</button>
      <label class={['push', 'pick', { off: full }]}>
        <Icon name="download-simple" />Import pages…
        <input
          type="file"
          accept=".json,application/json"
          aria-label="Import pages"
          disabled={full}
          onchange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) desk.asking = { what: 'import', file }
          }}
        />
      </label>
    </div>
  </section>
</div>

<style>
  /* It follows its own width, not that of the window */
  .settings { container-type: inline-size; padding-bottom: 24px; }
  h2 { margin: 30px 2px 10px; font-size: var(--text-title) !important; }
  h2:first-child { margin-top: 0; }
  .card { padding: 18px 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--side); }
  .card + .card, .pair { margin-top: 10px; }
  header { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2px 10px; align-items: center; }
  header :global(.icon) { font-size: 20px; }
  header p { grid-column: 2; text-wrap: pretty; }
  .beside { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 16px 40px; align-items: center; }

  .themes { display: grid; grid-template-columns: repeat(3, 148px); gap: 14px; }
  .themes button { display: grid; gap: 8px; text-align: center; }
  .themes [aria-pressed='true'] { font-weight: 600; }
  .sides { display: grid; border-radius: 10px; }
  .sides > span { grid-area: 1 / 1; }
  .sides > span + span { clip-path: polygon(62% 0, 100% 0, 100% 100%, 38% 100%); }
  .themes button:hover .sides { box-shadow: 0 0 0 2px var(--raised), 0 0 0 4px var(--line); }
  .themes [aria-pressed='true'] .sides, .themes [aria-pressed='true']:hover .sides { box-shadow: 0 0 0 2px var(--raised), 0 0 0 4px var(--coral); }

  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .pair .card { margin: 0; }
  .picture { display: grid; gap: 18px; align-content: start; }
  .picture header { margin-bottom: 14px; }
  .now { width: min(100%, 280px); justify-self: center; }

  .segments { min-width: 260px; }
  .parts { display: grid; grid-template-columns: 1fr 1fr; gap: 24px 48px; margin-top: 20px; }
  h4 { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; font-size: inherit; font-weight: 600; }
  .scale { display: grid; grid-template-columns: var(--warm) calc(var(--hot) - var(--warm)) minmax(0, 1fr); height: 10px; border-radius: 5px; overflow: hidden; }
  .scale i { background: var(--track); }
  .scale i + i { border-left: 2px solid var(--raised); background: var(--orange); }
  .scale i + i + i { background: var(--red); }
  .ends { display: flex; justify-content: space-between; margin-top: 4px; font-size: var(--text-small); }
  .limits { display: flex; flex-wrap: wrap; gap: 10px 24px; margin-top: 12px; }
  .limits label { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
  .limits span { min-width: 80px; }
  .limits input { width: 72px; }
  .limits i { width: 12px; height: 12px; border-radius: 50%; background: var(--tone); }
  .buttons { display: flex; flex-wrap: wrap; gap: 8px; }

  @container (width < 820px) {
    .beside:has(.themes) { grid-template-columns: minmax(0, 1fr); }
    .pair { grid-template-columns: minmax(0, 1fr); }
    .picture { grid-template-columns: 200px minmax(0, 1fr); gap: 22px; }
  }
  @container (width < 620px) {
    .beside { grid-template-columns: minmax(0, 1fr); }
    .segments { justify-self: start; }
    .themes { grid-template-columns: repeat(3, minmax(0, 148px)); }
    .parts { gap: 24px; }
  }
  @container (width < 480px) {
    .picture, .parts { grid-template-columns: minmax(0, 1fr); }
    .now { justify-self: start; width: 200px; }
  }
</style>
