import i18n from '../i18n'
import { checkIfConversationStarted, getChatIdFromUrl } from '../page'
import { getBase64FromImg } from '../utils/dom'
import { downloadFile, getFileNameWithFormat } from '../utils/download'
import { getColorScheme } from '../utils/utils'
import { escapeHtml } from './htmlTemplate'
import { captureRenderedTurns } from './image'

const HTML_TAGS = new Set('a abbr article b blockquote br button caption code col colgroup dd div dl dt em figcaption figure h1 h2 h3 h4 h5 h6 hr i img input kbd label li mark meter ol optgroup option output p pre progress s samp section select small span strong sub sup table tbody td textarea tfoot th thead time tr u ul'.split(' '))
const SVG_NS = 'http://www.w3.org/2000/svg'
const SVG_TAGS = new Set('svg g path rect circle ellipse line polyline polygon text tspan title desc'.split(' '))
const SVG_ATTRS = 'viewBox preserveAspectRatio d x y x1 x2 y1 y2 width height rx ry cx cy r points transform dx dy rotate'.split(' ')
const ATTRS = 'lang dir title role aria-label aria-hidden aria-valuenow aria-valuemin aria-valuemax aria-valuetext aria-checked aria-selected aria-expanded colspan rowspan scope start reversed datetime'.split(' ')
const INPUT_TYPES = new Set('text number range checkbox radio date time color email tel url search'.split(' '))
const RASTER_DATA = /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[\w+/=]+$/i
const MAX_IMAGE_PIXELS = 16_000_000

// Added 2026-12-08. Match the conversation chrome hidden by the PNG export.
const OMIT = [
    'script',
    'style',
    'template',
    'noscript',
    'link',
    'meta',
    '[hidden]',
    '[inert]',
    '[role="separator"]',
    '.turn-action-controls',
    '[data-markdown-copy="code-block"] button',
    '[role="group"]:has([data-testid="copy-turn-action-button"])',
].join(', ')

const STYLES = [
    'display',
    'position',
    'inset',
    'transform',
    'transform-origin',
    'z-index',
    'opacity',
    'box-sizing',
    'width',
    'height',
    'min-width',
    'max-width',
    'min-height',
    'max-height',
    'overflow',
    'margin',
    'padding',
    'border',
    'border-radius',
    'box-shadow',
    'outline',
    'color',
    'background-color',
    'background-image',
    'font',
    'line-height',
    'letter-spacing',
    'text-align',
    'text-decoration',
    'text-transform',
    'text-overflow',
    'white-space',
    'overflow-wrap',
    'word-break',
    'direction',
    'vertical-align',
    'align-content',
    'align-items',
    'align-self',
    'justify-content',
    'justify-items',
    'justify-self',
    'gap',
    'flex',
    'flex-direction',
    'flex-wrap',
    'grid-template-columns',
    'grid-template-rows',
    'grid-column',
    'grid-row',
    'grid-auto-flow',
    'list-style-type',
    'list-style-position',
    'border-collapse',
    'border-spacing',
    'accent-color',
    'object-fit',
    'object-position',
]
const SVG_STYLES = [
    'display',
    'width',
    'height',
    'max-width',
    'color',
    'fill',
    'fill-opacity',
    'fill-rule',
    'stroke',
    'stroke-width',
    'stroke-opacity',
    'stroke-linecap',
    'stroke-linejoin',
    'stroke-dasharray',
    'opacity',
    'font',
    'text-anchor',
    'dominant-baseline',
]
const RESOURCE_STYLE = /url\s*\(|(?:-webkit-)?image-set\s*\(|\\/i

function copyAttributes(source: Element, copy: Element, names: string[]) {
    for (const name of names) {
        const value = source.getAttribute(name)
        if (value !== null) copy.setAttribute(name, value)
    }
}

function copyControlState(source: Element, copy: HTMLElement) {
    if (source instanceof HTMLInputElement) {
        copyAttributes(source, copy, ['type', 'min', 'max', 'step'])
        copy.setAttribute('value', source.value)
        copy.toggleAttribute('checked', source.checked)
    }
    if (source instanceof HTMLSelectElement) copyAttributes(source, copy, ['multiple', 'size'])
    if (source instanceof HTMLOptionElement) {
        copy.setAttribute('value', source.value)
        copy.toggleAttribute('selected', source.selected)
    }
    if (source instanceof HTMLTextAreaElement) copyAttributes(source, copy, ['rows', 'cols'])
    if (source instanceof HTMLProgressElement || source instanceof HTMLMeterElement) {
        copyAttributes(source, copy, ['value', 'min', 'max', 'low', 'high', 'optimum'])
    }
    if (source.matches('button, input, select, textarea')) copy.setAttribute('disabled', '')
}

function imageData(source: HTMLImageElement | HTMLCanvasElement) {
    if (source instanceof HTMLImageElement) {
        const src = source.currentSrc || source.src
        if (RASTER_DATA.test(src)) return src
        if (!source.complete || !source.naturalWidth || source.naturalWidth * source.naturalHeight > MAX_IMAGE_PIXELS) return ''
    }
    else if (source.width * source.height > MAX_IMAGE_PIXELS) return ''

    try {
        const data = source instanceof HTMLImageElement ? getBase64FromImg(source) : source.toDataURL('image/png')
        return RASTER_DATA.test(data) ? data : ''
    }
    catch {
        // The pixels of a cross-origin image or canvas might be inaccessible.
        return ''
    }
}

/** Copy visible markup and current control values into an inert document. */
export function snapshotRenderedTurn(turn: HTMLElement) {
    const doc = document.implementation.createHTMLDocument('')
    let omitted = false

    const unavailable = () => {
        omitted = true
        const placeholder = doc.createElement('span')
        placeholder.textContent = i18n.t('Rendered HTML content unavailable')
        return placeholder
    }

    function copyNode(source: Node): Node | null {
        if (source.nodeType === Node.TEXT_NODE) return doc.createTextNode(source.textContent ?? '')
        if (!(source instanceof Element) || source.matches(OMIT)) return null

        const style = getComputedStyle(source)
        if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0'
            || style.contentVisibility === 'hidden') return null

        const tag = source.localName
        const svg = source.namespaceURI === SVG_NS
        if (svg && !SVG_TAGS.has(tag)) {
            omitted = true
            return null
        }
        if (source instanceof HTMLInputElement) {
            if (source.type === 'hidden') return null
            if (!INPUT_TYPES.has(source.type)) return unavailable()
        }
        if (source.matches('iframe, object, embed, video, audio')) return unavailable()

        const copy = svg
            ? doc.createElementNS(SVG_NS, tag) as SVGElement
            : doc.createElement(tag === 'canvas' ? 'img' : HTML_TAGS.has(tag) ? tag : 'div')
        copyAttributes(source, copy, ATTRS)
        if (svg) copyAttributes(source, copy, SVG_ATTRS)

        for (const name of svg ? SVG_STYLES : STYLES) {
            const value = style.getPropertyValue(name)
            if (!value) continue
            if (RESOURCE_STYLE.test(value)) omitted = true
            else copy.style.setProperty(name, value)
        }

        if (source === turn || ['fixed', 'sticky'].includes(style.position)) {
            copy.style.position = 'relative'
            copy.style.inset = 'auto'
        }
        if (source === turn) {
            copy.style.margin = '0 auto'
            copy.style.height = 'auto'
            copy.style.minHeight = '0'
            copy.style.maxHeight = 'none'
            copy.style.transform = 'none'
        }

        if (copy instanceof HTMLElement) copyControlState(source, copy)
        if (source instanceof HTMLAnchorElement && /^https?:\/\//i.test(source.href)) {
            copy.setAttribute('href', source.href)
            copy.setAttribute('rel', 'noreferrer')
        }
        if (source instanceof HTMLImageElement || source instanceof HTMLCanvasElement) {
            const src = imageData(source)
            if (!src) return unavailable()
            copy.setAttribute('src', src)
            copy.setAttribute('alt', source instanceof HTMLImageElement ? source.alt : i18n.t('Rendered canvas'))
            return copy
        }
        if (source instanceof HTMLTextAreaElement) {
            copy.textContent = source.value
            return copy
        }

        for (const child of Array.from(source.childNodes)) {
            // Freeze details in their current state. Closed details keep only their summary.
            if (source instanceof HTMLDetailsElement && !source.open
                && !(child instanceof Element && child.localName === 'summary')) continue
            const childCopy = copyNode(child)
            if (childCopy) copy.appendChild(childCopy)
        }
        return copy
    }

    const snapshot = copyNode(turn)
    return { html: snapshot instanceof Element ? snapshot.outerHTML : '', omitted }
}

export async function exportToRenderedHtml(fileNameFormat: string) {
    if (!checkIfConversationStarted()) {
        alert(i18n.t('Please start a conversation first'))
        return false
    }

    const { title } = document
    const url = location.href
    const chatId = getChatIdFromUrl() || undefined
    const theme = getColorScheme()
    const lang = document.documentElement.lang || 'en'
    const dir = document.documentElement.dir === 'rtl' ? 'rtl' : 'ltr'
    const snapshot = await captureRenderedTurns(snapshotRenderedTurn)
    if (snapshot === undefined) return false
    const turns = snapshot?.turns.filter(turn => turn.html)
    if (!snapshot || !turns?.length || location.href !== url) {
        alert(i18n.t('Failed to capture rendered HTML'))
        return false
    }

    const partial = snapshot.partial || turns.length < snapshot.turns.length
    const note = (key: string) => `<p>${escapeHtml(i18n.t(key))}</p>`
    const html = `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}" dir="${dir}" data-theme="${theme}">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
    <title>${escapeHtml(title)}</title>
    <style>
        html { color-scheme: light; color: #0d0d0d; }
        html[data-theme="dark"] { color-scheme: dark; color: #ececec; }
        body { margin: 0; padding: 1rem; font: 1rem system-ui, sans-serif; }
        main { margin: auto; }
        header { margin: 0 auto 1rem; max-width: 60rem; }
        .rendered-turn { margin-block: 1rem; overflow: auto; }
    </style>
</head>
<body style="background-color: ${escapeHtml(snapshot.backgroundColor)};">
    <header>
        <h1>${escapeHtml(title)}</h1>
        ${note('Rendered HTML snapshot')}
        ${partial ? note('Rendered HTML history incomplete') : ''}
        ${turns.some(turn => turn.omitted) ? note('Rendered HTML media incomplete') : ''}
    </header>
    <main>
        ${turns.map(turn => `<div class="rendered-turn">${turn.html}</div>`).join('\n        ')}
    </main>
</body>
</html>`

    const fileName = getFileNameWithFormat(`${fileNameFormat}-rendered`, 'html', { title, chatId })
    downloadFile(fileName, 'text/html', html)
    return true
}
