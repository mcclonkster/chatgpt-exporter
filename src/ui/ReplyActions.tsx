import { render } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { readReply, replyRoots, saveOriginalReply } from '../exporter/reply'
import i18n from '../i18n'
import { getChatIdFromUrl, isSharePage } from '../page'
import { copyReplyToClipboard } from '../utils/clipboard'
import { IconJSON } from './Icons'

function ReplyActions({ toolbar }: { toolbar: Element }) {
    const { t } = i18n
    const [notice, setNotice] = useState('')
    const [saving, setSaving] = useState(false)
    useEffect(() => {
        if (!notice) return
        const timer = setTimeout(() => setNotice(''), 4000)
        return () => clearTimeout(timer)
    }, [notice])

    async function copy() {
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
            <button type="button" onClick={copy} title={t('Copy reply locally')}>
                {t('Copy reply')}
            </button>
            {getChatIdFromUrl() && !isSharePage() && (
                <button type="button" disabled={saving} onClick={save} title={t('Save original reply')} aria-label={t('Save original reply')}>
                    <IconJSON />
                </button>
            )}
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
