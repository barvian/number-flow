import { getLevels, resolveDir, stripMarks, toVisualOrder, type Dir } from './bidi'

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
	/** Only set if it's not the default (`ltr`) */
	dir?: Dir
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
	suffix?: string,
	/** Inferred from the locale unless it's `ltr` or `rtl` */
	dir?: string | null
) {
	const parts: Array<
		Omit<Intl.NumberFormatPart, 'type'> & { type: Intl.NumberFormatPartTypes | 'prefix' | 'suffix' }
	> = formatter.formatToParts(value)
	if (prefix) parts.unshift({ type: 'prefix', value: prefix })
	if (suffix) parts.push({ type: 'suffix', value: suffix })

	const resolvedDir = resolveDir(formatter, dir)
	const levels = getLevels(
		parts.map((p) => p.value),
		resolvedDir
	)

	let pre: KeyedNumberPart[] = []
	const _integer: Array<IntegerPart | SymbolPart> = [] // we do a second pass to key these from RTL
	const fraction: KeyedNumberPart[] = []
	let post: KeyedNumberPart[] = []
	const symbolLevels = new Map<KeyedNumberPart, number>()
	let numberLevel = 0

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
	for (const [i, part] of parts.entries()) {
		valueAsString += part.value

		// Merge plus and minus sign types (doing it this way appeases TypeScript)
		const type: NumberPartType =
			part.type === 'minusSign' || part.type === 'plusSign' ? 'sign' : part.type

		if (type === 'integer') {
			numberLevel = levels?.[i] ?? 0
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
			// The levels account for any invisible bidi marks, so they're not needed anymore:
			const value =
				levels && type !== 'prefix' && type !== 'suffix' ? stripMarks(part.value) : part.value
			if (!value) continue
			const symbol: KeyedSymbolPart = { type, value, key: generateKey(type) }
			if (levels) {
				symbolLevels.set(symbol, levels[i]!)
				if (levels[i]! % 2) symbol.dir = 'rtl'
			}
			;(seenInteger || seenDecimal ? post : pre).push(symbol)
		}
	}

	if (levels) {
		const toItem = (part: KeyedNumberPart) => ({ part, level: symbolLevels.get(part)! })
		const number = { part: undefined, level: numberLevel }
		const ordered = toVisualOrder([...pre.map(toItem), number, ...post.map(toItem)])
		const numberIndex = ordered.indexOf(number)
		pre = ordered.slice(0, numberIndex).map((item) => item.part!)
		post = ordered.slice(numberIndex + 1).map((item) => item.part!)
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
		dir: resolvedDir,
		valueAsString,
		value: typeof value == 'string' ? parseFloat(value) : value
	}
}

export type Data = ReturnType<typeof formatToData>
