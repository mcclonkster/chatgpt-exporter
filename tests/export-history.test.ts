import { beforeEach, describe, expect, it, vi } from 'vitest'

const store = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../src/utils/storage', () => ({
    ScriptStorage: {
        get: (key: string) => store.get(key) ?? null,
        set: (key: string, value: unknown) => store.set(key, structuredClone(value)),
    },
}))

// Constants read `location` at import time.
vi.stubGlobal('location', { href: 'https://chatgpt.com/' })

const { KEY_EXPORTED_UPDATE_TIMES } = await import('../src/constants')
const { filterByExportStatus, filterByUpdatePeriod, markExported } = await import('../src/utils/exportHistory')

// `update_time` as the list API returns it, ISO strings
const exported = { id: 'a', update_time: '2026-01-01T00:00:00Z' }
const changed = { id: 'b', update_time: '2026-01-02T00:00:00Z' }
const fresh = { id: 'c', update_time: '2026-01-03T00:00:00Z' }
const list = [exported, changed, fresh]
const ids = (items: { id: string }[]) => items.map(item => item.id)

describe('export history', () => {
    beforeEach(() => {
        store.clear()
        markExported('Markdown', [exported, { ...changed, update_time: '2026-01-01T00:00:00Z' }])
    })

    it('selects by status', () => {
        expect(ids(filterByExportStatus(list, 'all', 'Markdown'))).toEqual(['a', 'b', 'c'])
        expect(ids(filterByExportStatus(list, 'not_exported', 'Markdown'))).toEqual(['c'])
        expect(ids(filterByExportStatus(list, 'updated', 'Markdown'))).toEqual(['b'])
        expect(ids(filterByExportStatus(list, 'not_exported_or_updated', 'Markdown'))).toEqual(['b', 'c'])
    })

    it('tracks each format on its own', () => {
        expect(ids(filterByExportStatus(list, 'not_exported', 'HTML'))).toEqual(['a', 'b', 'c'])

        markExported('HTML', list)
        expect(ids(filterByExportStatus(list, 'not_exported_or_updated', 'HTML'))).toEqual([])
        expect(ids(filterByExportStatus(list, 'not_exported_or_updated', 'Markdown'))).toEqual(['b', 'c'])
    })

    it('starts each format from the records made before the split', () => {
        store.clear()
        store.set(KEY_EXPORTED_UPDATE_TIMES, { a: Date.parse(exported.update_time) })

        expect(ids(filterByExportStatus(list, 'not_exported', 'HTML'))).toEqual(['b', 'c'])

        markExported('HTML', [fresh])
        expect(ids(filterByExportStatus(list, 'not_exported', 'HTML'))).toEqual(['b'])
        // Other formats still start from the old records
        expect(ids(filterByExportStatus(list, 'not_exported', 'Markdown'))).toEqual(['b', 'c'])
        expect(store.get(KEY_EXPORTED_UPDATE_TIMES)).toEqual({ a: Date.parse(exported.update_time) })
    })
})

describe('selection by update date', () => {
    it('includes local midnight and now for today, but excludes yesterday and future updates', () => {
        const now = new Date(2026, 11, 5, 12, 30).getTime()
        const midnight = new Date(2026, 11, 5).getTime()
        const conversations = [
            { id: 'yesterday', update_time: (midnight - 1) / 1000 },
            { id: 'midnight', update_time: midnight / 1000 },
            { id: 'now', update_time: now / 1000 },
            { id: 'future', update_time: (now + 1) / 1000 },
        ]

        expect(ids(filterByUpdatePeriod(conversations, 'today', now))).toEqual(['midnight', 'now'])
    })

    it.each([
        { label: 'year boundary', today: new Date(2026, 0, 1), yesterday: new Date(2025, 11, 31) },
        { label: 'spring clock change', today: new Date(2026, 2, 9), yesterday: new Date(2026, 2, 8) },
        { label: 'autumn clock change', today: new Date(2026, 10, 2), yesterday: new Date(2026, 10, 1) },
    ])('uses the whole previous local calendar day across $label', ({ today, yesterday }) => {
        const conversations = [
            { id: 'too-old', update_time: (yesterday.getTime() - 1) / 1000 },
            { id: 'start', update_time: yesterday.toISOString() },
            { id: 'end', update_time: (today.getTime() - 1) / 1000 },
            { id: 'today', update_time: today.toISOString() },
        ]
        const now = today.getTime() + 12 * 60 * 60 * 1000

        expect(ids(filterByUpdatePeriod(conversations, 'yesterday', now))).toEqual(['start', 'end'])
    })

    it('uses a rolling seven-day interval, including last week and the exact cutoff', () => {
        const now = new Date(2026, 10, 5, 12, 30).getTime()
        const cutoff = now - 7 * 24 * 60 * 60 * 1000
        const conversations = [
            { id: 'too-old', update_time: (cutoff - 1) / 1000 },
            { id: 'cutoff', update_time: cutoff / 1000 },
            { id: 'last-week', update_time: (now - 6 * 24 * 60 * 60 * 1000) / 1000 },
            { id: 'now', update_time: now / 1000 },
            { id: 'future', update_time: (now + 1) / 1000 },
        ]

        expect(ids(filterByUpdatePeriod(conversations, 'week', now))).toEqual(['cutoff', 'last-week', 'now'])
    })

    it('accepts ISO strings and Unix seconds, and leaves missing or invalid timestamps unselected', () => {
        const now = new Date(2026, 11, 5, 12, 30).getTime()
        const conversations = [
            { id: 'iso', update_time: new Date(now).toISOString() },
            { id: 'seconds', update_time: now / 1000 },
            { id: 'missing' },
            { id: 'invalid', update_time: 'not a timestamp' },
        ]

        expect(ids(filterByUpdatePeriod(conversations, 'today', now))).toEqual(['iso', 'seconds'])
    })
})
