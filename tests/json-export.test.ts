import JSZip from 'jszip'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApiConversationWithId } from '../src/api'
import type { ExportFileProgress } from '../src/utils/exportTarget'

const downloadFile = vi.hoisted(() => vi.fn())

// The userscript client touches `document` and constants read `location` at import time.
vi.mock('vite-plugin-monkey/dist/client', () => ({ unsafeWindow: {} }))
vi.stubGlobal('location', { href: 'https://chatgpt.com/' })
vi.mock('../src/utils/storage', () => ({ ScriptStorage: { get: () => null } }))

// Only loaded for the single-chat export path, which this test does not use.
vi.mock('../src/i18n', () => ({ default: {} }))
vi.mock('../src/page', () => ({}))
vi.mock('../src/temporaryChat', () => ({}))

vi.mock('../src/api', () => ({
    processConversation: () => {
        throw new Error('raw JSON export must not call processConversation')
    },
}))

vi.mock('../src/utils/download', async importOriginal => ({
    ...await importOriginal<typeof import('../src/utils/download')>(),
    downloadFile,
}))

const { exportAllToJson } = await import('../src/exporter/json')

afterEach(() => downloadFile.mockClear())

describe('exportAllToJson', () => {
    it('archives each raw conversation as is', async () => {
        const raw = {
            id: 'chat-id',
            title: 'Raw conversation',
            create_time: 1,
            update_time: 2,
            current_node: 'assistant',
            mapping: {
                assistant: {
                    id: 'assistant',
                    children: [],
                    message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['Hi'] } },
                },
            },
        } as unknown as ApiConversationWithId

        await exportAllToJson('{title}', [raw])

        const [, mimeType, blob] = downloadFile.mock.calls[0]
        expect(mimeType).toBe('application/zip')

        const zip = await JSZip.loadAsync(await blob.arrayBuffer())
        const files = Object.values(zip.files)
        expect(files).toHaveLength(1)
        expect(JSON.parse(await files[0].async('string'))).toEqual(raw)
    })

    it('reports file preparation, compression and browser handoff without changing JSON contents', async () => {
        const conversations = ['one', 'two'].map(id => ({
            id,
            title: 'Example',
            create_time: 1,
            update_time: 2,
            current_node: null,
            mapping: {},
            unknown_field: { keep: [false, null, 'example'] },
        })) as unknown as ApiConversationWithId[]
        const progress: ExportFileProgress[] = []

        await exportAllToJson('{title}', conversations, [], undefined, 1, 1, {
            kind: 'zip',
            onProgress: event => progress.push(event),
        })

        expect(progress.filter(event => event.phase === 'preparing')).toEqual([
            { phase: 'preparing', completed: 0, total: 2 },
            { phase: 'preparing', completed: 1, total: 2 },
            { phase: 'preparing', completed: 2, total: 2 },
        ])
        const percentages = progress.filter(event => event.phase === 'compressing').map(event => event.percent)
        expect(percentages[0]).toBe(0)
        expect(percentages.every((percent, index) => percent >= 0 && percent < 100 && (index === 0 || percent > percentages[index - 1]))).toBe(true)
        expect(progress.slice(-3)).toEqual([
            { phase: 'finalizing' },
            { phase: 'starting-download' },
            { phase: 'download-requested' },
        ])
        const zip = await JSZip.loadAsync(await downloadFile.mock.calls[0][2].arrayBuffer())
        expect(JSON.parse(await zip.file('Example.json')!.async('string'))).toEqual(conversations[0])
        expect(JSON.parse(await zip.file('Example (1).json')!.async('string'))).toEqual(conversations[1])
    })
})
