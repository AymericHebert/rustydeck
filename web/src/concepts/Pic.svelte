<script lang="ts" module>
  // Phosphor icons that only the concepts use
  const folder = '/node_modules/@phosphor-icons/core/assets/regular/'
  const more = import.meta.glob<string>(
    '/node_modules/@phosphor-icons/core/assets/regular/{battery-full,battery-high,battery-medium,battery-low,dots-six-vertical,sword,planet,broadcast}.svg',
    { query: '?raw', import: 'default', eager: true },
  )
</script>

<script lang="ts">
  import { svg } from '../deck/icons.ts'

  const { name }: { name: string } = $props()
</script>

<span class="icon" aria-hidden="true">{@html more[`${folder}${name}.svg`] ?? svg(name) ?? ''}</span>
