// Merge the plus and minus sign types
export type NumberPartType =
	| Exclude<Intl.NumberFormatPartTypes, 'minusSign' | 'plusSign'>
	| 'sign'
	| 'prefix'
	| 'suffix'
// These need to be separated for the discriminated union to work:
// https://www.typescriptlang.org/play/?target=99&ssl=8&ssc=1&pln=9&pc=1#code/C4TwDgpgBAIglgczsKBeKBvKpIC4oDkcAdsBAhAE4FQA+hAZpQIYDGwcA9sQQNxQA3ZgBsArhHzFRAWwBGVKAF8AsACgc0AMIALZpTSZs4CYVa7q-QSPH4AzsEokEStWoaji7LsSgATTgDKwKIMDAAUYHrA+PBIKPQ6egCUmGpQUHAMUBFRAHQaaKjoRKTkVDS09JGUwPnGhcVMbBzcBCkYaelQ1cCdilAQwrbQHapd3VFQAPRTUAA8ALTY2nC2GbY8KImUADRQwnAA1tAAkgS+AwAekOzZAPxJfWqKQA
type IntegerPart = { type: NumberPartType & 'integer'; value: number }
type FractionPart = { type: NumberPartType & 'fraction'; value: number }
type DigitPart = IntegerPart | FractionPart
type SymbolPart = {
	type: Exclude<NumberPartType, 'integer' | 'fraction'>
	value: string
}

export type NumberPartKey = string
type KeyedPart = { key: NumberPartKey }
export type KeyedDigitPart = DigitPart & KeyedPart & { pos: number }
export type KeyedSymbolPart = SymbolPart & KeyedPart
export type KeyedNumberPart = KeyedDigitPart | KeyedSymbolPart

export type Format = Omit<Intl.NumberFormatOptions, 'notation'> & {
	notation?: Exclude<Intl.NumberFormatOptions['notation'], 'scientific' | 'engineering'>
}

export type Value = Exclude<
	Parameters<typeof Intl.NumberFormat.prototype.formatToParts>[0],
	bigint | undefined
>

const numeralSets: Record<string, readonly string[]> = {}

export function formatToData(
	value: Value,
	formatter: Intl.NumberFormat,
	prefix?: string,
	suffix?: string
) {
	const parts: Array<
		Omit<Intl.NumberFormatPart, 'type'> & { type: Intl.NumberFormatPartTypes | 'prefix' | 'suffix' }
	> = formatter.formatToParts(value)
	if (prefix) parts.unshift({ type: 'prefix', value: prefix })
	if (suffix) parts.push({ type: 'suffix', value: suffix })

	const pre: KeyedNumberPart[] = []
	const _integer: Array<IntegerPart | SymbolPart> = [] // we do a second pass to key these from RTL
	const fraction: KeyedNumberPart[] = []
	const post: KeyedNumberPart[] = []

	const counts: Partial<Record<NumberPartType, number>> = {}
	const generateKey = (type: NumberPartType) =>
		`${type}:${(counts[type] = (counts[type] ?? -1) + 1)}`

	// Keep spin arithmetic numeric. Only look up a numbering system when we encounter
	// a non-ASCII digit, without inheriting rounding, grouping or currency options.
	let numerals: readonly string[] | undefined
	const digitValue = (digit: string) => {
		const n = Number(digit)
		if (!Number.isNaN(n)) return n
		if (!numerals) {
			const { numberingSystem } = formatter.resolvedOptions()
			numerals = numeralSets[numberingSystem] ??= Object.freeze(
				Array.from(
					new Intl.NumberFormat('en', { numberingSystem, useGrouping: false }).format(9876543210)
				).reverse()
			)
		}
		return numerals.indexOf(digit)
	}

	let valueAsString = ''
	let seenInteger = false,
		seenDecimal = false
	for (const part of parts) {
		valueAsString += part.value

		// Merge plus and minus sign types (doing it this way appeases TypeScript)
		const type: NumberPartType =
			part.type === 'minusSign' || part.type === 'plusSign' ? 'sign' : part.type

		if (type === 'integer') {
			seenInteger = true
			for (const d of part.value) _integer.push({ type, value: digitValue(d) })
		} else if (type === 'group') {
			_integer.push({ type, value: part.value })
		} else if (type === 'decimal') {
			seenDecimal = true
			fraction.push({ type, value: part.value, key: generateKey(type) })
		} else if (type === 'fraction') {
			for (const d of part.value) {
				fraction.push({
					type,
					value: digitValue(d),
					key: generateKey(type),
					pos: -1 - counts[type]!
				})
			}
		} else {
			;(seenInteger || seenDecimal ? post : pre).push({
				type,
				value: part.value,
				key: generateKey(type)
			})
		}
	}

	const integer: KeyedNumberPart[] = []
	// Key the integer parts RTL, for better layout animations
	for (let i = _integer.length - 1; i >= 0; i--) {
		const p = _integer[i]!
		integer.unshift(
			p.type === 'integer'
				? {
						...p,
						key: generateKey(p.type),
						pos: counts[p.type]!
					}
				: {
						...p,
						key: generateKey(p.type)
					}
		)
	}

	return {
		pre,
		integer,
		fraction,
		post,
		...(numerals && { numerals }),
		valueAsString,
		value: typeof value == 'string' ? parseFloat(value) : value
	}
}

export type Data = ReturnType<typeof formatToData>
