// @vitest-environment happy-dom
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiConversationWithId } from '../src/api'
import type { ExportTarget } from '../src/utils/exportTarget'
import type * as Constants from '../src/constants'
import type * as Utils from '../src/utils/utils'

type JsonExporter = (format: string, conversations: ApiConversationWithId[], meta: unknown, project: unknown, part: number, total: number, target: ExportTarget) => Promise<{ succeeded: ApiConversationWithId[], failed: [] }>
const state = vi.hoisted(() => ({ exportJson: vi.fn<JsonExporter>(), batchSize: 100 }))
vi.mock('vite-plugin-monkey/dist/client', () => ({
    unsafeWindow: globalThis,
    monkeyWindow: globalThis,
    GM_info: {},
    GM_getValue: undefined,
    GM_setValue: undefined,
    GM_deleteValue: undefined,
    GM_listValues: undefined,
    GM_addValueChangeListener: undefined,
    GM_removeValueChangeListener: undefined,
    GM_xmlhttpRequest: undefined,
}))
vi.mock('../src/constants', async importOriginal => ({
    ...await importOriginal<typeof Constants>(),
    get EXPORT_OPERATION_BATCH() { return state.batchSize },
}))
vi.mock('../src/utils/utils', async importOriginal => ({
    ...await importOriginal<typeof Utils>(),
    // Exercise real queue transitions without API backoff delays.
    sleep: () => {
        const { promise, resolve } = Promise.withResolvers<void>()
        setTimeout(resolve, 0)
        return promise
    },
}))
vi.mock('../src/exporter/json', () => ({
    exportAllToJson: (...args: Parameters<JsonExporter>) => state.exportJson(...args),
    exportAllToOfficialJson: vi.fn(),
    exportAllToTavern: vi.fn(),
}))

let host: HTMLDivElement
let target: ExportTarget | undefined
let release: (value: boolean) => void
let reject: (error: Error) => void
let conversationRequests: string[]

const tick = () => {
    const { promise, resolve } = Promise.withResolvers<void>()
    setTimeout(resolve, 0)
    return promise
}
async function settle() {
    for (let i = 0; i < 8; i++) await act(tick)
}
function button(label: string) {
    const found = [...document.querySelectorAll('button')].find(element => element.textContent?.trim() === label)
    if (!found) throw new Error(`Missing button: ${label}`)
    return found
}
async function startExport() {
    // Reloading is intentional: the dialog caches conversations at module scope.
    const { ExportDialog } = await import('../src/ui/ExportDialog')
    await act(async () => render(<ExportDialog format="{title}" open onOpenChange={() => {}} />, host))
    await settle()
    await act(async () => {
        const format = document.querySelector<HTMLSelectElement>('.ce-action-bar select')!
        format.value = 'JSON (ZIP)'
        format.dispatchEvent(new Event('change', { bubbles: true }))
        const selection = document.querySelector<HTMLSelectElement>('.ce-toolbar-status')!
        selection.value = 'all'
        selection.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await settle()
    await act(async () => button('Export').click())
    await settle()
    expect(state.exportJson).toHaveBeenCalledTimes(1)
}

beforeAll(async () => {
    await import('../src/ui/ExportDialog')
}, 30_000)

beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    localStorage.clear()
    target = undefined
    state.batchSize = 100
    conversationRequests = []
    host = document.createElement('div')
    document.body.append(host)
    const pending = Promise.withResolvers<boolean>()
    release = pending.resolve
    reject = pending.reject
    state.exportJson.mockImplementation(async (_format, conversations, _meta, _project, _part, _total, destination) => {
        target = destination
        destination.onProgress?.({ phase: 'preparing', completed: 0, total: conversations.length })
        await pending.promise
        return { succeeded: conversations, failed: [] }
    })
    vi.stubGlobal('alert', vi.fn())
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL) => {
        const url = String(input)
        if (url.includes('/api/auth/session')) return Response.json({ accessToken: 'test-session' })
        if (url.includes('/accounts/check/')) return Response.json({ accounts: {} })
        if (url.includes('/gizmos/snorlax/sidebar')) return Response.json({ items: [], cursor: null })
        if (url.includes('/conversations')) {
            const items = ['one', 'two'].map(id => ({ id, title: id, create_time: '2026-01-01T00:00:00Z', update_time: '2026-01-01T00:00:00Z' }))
            return Response.json({ items, total: 2, offset: 0, limit: 100 })
        }
        if (url.includes('/conversation/')) {
            const id = url.split('/').pop()!
            conversationRequests.push(id)
            return Response.json({ id, title: id, mapping: {}, create_time: 1, update_time: 2 })
        }
        throw new Error(`Unexpected request: ${url}`)
    }))
})

afterEach(async () => {
    release(true)
    await settle()
    render(null, host)
    host.remove()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

describe('export preparation progress', () => {
    it('stays busy after all fetches finish and shows real file stages until the browser handoff', async () => {
        await startExport()
        expect(conversationRequests).toEqual(['one', 'two'])
        expect(document.querySelector('.ce-progress-name')?.textContent).toBe('Preparing JSON files')
        expect(document.querySelector('.ce-progress-count')?.textContent).toBe('0/2')
        expect(button('Export').disabled).toBe(true)

        await act(async () => target!.onProgress?.({ phase: 'compressing', percent: 37 }))
        expect(document.querySelector('.ce-progress-name')?.textContent).toBe('Compressing ZIP')
        expect(document.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('37')
        expect(document.querySelector('.ce-progress-count')?.textContent).toBe('37%')

        await act(async () => target!.onProgress?.({ phase: 'finalizing' }))
        expect(document.querySelector('.ce-progress-name')?.textContent).toBe('Finalizing ZIP')
        expect(document.querySelector('[role="progressbar"]')?.hasAttribute('aria-valuenow')).toBe(false)
        expect(button('Export').disabled).toBe(true)
        expect(document.body.textContent).not.toContain('Download requested')

        await act(async () => target!.onProgress?.({ phase: 'starting-download' }))
        expect(document.querySelector('.ce-progress-name')?.textContent).toBe('Starting download')
        await act(async () => {
            target!.onProgress?.({ phase: 'download-requested' })
            release(true)
        })
        await settle()
        expect(button('Export').disabled).toBe(false)
        expect(document.querySelector('[role="progressbar"]')).toBeNull()
        expect(document.querySelector('[role="status"]')?.textContent).toBe('Download requested — check your browser’s downloads.')
        const notice = document.querySelector<HTMLElement>('.ce-batch-note[role="status"]')!
        expect(document.querySelector('.ce-action-bar')!.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0)
    })

    it('clears preparation progress and does not record a failed ZIP as exported', async () => {
        await startExport()
        await act(async () => reject(new Error('ZIP preparation failed')))
        await settle()

        expect(document.querySelector('.ce-export-report')?.textContent).toContain('ZIP preparation failed')
        expect(button('Export').disabled).toBe(false)
        expect(document.querySelector('[role="progressbar"]')).toBeNull()
        expect(document.body.textContent).not.toContain('Download requested')
        const { getExportedTimes } = await import('../src/utils/exportHistory')
        expect(getExportedTimes('JSON (ZIP)')).toEqual({})
    })

    it('finishes the current ZIP but does not start another batch after a stop request', async () => {
        state.batchSize = 1
        await startExport()
        await act(async () => button('Stop after this batch').click())
        await act(async () => {
            target!.onProgress?.({ phase: 'download-requested' })
            release(true)
        })
        await settle()

        expect(conversationRequests).toEqual(['one'])
        expect(state.exportJson).toHaveBeenCalledTimes(1)
        expect(button('Export').disabled).toBe(false)
        expect(document.body.textContent).toContain('Download requested')
    })
})
