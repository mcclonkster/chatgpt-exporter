import { fetchConversation } from '../api'
import i18n from '../i18n'
import { getChatIdFromUrl, isSharePage } from '../page'
import { downloadFile } from '../utils/download'
import { escapeHtml } from './htmlTemplate'

const blocks = new Set('article blockquote caption dd div dl dt figcaption figure h1 h2 h3 h4 h5 h6 li ol p pre section table tr ul'.split(' '))
const inline = new Set('b code em i kbd mark s small strong sub sup tbody td tfoot th thead u'.split(' '))
const omit = 'script,style,template,noscript,meta,link,[hidden],[inert],[aria-hidden="true"],.turn-action-controls,[data-ce-timestamp],[data-markdown-copy="code-block"] button,.katex-html'

// Never use the entire turn as content: it can also include the prompt and tool activity.
export function replyRoots(toolbar: Element) {
    const turn = toolbar.closest('[data-talvt-turn-state], [data-testid^="conversation-turn-"], article')
    if (!turn) return []
    const roots = turn.querySelectorAll<HTMLElement>('[data-dil-response], [data-message-author-role="assistant"]')
    return Array.from(roots).filter(root => !root.closest('[hidden],[inert],[aria-hidden="true"],[data-message-author-role="user"]')
        && !root.parentElement?.closest('[data-dil-response], [data-message-author-role="assistant"]'))
}

// Build both representations from the same nodes. Never clone live markup, load a resource or click a widget.
export function readReply(toolbar: Element) {
    let incomplete = false
    function literal(text: string) {
        return { text, html: escapeHtml(text) }
    }

    function visit(node: Node, pre = false): { text: string, html: string } {
        if (node.nodeType === Node.TEXT_NODE) {
            const value = node.textContent ?? ''
            return literal(pre ? value : value.replace(/\s+/g, ' '))
        }
        if (node.nodeType !== Node.ELEMENT_NODE) return literal('')
        // Elements inside srcdoc belong to another window and have different constructors.
        const view = node.ownerDocument?.defaultView
        if (!view || !(node instanceof view.Element) || node.matches(omit)) return literal('')
        const style = view.getComputedStyle(node)
        if (style.display === 'none' || style.visibility === 'hidden' || style.contentVisibility === 'hidden') return literal('')
        const tag = node.localName
        const label = node.getAttribute('aria-label') || node.getAttribute('title') || ''
        if (tag === 'br') return { text: '\n', html: '<br>' }
        if (tag === 'hr' || node.getAttribute('data-d-component') === 'divider') return { text: '\n', html: '<hr>' }
        // Only inline documents belonging to this answer. Never open a linked frame.
        if (node instanceof view.HTMLIFrameElement && node.hasAttribute('srcdoc')) {
            const body = node.contentDocument?.body
            if (body && body.ownerDocument.URL === 'about:srcdoc') {
                const content = visit(body)
                if (content.text.trim()) return { text: `\n${content.text}\n`, html: `<div>${content.html}</div>` }
            }
        }
        if (node.matches('iframe,object,embed,canvas,video,audio,img')) {
            incomplete = true
            const description = node.getAttribute('alt') || label || tag
            return literal(`[${description}: ${i18n.t('Media not copied')}]`)
        }
        if (tag === 'svg') {
            if (node.getAttribute('data-d-component') === 'icon') return literal('')
            const values = Array.from(node.querySelectorAll('title,desc,text'), el => el.textContent).join(' ')
            if (!values && !label) return literal('')
            incomplete = true
            return literal(values || label)
        }
        if (node.matches('.katex')) return literal(node.querySelector('annotation')?.textContent || node.textContent || '')
        if (node instanceof view.HTMLInputElement || node instanceof view.HTMLTextAreaElement || node instanceof view.HTMLSelectElement) {
            if (node instanceof view.HTMLInputElement && ['password', 'hidden', 'file'].includes(node.type)) return literal('')
            if (node instanceof view.HTMLInputElement && ['checkbox', 'radio'].includes(node.type)) {
                return literal(`${node.checked ? '[x]' : '[ ]'} ${label}`)
            }
            const value = node instanceof view.HTMLSelectElement ? Array.from(node.selectedOptions, option => option.label || option.text).join(', ') : node.value
            return literal(` ${label ? `${label}: ` : ''}${value} `)
        }
        const children = Array.from(node.childNodes, child => visit(child, pre || tag === 'pre'))
        let text = children.map(child => child.text).join('')
        let html = children.map(child => child.html).join('')
        if (tag === 'tr') {
            const cells = children.filter((_, i) => node.childNodes[i] instanceof view.HTMLTableCellElement)
            return { text: `${cells.map(child => child.text.trim()).join(' | ')}\n`, html: `<tr>${html}</tr>` }
        }
        if (tag === 'a') {
            const url = URL.parse(node.getAttribute('href') || '', node.baseURI)
            if (node.hasAttribute('href') && url && ['https:', 'http:', 'mailto:'].includes(url.protocol)) {
                if (text.trim() !== url.href) text = text.trim() ? `${text} (${url.href})` : url.href
                html = `<a href="${escapeHtml(url.href)}">${html || escapeHtml(url.href)}</a>`
            }
        }
        if (node.hasAttribute('aria-checked') || node.hasAttribute('aria-pressed')) {
            const checked = node.getAttribute('aria-checked') ?? node.getAttribute('aria-pressed')
            const mark = checked === 'mixed' ? '[-] ' : checked === 'true' ? '[x] ' : '[ ] '
            text = mark + (text || label)
            html = mark + (html || escapeHtml(label))
        }
        if (node.hasAttribute('aria-valuenow')) {
            const value = node.getAttribute('aria-valuetext') ?? node.getAttribute('aria-valuenow')
            if (!text.trim()) return literal(`${label ? `${label}: ` : ''}${value}`)
        }
        if (node.matches('[role="tab"][aria-selected="false"]')) incomplete = true
        if (tag === 'li') {
            const parent = node.parentElement
            const marker = parent instanceof view.HTMLOListElement ? `${parent.start + Array.from(parent.children).indexOf(node)}.` : '-'
            text = `${marker} ${text.trim()}`
        }
        if (tag === 'summary' || tag === 'details') return { text: `\n${text}\n`, html: `<div>${html}</div>` }
        if (blocks.has(tag)) text = `\n${tag === 'pre' ? text : text.trim()}\n`
        if (blocks.has(tag) || inline.has(tag)) html = `<${tag}>${html}</${tag}>`
        return { text, html }
    }

    const parts = replyRoots(toolbar).map(root => visit(root))
    const text = parts.map(part => part.text.trim()).join('\n\n')
    return { text, html: parts.map(part => part.html).join(''), incomplete }
}

// The conversation endpoint is not message-scoped. Require consent every time, and fail closed on unmatched ids.
export async function saveOriginalReply(toolbar: Element) {
    const chatId = getChatIdFromUrl()
    const roots = replyRoots(toolbar)
    if (!chatId || isSharePage() || !roots.length) throw new Error('Missing conversation')
    const ids = roots.map((root) => {
        const owner = root.closest<HTMLElement>('[data-chatgpt-selection-conversation-id]')?.dataset.chatgptSelectionConversationId
        if (owner && owner !== chatId) throw new Error('Conversation changed')
        const id = root.dataset.dilMessageId || root.dataset.messageId || root.closest<HTMLElement>('[data-dil-source-message-id]')?.dataset.dilSourceMessageId
        if (!id) throw new Error('Missing reply ID')
        return id
    })
    if (!confirm(i18n.t('Fetch conversation for reply'))) return
    const { mapping } = await fetchConversation(chatId)
    const messages = ids.map((id) => {
        const message = mapping[id]?.message
        if (!message || message.id !== id || message.author.role !== 'assistant') throw new Error('Reply not found')
        return message
    })
    downloadFile(`chatgpt-reply-${ids[0]}.json`, 'application/json', JSON.stringify(messages, null, 2))
}
