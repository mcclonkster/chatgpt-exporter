// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const downloadFile = vi.hoisted(() => vi.fn())

vi.mock('vite-plugin-monkey/dist/client', () => ({ unsafeWindow: {} }))
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }))
vi.mock('../src/utils/download', async importOriginal => ({
    ...await importOriginal<typeof import('../src/utils/download')>(),
    downloadFile,
}))

vi.stubGlobal('location', new URL('https://chatgpt.com/c/test-conversation'))

const { exportToRenderedHtml, snapshotRenderedTurn } = await import('../src/exporter/renderedHtml')

beforeEach(() => {
    downloadFile.mockClear()
    vi.stubGlobal('alert', vi.fn())
})

afterEach(() => {
    document.body.replaceChildren()
})

function openTurn(html: string) {
    document.body.innerHTML = `<main id="thread"><article data-testid="conversation-turn-1">${html}</article></main>`
    const turn = document.querySelector<HTMLElement>('article')!
    Object.defineProperty(turn, 'offsetHeight', { value: 100 })
    return turn
}

function parse(html: string) {
    return new DOMParser().parseFromString(html, 'text/html')
}

describe('rendered HTML', () => {
    it('captures current values, selectable text, and SVG as static HTML', () => {
        const turn = openTurn(`
            <h2>Shipping benchmark</h2>
            <input type="range" min="1" max="10" step="1" value="2">
            <input type="checkbox">
            <select><option value="17">Alpha</option><option value="29">Beta</option></select>
            <textarea>Original note</textarea>
            <button>Reset</button>
            <output>148</output>
            <svg viewBox="0 0 300 16"><rect width="215" height="16" style="fill: #00a2c7"></rect></svg>
        `)
        turn.querySelector<HTMLInputElement>('input[type=range]')!.value = '5'
        turn.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked = true
        turn.querySelector('select')!.value = '29'
        turn.querySelector('textarea')!.value = 'Updated note'

        const snapshot = snapshotRenderedTurn(turn)
        const saved = parse(snapshot.html)
        expect(saved.querySelector('h2')?.textContent).toBe('Shipping benchmark')
        expect(saved.querySelector('output')?.textContent).toBe('148')
        expect(saved.querySelector<HTMLInputElement>('input[type=range]')?.value).toBe('5')
        expect(saved.querySelector<HTMLInputElement>('input[type=range]')?.step).toBe('1')
        expect(saved.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true)
        expect(saved.querySelector('select')?.value).toBe('29')
        expect(saved.querySelector('textarea')?.value).toBe('Updated note')
        expect(saved.querySelector('svg rect')?.getAttribute('width')).toBe('215')
        expect(saved.querySelectorAll(':disabled')).toHaveLength(5)
        expect(turn.querySelector('button')?.disabled).toBe(false)
        expect(snapshot.omitted).toBe(false)
    })

    it('excludes active and hidden markup and reports unavailable content', () => {
        const turn = openTurn(`
            <p>Visible copy</p>
            <p hidden>Hidden copy</p>
            <p style="display:none">Hidden by CSS</p>
            <details><summary>Collapsed</summary><p>Unopened detail</p></details>
            <script type="application/json">Hidden application state</script>
            <button onclick="reset()">Reset</button>
            <input type="password" value="Sensitive input">
            <a href="javascript:reset()">Unsafe link</a>
            <object title="Embedded content"></object>
            <svg><foreignObject><div>Unsupported SVG content</div></foreignObject></svg>
        `)
        const { html, omitted } = snapshotRenderedTurn(turn)

        expect(html).toContain('Visible copy')
        expect(html).toContain('Collapsed')
        expect(html).toContain('Rendered HTML content unavailable')
        expect(html).not.toMatch(/Hidden copy|Hidden by CSS|Unopened detail|Hidden application state|onclick|javascript:|Sensitive input|Embedded content|Unsupported SVG content/)
        expect(omitted).toBe(true)
    })

    it('downloads the open conversation with a distinct filename and inline content', async () => {
        document.title = 'Snapshot & benchmark'
        openTurn('<p>Current state</p><output>148</output>')

        expect(await exportToRenderedHtml('{title}')).toBe(true)
        expect(downloadFile).toHaveBeenCalledOnce()
        const [filename, mime, html] = downloadFile.mock.calls[0]
        expect(filename).toMatch(/-rendered\.html$/)
        expect(mime).toBe('text/html')
        expect(html).toContain('Snapshot &amp; benchmark')
        const saved = parse(html)
        expect(saved.querySelector('main output')?.textContent).toBe('148')
        expect(saved.querySelector('meta[http-equiv="Content-Security-Policy"]')?.getAttribute('content')).toContain('default-src \'none\'')
        expect(saved.querySelector('script, link')).toBeNull()
    })

    it('labels an incomplete conversation and reports missing embedded content', async () => {
        const turn = openTurn('<video title="Unavailable"></video>')
        const wrapper = document.createElement('div')
        wrapper.setAttribute('data-turn-id-container', 'loaded')
        wrapper.setAttribute('data-is-intersecting', '')
        turn.before(wrapper)
        wrapper.append(turn)
        const placeholder = wrapper.cloneNode(false) as HTMLElement
        placeholder.dataset.turnIdContainer = 'unavailable'
        placeholder.style.setProperty('--last-known-height', '100px')
        wrapper.before(placeholder)
        const unwrapped = document.createElement('article')
        unwrapped.dataset.testid = 'conversation-turn-2'
        unwrapped.textContent = 'Turn without a placeholder'
        Object.defineProperty(unwrapped, 'offsetHeight', { value: 100 })
        wrapper.after(unwrapped)

        expect(await exportToRenderedHtml('{title}')).toBe(true)
        const html = downloadFile.mock.calls[0][2]
        expect(html).toContain('Rendered HTML history incomplete')
        expect(html).toContain('Rendered HTML media incomplete')
        expect(html).toContain('Turn without a placeholder')
    })

    it('does not download an empty snapshot', async () => {
        expect(await exportToRenderedHtml('{title}')).toBe(false)
        expect(alert).toHaveBeenCalledWith('Please start a conversation first')
        expect(downloadFile).not.toHaveBeenCalled()
    })
})
