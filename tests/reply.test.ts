// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { readReply, saveOriginalReply } from '../src/exporter/reply'

const { fetchConversation, downloadFile } = vi.hoisted(() => ({ fetchConversation: vi.fn(), downloadFile: vi.fn() }))
vi.mock('../src/api', () => ({ fetchConversation }))
vi.mock('../src/utils/download', () => ({ downloadFile }))
vi.mock('../src/page', () => ({ getChatIdFromUrl: () => 'chat', isSharePage: () => false }))
vi.mock('../src/i18n', () => ({ default: { t: (key: string) => key } }))

afterEach(() => {
    document.body.replaceChildren()
    vi.clearAllMocks()
    vi.unstubAllGlobals()
})

function answer(content: string) {
    document.body.innerHTML = `<div data-talvt-turn-state="complete"><div data-dil-response>Other reply</div></div>
        <div data-talvt-turn-state="complete"><div data-turn-transcript>Private prompt
        <div data-dil-response data-dil-message-id="one">${content}</div></div>
        <div class="turn-action-controls">Copy</div></div>`
    return document.querySelector<HTMLElement>('.turn-action-controls')!
}

it('copies just the chosen card and surrounding prose, preserving order, links and table cells', () => {
    const toolbar = answer(`<p>Before</p><div data-d-component="card"><h2>Totals</h2>
        <table><tr><th>Day</th><th>Count</th></tr><tr><td><p>Monday</p></td><td>12</td></tr></table>
        <details><summary>Notes</summary><p>Loaded detail</p></details></div>
        <p>After <a href="https://example.org/report">Report</a></p>`)
    const result = readReply(toolbar)
    expect(result.text).toMatch(/^Before\s+Totals\s+Day \| Count\s+Monday \| 12\s+Notes\s+Loaded detail\s+After Report \(https:\/\/example.org\/report\)$/)
    expect(result.html).toContain('<table>')
    expect(result.html).toContain('<a href="https://example.org/report">Report</a>')
    expect(result.html).not.toMatch(/Private prompt|Other reply|Copy/)
    expect(fetchConversation).not.toHaveBeenCalled()
})

it('uses current values, labels missing embeds, and never copies executable or hidden markup', () => {
    const toolbar = answer(`<label><input type="checkbox">Done</label><input type="range" aria-label="Amount" value="1">
        <select><option>Low</option><option selected>High</option></select>
        <span role="checkbox" aria-checked="false">Next</span><pre><code>&lt;tag&gt;\n  inner</code></pre>
        <a href="javascript:alert(1)" onclick="bad()">Label</a><canvas title="Preview"></canvas>
        <script>secret</script><p style="display:none">secret</p><input type="password" value="secret">`)
    toolbar.parentElement!.querySelector('input')!.checked = true
    toolbar.parentElement!.querySelector<HTMLInputElement>('[type="range"]')!.value = '5'
    const result = readReply(toolbar)
    expect(result.text).toMatch(/\[x\] Done.*Amount: 5.*High.*\[ \] Next.*<tag>\n {2}inner.*Label.*Preview/s)
    expect(result.html).toContain('&lt;tag&gt;')
    expect(result.html + result.text).not.toMatch(/secret|javascript:|onclick|<canvas|Low/)
    expect(result.incomplete).toBe(true)
    expect(fetchConversation).not.toHaveBeenCalled()
})

it('keeps adjacent control values distinct and preserves whitespace in code', () => {
    const toolbar = answer('<input value="A"><input value="B"><pre>first\n\n\n  last</pre>')
    expect(readReply(toolbar).text).toMatch(/^A\s+B\s+first\n\n\n {2}last$/)
})

it('refuses to fetch if a recycled answer belongs to another conversation', async () => {
    const toolbar = answer('Old reply')
    toolbar.parentElement!.dataset.chatgptSelectionConversationId = 'another-chat'
    await expect(saveOriginalReply(toolbar)).rejects.toThrow()
    expect(fetchConversation).not.toHaveBeenCalled()
})

it('does not fetch on cancellation and never downloads a different message or the whole mapping', async () => {
    const toolbar = answer('Selected answer')
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    vi.stubGlobal('confirm', confirm)
    await saveOriginalReply(toolbar)
    expect(fetchConversation).not.toHaveBeenCalled()
    const other = { message: { id: 'other', author: { role: 'assistant' }, content: 'Private' } }
    fetchConversation.mockResolvedValueOnce({ mapping: { other } })
    await expect(saveOriginalReply(toolbar)).rejects.toThrow()
    expect(downloadFile).not.toHaveBeenCalled()
    const message = { id: 'one', author: { role: 'assistant' }, metadata: { model_dil_v2: { code: 'original program' } } }
    fetchConversation.mockResolvedValueOnce({ mapping: { other, one: { message } } })
    await saveOriginalReply(toolbar)
    expect(JSON.parse(downloadFile.mock.calls[0][2])).toEqual([message])
    expect(confirm).toHaveBeenCalledTimes(3)
})
