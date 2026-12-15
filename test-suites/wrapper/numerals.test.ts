import { expect, test } from '@playwright/test'
import { formatToData } from '../../packages/number-flow/src/formatter'

test('keeps localized integer and fraction digits numeric for animation', () => {
	for (const locale of ['fa-IR', 'ar-OM', 'en-u-nu-mathbold', 'en-u-nu-hanidec']) {
		const formatter = new Intl.NumberFormat(locale, { style: 'percent', minimumFractionDigits: 2 })
		const data = formatToData(12.3456, formatter)
		const parts = [...data.integer, ...data.fraction].filter((part) => 'pos' in part)
		expect(parts.map(({ value }) => value)).toEqual([1, 2, 3, 4, 5, 6])
		expect(parts.map(({ pos }) => pos)).toEqual([3, 2, 1, 0, -1, -2])
		expect(data.valueAsString).toBe(formatter.format(12.3456))
	}
})

test('updates existing wheels when the numbering system changes', async ({
	page,
	javaScriptEnabled
}) => {
	test.skip(!javaScriptEnabled)
	await page.goto('/', { waitUntil: 'networkidle' })
	const flow = page.getByTestId('flow1')
	for (const locale of ['fa-IR', 'en-US']) {
		const formatter = new Intl.NumberFormat(locale)
		await flow.evaluate(
			(el, data) => {
				Object.assign(el, { animated: false, data })
			},
			formatToData(12.34, formatter)
		)
		const digits = flow.locator('[part~=digit]:not([inert]) > :not([inert])')
		expect((await digits.allTextContents()).join('')).toBe(locale === 'fa-IR' ? '۱۲۳۴' : '1234')
	}
})
