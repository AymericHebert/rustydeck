<script lang="ts" module>
  // Phosphor icons that only the concepts use
  const folder = '/node_modules/@phosphor-icons/core/assets/regular/'
  const more = import.meta.glob<string>(
    '/node_modules/@phosphor-icons/core/assets/regular/{cat,robot,ghost,fish-simple,alien,phone-disconnect,sign-in,arrow-square-out,check-circle,question,screencast,fan,hard-drives,playlist,barbell,car-simple,coffee,moon-stars,waveform}.svg',
    { query: '?raw', import: 'default', eager: true },
  )
</script>

<script lang="ts">
  import { svg } from '../deck/icons.ts'

  const { name }: { name: string } = $props()
</script>

<span class="icon" aria-hidden="true">{@html more[`${folder}${name}.svg`] ?? svg(name) ?? ''}</span>
