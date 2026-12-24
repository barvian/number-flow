'use client'

import * as React from 'react'
import NumberFlow from '@number-flow/react'

export default function Page() {
	const [state, setState] = React.useState<{ value: number; dir?: 'rtl' }>({ value: -1234.5 })
	return (
		<>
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
			<button onClick={() => setState({ value: 99, dir: 'rtl' })}>Change</button>
		</>
	)
}
