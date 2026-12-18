import { render } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { readReply, replyRoots, saveOriginalReply } from '../exporter/reply'
import i18n from '../i18n'
import { getChatIdFromUrl, isSharePage } from '../page'
import { copyReplyToClipboard } from '../utils/clipboard'

function ReplyActions({ toolbar }: { toolbar: Element }) {
    const { t } = i18n
    const [notice, setNotice] = useState('')
    const [saving, setSaving] = useState(false)
    const trigger = useRef<HTMLButtonElement>(null)
    const menu = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        // Native pairing gives each reply its own anchor, light dismissal and Escape handling.
        menu.current!.popover = 'auto'
        trigger.current!.popoverTargetElement = menu.current
    }, [])

    useEffect(() => {
        if (!notice) return
        const timer = setTimeout(() => setNotice(''), 4000)
        return () => clearTimeout(timer)
    }, [notice])

    async function copy() {
        menu.current?.hidePopover()
        try {
            const { text, html, incomplete } = readReply(toolbar)
            if (!text) {
                setNotice(t('No reply text found'))
                return
            }
            await copyReplyToClipboard(text, html)
            setNotice(t(incomplete ? 'Copied visible text only' : 'Copied!'))
        }
        catch {
            setNotice(t('Could not copy reply'))
        }
    }

    async function save() {
        menu.current?.hidePopover()
        setSaving(true)
        try {
            await saveOriginalReply(toolbar)
        }
        catch {
            setNotice(t('Could not save original reply'))
        }
        finally {
            setSaving(false)
        }
    }

    return (
        <>
            <button ref={trigger} type="button" className="ce-reply-trigger" title={t('Export reply')} aria-label={t('Export reply')}>
                <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="6.5" y="1.75" width="7" height="4" rx="1.5" />
                    <path d="M6.5 3.5H5.75a2.5 2.5 0 0 0-2.5 2.5v9.5a2.5 2.5 0 0 0 2.5 2.5h8.5a2.5 2.5 0 0 0 2.5-2.5V6a2.5 2.5 0 0 0-2.5-2.5h-.75M7 10h6m-6 3.5h4" />
                </svg>
            </button>
            <div ref={menu} className="ce-root ce-reply-menu" role="group" aria-label={t('Export reply')} lang={i18n.language} dir={i18n.dir}>
                <button type="button" data-turn-action-width="content" onClick={copy} aria-label={t('Copy reply')}>
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
                        <rect x="2" y="6.5" width="11.5" height="11.5" rx="3" />
                        <path d="M6.5 6.5V5a3 3 0 0 1 3-3H15a3 3 0 0 1 3 3v5.5a3 3 0 0 1-3 3h-1.5" />
                    </svg>
                    <span>{t('Copy reply')}<small>{t('Copy reply locally')}</small></span>
                </button>
                {getChatIdFromUrl() && !isSharePage() && (
                    <button type="button" data-turn-action-width="content" disabled={saving} onClick={save} aria-label={t('Save original reply')}>
                        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M10 2v10m-4-4 4 4 4-4M2.5 12v2.5A2.5 2.5 0 0 0 5 17h10a2.5 2.5 0 0 0 2.5-2.5V12" />
                        </svg>
                        <span>{t('Save original reply')}<small>{t('Requires full chat')}</small></span>
                    </button>
                )}
            </div>
            <span role="status">{notice}</span>
        </>
    )
}

export function mountReplyActions(target: Element) {
    const toolbar = target.closest('.turn-action-controls') ?? target.parentElement
    if (!toolbar || toolbar.querySelector('.ce-reply-actions') || !replyRoots(toolbar).length) return
    const host = document.createElement('span')
    host.className = 'ce-reply-actions'
    host.dataset.markdownCopy = 'exclude'
    render(<ReplyActions toolbar={toolbar} />, host)
    toolbar.prepend(host)
}
