import { expect, test, type Locator } from '@playwright/test'
import { formatToData, type Format } from '../../packages/number-flow/src/formatter'

// Get the text of each part, from left to right
const getVisualParts = (flow: Locator) =>
	flow.locator('[part~=symbol]:not([inert]), [part~=digit]:not([inert])').evaluateAll((parts) =>
		parts
			.map((el) => {
				const current = Array.from(el.children).find((child) => !child.hasAttribute('inert'))
				return { text: (current ?? el).textContent!, left: el.getBoundingClientRect().left }
			})
			.sort((a, b) => a.left - b.left)
			.map(({ text }) => text)
			.filter((text) => text.trim())
	)

test('orders symbols based on the locale', async ({ page }) => {
	await page.goto('/rtl')
	expect(await getVisualParts(page.getByTestId('locale'))).toEqual([
		...['₪', '-', '1', ',', '2', '3', '4', '.', '5', '0']
	])
	// Shouldn't affect LTR locales:
	expect(await getVisualParts(page.getByTestId('dir'))).toEqual(['-', '5', 'km'])
})

test('updates when the value or dir changes', async ({ page, javaScriptEnabled }) => {
	test.skip(!javaScriptEnabled)
	await page.goto('/rtl', { waitUntil: 'networkidle' })
	await page.getByRole('button', { name: 'Change' }).click()

	// Poll to wait for any animations:
	await expect
		.poll(() => getVisualParts(page.getByTestId('locale')))
		.toEqual(['₪', '9', '9', '.', '0', '0'])
	await expect.poll(() => getVisualParts(page.getByTestId('dir'))).toEqual(['km', '5', '-'])
	// Nothing left over from the previous order:
	await expect(page.getByTestId('dir').locator('[part~=symbol]')).toHaveCount(3)
})

test('keeps symbols with mixed directions together', () => {
	const formatter = new Intl.NumberFormat('ar-AE', { style: 'currency', currency: 'USD' })
	for (const [value, sign] of [
		[5, []],
		[-5, ['-']]
	] as const) {
		const { pre, post } = formatToData(value, formatter)
		expect(pre.map((p) => p.value)).toEqual(['US$', '\u00a0', ...sign])
		expect(post).toEqual([])
	}
})

const LOCALES = ['fa-IR', 'ar-EG', 'ar-AE', 'he-IL', 'ur-PK', 'ckb-IQ', 'ps-AF', 'en-US']
const FORMATS: Array<{ format?: Format; prefix?: string; suffix?: string }> = [
	{},
	{ format: { signDisplay: 'always' } },
	{ format: { style: 'percent' } },
	{ format: { notation: 'compact' } },
	{ format: { notation: 'compact', compactDisplay: 'long' } },
	{ format: { style: 'unit', unit: 'kilometer' } },
	{ format: { style: 'currency', currency: 'USD' } },
	{ format: { style: 'currency', currency: 'USD', currencySign: 'accounting' } },
	{ format: { style: 'currency', currency: 'USD', currencyDisplay: 'name' } },
	{ format: { style: 'currency', currency: 'AED' } },
	{ format: { style: 'currency', currency: 'ILS' } },
	{ format: { style: 'unit', unit: 'foot', unitDisplay: 'narrow' } },
	{ prefix: '~', suffix: '/mo' },
	{ prefix: '±', suffix: ' m²' },
	{ format: { style: 'currency', currency: 'USD' }, prefix: 'از ', suffix: ' در ماه' }
]

test('orders symbols like native text', async ({ page, javaScriptEnabled }) => {
	test.skip(!javaScriptEnabled)

	const cases = LOCALES.flatMap((locale) =>
		FORMATS.flatMap(({ format, prefix, suffix }) =>
			[1234.5, -1234.5].flatMap((value) =>
				(['rtl', 'ltr'] as const).map((dir) => {
					const formatter = new Intl.NumberFormat(locale, format)
					const data = formatToData(value, formatter, prefix, suffix, dir)
					const strip = (str: string) => str.replace(/[\u200e\u200f\u061c\s]/g, '')
					// `#` stands for the number:
					const toStrings = (parts: typeof data.pre) =>
						parts.map((p) => strip(String(p.value))).filter(Boolean)
					const native = formatter.formatToParts(value).map((p) => ({
						value: p.value,
						number: ['integer', 'group', 'decimal', 'fraction'].includes(p.type)
					}))
					if (prefix) native.unshift({ value: prefix, number: false })
					if (suffix) native.push({ value: suffix, number: false })
					return {
						name: `${locale} ${dir} ${value} ${JSON.stringify({ format, prefix, suffix })}`,
						dir,
						native,
						actual: [...toStrings(data.pre), '#', ...toStrings(data.post)]
					}
				})
			)
		)
	)

	const expected = await page.evaluate(
		(cases) =>
			cases.map(({ dir, native }) => {
				const div = document.createElement('div')
				div.dir = dir
				div.style.whiteSpace = 'pre'
				const text = document.createTextNode(native.map((p) => p.value).join(''))
				div.append(text)
				document.body.append(div)

				let index = 0
				const chars = native.flatMap((p, part) =>
					Array.from({ length: p.value.length }, () => {
						const range = document.createRange()
						range.setStart(text, index)
						range.setEnd(text, index + 1)
						const { left, width } = range.getBoundingClientRect()
						return {
							visible: !/[\u200e\u200f\u061c\s]/.test(text.data[index++]!),
							center: left + width / 2,
							part: p.number ? '#' : part
						}
					})
				)
				div.remove()

				const order = chars
					.filter((c) => c.visible)
					.sort((a, b) => a.center - b.center)
					.map((c) => c.part)
					.filter((part, i, arr) => part !== arr[i - 1])
				// We purposefully keep parts together that browsers split up, e.g. US$
				if (new Set(order).size !== order.length) return null
				return order.map((part) =>
					typeof part === 'number'
						? native[part]!.value.replace(/[\u200e\u200f\u061c\s]/g, '')
						: part
				)
			}),
		cases
	)

	const comparable = cases.filter((_, i) => expected[i])
	// Make sure we aren't skipping much (WebKit reports the most split parts, ~7%):
	expect(comparable.length).toBeGreaterThan(cases.length * 0.9)
	expect(Object.fromEntries(comparable.map((c) => [c.name, c.actual]))).toEqual(
		Object.fromEntries(cases.flatMap((c, i) => (expected[i] ? [[c.name, expected[i]]] : [])))
	)
})
