import { GM_setClipboard } from 'vite-plugin-monkey/dist/client'

export async function copyReplyToClipboard(text: string, html: string) {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        try {
            await navigator.clipboard.write([new ClipboardItem({
                'text/plain': new Blob([text], { type: 'text/plain' }),
                'text/html': new Blob([html], { type: 'text/html' }),
            })])
            return
        }
        catch (error) {
            if (typeof GM_setClipboard !== 'function') throw error
        }
    }
    if (typeof GM_setClipboard === 'function') GM_setClipboard(text, 'text')
    else await navigator.clipboard.writeText(text)
}

export function copyToClipboard(text: string) {
    // Long exports can finish after the browser's click activation expires.
    if (typeof GM_setClipboard === 'function') {
        GM_setClipboard(text, 'text')
        return
    }

    try {
        // for modern browsers
        navigator.clipboard.writeText(text)
    }
    catch {
        const textarea = document.createElement('textarea')
        textarea.value = text
        document.body.appendChild(textarea)
        textarea.select()
        document.execCommand('copy')
        document.body.removeChild(textarea)
    }
}
