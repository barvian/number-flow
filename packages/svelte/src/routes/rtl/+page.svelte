<script lang="ts">
	import NumberFlow from '$lib/index.js'

	let state: { value: number; dir?: 'rtl' } = { value: -1234.5 }
</script>

<div>
	<NumberFlow
		data-testid="locale"
		value={state.value}
		locales="he-IL"
		format={{ style: 'currency', currency: 'ILS' }}
	/>
</div>
<div>
	<NumberFlow
		data-testid="dir"
		value={-5}
		locales="en-US"
		format={{ style: 'unit', unit: 'kilometer' }}
		dir={state.dir}
	/>
</div>
<button on:click={() => (state = { value: 99, dir: 'rtl' })}>Change</button>
