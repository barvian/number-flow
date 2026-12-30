import type { Data, KeyedNumberPart } from './formatter'
import { css, html } from './util/string'
import { halfMaskHeight, maskHeight } from './styles'
import { BROWSER } from 'esm-env'

export const ServerSafeHTMLElement =
	BROWSER && typeof HTMLElement !== 'undefined'
		? HTMLElement
		: (class {} as unknown as typeof HTMLElement) // for types

export const styles = css`
	:host {
		display: inline-block;
		direction: ltr;
		white-space: nowrap;
		line-height: 1;
	}

	span {
		display: inline-block;
	}

	:host([data-will-change]) span {
		will-change: transform;
	}

	.number,
	.digit {
		padding: ${halfMaskHeight} 0;
	}

	.symbol {
		white-space: pre; /* some symbols are spaces or thin spaces */
	}
`

const renderPart = (part: KeyedNumberPart, numerals?: readonly string[]) => {
	const { type, value } = part
	const digit = typeof value === 'number'
	return `<span class="${digit ? 'digit' : 'symbol'}" part="${digit ? `digit ${type}-digit` : `symbol ${type}`}"${'dir' in part ? ` dir="${part.dir}"` : ''}>${digit && numerals ? numerals[value] : value}</span>`
}

const renderSection = (section: KeyedNumberPart[], part: string, numerals?: readonly string[]) =>
	`<span part="${part}">${section.reduce((str, p) => str + renderPart(p, numerals), '')}</span>`

export const renderFallbackStyles = (elementSuffix = '') => css`
	:where(number-flow${elementSuffix}) {
		line-height: 1;
	}

	number-flow${elementSuffix} > span {
		font-kerning: none;
		display: inline-block;
		padding: ${maskHeight} 0;
	}
`

export const renderInnerHTML = (
	data: Data,
	{ nonce, elementSuffix }: { nonce?: string; elementSuffix?: string } = {}
) =>
	// shadowroot="open" non-standard attribute for old Chrome:
	html`<template shadowroot="open" shadowrootmode="open"
			><style${nonce ? ` nonce="${nonce}"` : ''}>${styles}</style
			><span role="img" aria-label="${data.valueAsString}"
				>${renderSection(data.pre, 'left')}<span part="number" class="number"
					>${renderSection(data.integer, 'integer', data.numerals)}${renderSection(data.fraction, 'fraction', data.numerals)}</span
				>${renderSection(data.post, 'right')}</span
			></template
		><style${nonce ? ` nonce="${nonce}"` : ''}>${renderFallbackStyles(elementSuffix)}</style
		><span dir="${data.dir}">${data.valueAsString}</span>`
