import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as Download from '../src/utils/download'

const { downloadFile, page } = vi.hoisted(() => ({
    downloadFile: vi.fn(),
    page: { started: true, temporaryExportable: true, shared: false },
}))

vi.mock('vite-plugin-monkey/dist/client', () => ({ unsafeWindow: {} }))
vi.mock('../src/utils/storage', () => ({ ScriptStorage: { get: () => null } }))
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }))
vi.mock('../src/page', () => ({
    checkIfConversationStarted: () => page.started,
    getChatIdFromUrl: () => page.shared ? 'share-test' : 'chat-test',
    isSharePage: () => page.shared,
    isDotPage: () => false,
    isTemporaryChat: () => false,
}))
vi.mock('../src/temporaryChat', () => ({
    checkIfTemporaryChatIsExportable: () => page.temporaryExportable,
}))
vi.mock('../src/utils/download', async importOriginal => ({
    ...await importOriginal<typeof Download>(),
    downloadFile,
}))

function serveConversation(body: Uint8Array<ArrayBuffer> | string, status = 200) {
    const fetchMock = vi.fn(async (input: string | URL) => {
        const url = String(input)
        if (url.endsWith('/api/auth/session')) return Response.json({ accessToken: 'test-session' })
        if (url.includes('/accounts/check/')) return Response.json({ accounts: {} })
        if (url.endsWith('/conversation/chat-test') || url.endsWith('/share/share-test')) {
            return new Response(body, {
                status,
                statusText: status === 401 ? 'Unauthorized' : status === 429 ? 'Too Many Requests' : 'OK',
                headers: { 'Content-Type': 'application/json', 'Retry-After': '7' },
            })
        }
        throw new Error(`Unexpected request: ${url}`)
    })
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
}

// Dynamic imports below reload session/account promises memoized at module scope.
beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    page.started = true
    page.temporaryExportable = true
    page.shared = false
    vi.stubGlobal('location', { href: 'https://chatgpt.com/c/chat-test' })
    vi.stubGlobal('document', { cookie: '', title: 'Example' })
    vi.stubGlobal('alert', vi.fn())
})

afterEach(() => vi.unstubAllGlobals())

describe('raw API response download', () => {
    it('preserves response bytes, including BOM, whitespace, escapes, duplicate keys and large numbers', async () => {
        const bytes = new TextEncoder().encode('\uFEFF{\r\n  "title": "Example 🧬", "escaped": "\\u0041", "n": 9007199254740993, "x": 1, "x": 2\r\n}\n')
        const fetchMock = serveConversation(bytes)
        const { exportToRawJson } = await import('../src/exporter/json')

        expect(await exportToRawJson()).toBe(true)

        const [name, mimeType, blob] = downloadFile.mock.calls[0]
        expect(name).toMatch(/^chatgpt-api-response-chat-test-.+\.json$/)
        expect(mimeType).toBe('application/json')
        expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes)
        expect(fetchMock.mock.calls.filter(([url]) => String(url).includes('/conversation/'))).toHaveLength(1)
        expect(downloadFile).toHaveBeenCalledTimes(1)
    })

    it('can save a successful response whose body is not valid JSON', async () => {
        const body = '{ "mapping": '
        serveConversation(body)
        const { exportToRawJson } = await import('../src/exporter/json')

        await exportToRawJson()

        expect(await downloadFile.mock.calls[0][2].text()).toBe(body)
    })

    it('downloads the share API body rather than a reconstructed page object', async () => {
        page.shared = true
        const body = '{ "share": true, "title": "Example" }\n'
        const fetchMock = serveConversation(body)
        const { exportToRawJson } = await import('../src/exporter/json')

        await exportToRawJson()

        expect(await downloadFile.mock.calls[0][2].text()).toBe(body)
        expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/share/share-test'))).toBe(true)
    })

    it.each(['home', 'uncaptured temporary chat'])('does not request or download a response on %s', async (context) => {
        page.started = context !== 'home'
        page.temporaryExportable = context !== 'uncaptured temporary chat'
        const fetchMock = serveConversation('{}')
        const { exportToRawJson } = await import('../src/exporter/json')

        expect(await exportToRawJson()).toBe(false)
        expect(alert).toHaveBeenCalledWith(context === 'home' ? 'Please start a conversation first' : 'Temporary chat could not be captured')
        expect(fetchMock).not.toHaveBeenCalled()
        expect(downloadFile).not.toHaveBeenCalled()
    })

    it.each([401, 429])('rejects HTTP %s without downloading an error body', async (status) => {
        serveConversation('{"error":"unavailable"}', status)
        const { exportToRawJson } = await import('../src/exporter/json')

        await expect(exportToRawJson()).rejects.toMatchObject(status === 429
            ? { name: 'RateLimitError', retryAfterMs: 7000, retryAfterFromServer: true }
            : { message: 'Unauthorized' })
        expect(downloadFile).not.toHaveBeenCalled()
    })
})

describe('existing JSON export', () => {
    it('still decodes, adds the conversation id, and wraps the object in an array', async () => {
        const body = { title: 'Example', mapping: {}, current_node: null }
        serveConversation(JSON.stringify(body))
        const { exportToJson } = await import('../src/exporter/json')

        expect(await exportToJson('{title}')).toBe(true)

        expect(downloadFile.mock.calls[0][1]).toBe('application/json')
        expect(JSON.parse(downloadFile.mock.calls[0][2])).toEqual([{ id: 'chat-test', ...body }])
    })

    it.each([401, 429])('retains HTTP %s handling', async (status) => {
        serveConversation('{"error":"unavailable"}', status)
        const { exportToJson } = await import('../src/exporter/json')

        await expect(exportToJson('{title}')).rejects.toMatchObject(status === 429
            ? { name: 'RateLimitError', retryAfterMs: 7000 }
            : { message: 'Unauthorized' })
        expect(downloadFile).not.toHaveBeenCalled()
    })
})
