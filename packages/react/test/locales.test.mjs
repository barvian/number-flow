import assert from 'node:assert/strict'
import test from 'node:test'
import NumberFlow from '@number-flow/react'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const value = 1234.5

function checkLocale(locales) {
	const html = renderToStaticMarkup(createElement(NumberFlow, { value, locales }))
	const expected = new Intl.NumberFormat(locales).format(value)
	assert.ok(html.includes(`aria-label="${expected}"`), `Expected label ${expected}`)
	assert.ok(html.includes(`<span>${expected}</span>`), `Expected fallback ${expected}`)
}

test('keeps separate formatters for different Intl.Locale objects', () => {
	checkLocale(new Intl.Locale('en-US'))
	checkLocale(new Intl.Locale('de-DE'))
})

test('distinguishes Intl.Locale objects in fallback lists', () => {
	checkLocale([new Intl.Locale('de-DE'), 'fr-FR'])
	checkLocale([new Intl.Locale('en-US'), 'fr-FR'])
})
