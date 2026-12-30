/**
 * Every part is its own inline-block, so the browser can't apply its bidi algorithm across them.
 * This implements the subset of it (https://unicode.org/reports/tr9/) that formatted numbers need,
 * so the parts can be laid out in the same order as the equivalent text. It doesn't handle
 * embeddings, isolates, or nested brackets, which could only come from a custom prefix/suffix.
 */

export type Dir = 'ltr' | 'rtl'

const MARKS = /[\u200e\u200f\u061c]/g // LRM, RLM, ALM
export const stripMarks = (str: string) => str.replace(MARKS, '')

// Everything in the Hebrew/Arabic/Syriac/Thaana blocks, plus RLM:
const HAS_RTL = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufeff]/

// N'Ko and Adlam are left out because their digits also run right-to-left, unlike the others:
const RTL_SCRIPT = /Arab|Hebr|Syrc|Thaa/

// resolvedOptions() is slow, and formatters are usually cached:
const localeDirs = new WeakMap<Intl.NumberFormat, Dir>()

const getLocaleDir = (formatter: Intl.NumberFormat) => {
	let dir = localeDirs.get(formatter)
	if (!dir) {
		const { script } = new Intl.Locale(formatter.resolvedOptions().locale).maximize()
		localeDirs.set(formatter, (dir = RTL_SCRIPT.test(script ?? '') ? 'rtl' : 'ltr'))
	}
	return dir
}

/** Use an explicit direction if there is one, otherwise infer it from the locale. */
export const resolveDir = (formatter: Intl.NumberFormat, dir?: string | null): Dir =>
	dir === 'rtl' || dir === 'ltr' ? dir : getLocaleDir(formatter)

type BidiClass = 'L' | 'R' | 'AL' | 'EN' | 'AN' | 'ES' | 'CS' | 'ET' | 'ON'

// First match wins:
const CLASSES: Array<[BidiClass, RegExp]> = [
	['EN', /[0-9\u06f0-\u06f9\u00b2\u00b3\u00b9\u2070\u2074-\u2079\u2080-\u2089]/],
	['AN', /[\u0660-\u0669\u066b\u066c]/],
	['ES', /[+\-\u2212]/],
	['CS', /[,.:/\u00a0\u202f\u060c]/],
	['ET', /[%#\u00b0\u00b1\u066a\u2030-\u2034]/],
	['R', /[\u200f\u0590-\u05ff\ufb1d-\ufb4f]/],
	['AL', /[\u0600-\u08ff\ufb50-\ufdff\ufe70-\ufefe]/], // includes ALM
	['ET', /\p{Sc}/u],
	['L', /[\u200e\p{L}\p{Nd}]/u]
]

const classify = (char: string): BidiClass => CLASSES.find(([, re]) => re.test(char))?.[0] ?? 'ON'

const getCharLevels = (chars: string[], dir: Dir) => {
	const base = dir === 'rtl' ? 'R' : 'L'
	const types = chars.map(classify)
	const len = types.length
	// Numbers count as R when resolving neutrals:
	const strong = (i: number) => {
		const t = types[i]
		return t == null ? base : t === 'EN' || t === 'AN' ? 'R' : t
	}
	// Replace each run of the given types:
	const replaceRuns = (
		match: BidiClass[],
		replacer: (start: number, end: number) => BidiClass | undefined
	) => {
		for (let start = 0; start < len; start++) {
			let end = start
			while (end < len && match.includes(types[end]!)) end++
			if (end === start) continue
			const type = replacer(start, end)
			if (type) types.fill(type, start, end)
			start = end
		}
	}

	// W2, W3
	let last: BidiClass = base
	types.forEach((t, i) => {
		if (t === 'L' || t === 'R' || t === 'AL') last = t
		else if (t === 'EN' && last === 'AL') types[i] = 'AN'
		if (t === 'AL') types[i] = 'R'
	})
	// W4
	types.forEach((t, i) => {
		const prev = types[i - 1]
		if (
			prev === types[i + 1] &&
			((prev === 'EN' && (t === 'ES' || t === 'CS')) || (prev === 'AN' && t === 'CS'))
		)
			types[i] = prev
	})
	// W5
	replaceRuns(['ET'], (start, end) =>
		types[start - 1] === 'EN' || types[end] === 'EN' ? 'EN' : undefined
	)
	// W6
	replaceRuns(['ES', 'CS', 'ET'], () => 'ON')
	// W7
	last = base
	types.forEach((t, i) => {
		if (t === 'L' || t === 'R') last = t
		else if (t === 'EN' && last === 'L') types[i] = 'L'
	})
	// N0, for the parentheses in accounting formats
	const open = chars.indexOf('(')
	const close = chars.lastIndexOf(')')
	if (open >= 0 && close > open) {
		const inner = types.slice(open + 1, close).map((_, i) => strong(open + 1 + i))
		const opposite = base === 'L' ? 'R' : 'L'
		if (inner.includes(base)) types[open] = types[close] = base
		else if (inner.includes(opposite)) {
			let i = open - 1
			while (i >= 0 && types[i] === 'ON') i--
			types[open] = types[close] = strong(i) as BidiClass
		}
	}
	// N1, N2
	replaceRuns(['ON'], (start, end) => {
		const prev = strong(start - 1)
		return prev === strong(end) ? prev : base
	})
	// I1, I2
	return types.map((t) => (t === 'R' ? 1 : t === 'L' ? (base === 'L' ? 0 : 2) : 2))
}

/**
 * Get the embedding level of each string, as if they were concatenated. Returns `undefined`
 * if they're already in visual order.
 */
export const getLevels = (strs: string[], dir: Dir): number[] | undefined => {
	if (dir === 'ltr' && !HAS_RTL.test(strs.join(''))) return

	const base = dir === 'rtl' ? 1 : 0
	const getStrLevels = (strs: string[]) => {
		const charLevels = getCharLevels(Array.from(strs.join('')), dir)
		let i = 0
		return strs.map((str) => {
			const chars = Array.from(str)
			const levels = charLevels
				.slice(i, (i += chars.length))
				.filter((_, j) => stripMarks(chars[j]!))
			if (!levels.length) return base
			return levels.every((l) => l % 2 === levels[0]! % 2) ? Math.min(...levels) : undefined
		})
	}

	// Browsers would split up strings with mixed directions, e.g. put the US and $ in US$ on
	// different sides of the number. Keep them together instead, by treating them as a single
	// character in the base direction. This has to be done before getting the final levels,
	// because it affects the neutral characters (e.g. spaces) around them:
	const levels = getStrLevels(strs)
	return getStrLevels(
		strs.map((str, i) => (levels[i] == null ? (base ? '\u05d0' : 'a') : str))
	).map((level) => level ?? base)
}

/** Sort items from left to right (rule L2) */
export const toVisualOrder = <T extends { level: number }>(items: T[]): T[] => {
	const ordered = items.slice()
	for (let level = 2; level > 0; level--) {
		for (let start = 0; start < ordered.length; start++) {
			let end = start
			while (end < ordered.length && ordered[end]!.level >= level) end++
			ordered.splice(start, end - start, ...ordered.slice(start, end).reverse())
			start = end
		}
	}
	return ordered
}
