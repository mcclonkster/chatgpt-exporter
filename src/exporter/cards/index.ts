import type { ConversationNodeMessage, ConversationResult } from '../../api'
import i18n from '../../i18n'
import { standardizeLineBreaks } from '../../utils/text'
import { getColorScheme } from '../../utils/utils'
import { escapeHtml } from '../htmlTemplate'
import license from './LICENSE?raw'
import renderer from './dil-render.js.txt?raw'
import launch from './document.js.txt?raw'
import frame from './frame.js.txt?raw'
import page from './page.js.txt?raw'
import worker from './worker.js.txt?raw'

async function scriptHash(source: string) {
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(standardizeLineBreaks(source)))
    return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(hash)))}'`
}

function cardProgram(message: ConversationNodeMessage) {
    if (message.author.role !== 'assistant' || (message.channel && message.channel !== 'final')) return
    const dil = message.metadata?.model_dil_v2
    if (typeof dil?.code !== 'string' || dil.code.length > 250_000 || !/\bDIL\.render\s*\(/.test(dil.code)) return
    const opGenui = dil.appData?.opGenui
    const results = Object.entries(opGenui?.componentResults ?? {}).flatMap(([id, component]) => {
        if (!component?.state) return []
        const { url, title, file_name, items, images } = component.state
        return [[id, {
            componentName: component.componentName,
            state: {
                url,
                title,
                file_name,
                images,
                items: Array.isArray(items) ? items.map(item => ({ url: item?.url, title: item?.title, source_label: item?.source_label })) : undefined,
            },
        }]]
    })
    return {
        code: dil.code,
        constants: dil.constants,
        requiredComponents: dil.requiredComponents,
        appData: opGenui ? { opGenui: { componentResults: Object.fromEntries(results), modelDataBindings: opGenui.modelDataBindings } } : undefined,
    }
}

const scriptText = (source: string) => source.replaceAll(/<\/script/gi, '<\\/script')

async function cardRuntime() {
    const renderScript = scriptText(`/*${license}*/\n${renderer}`)
    const frameScript = scriptText(frame)
    const launchScript = scriptText(launch)
    const [renderHash, frameHash, launchHash] = await Promise.all([renderScript, frameScript, launchScript].map(scriptHash))
    // srcdoc inherits the parent policy. The worker needs dynamic evaluation; no network sources are allowed.
    const sources = `${renderHash} ${frameHash} 'unsafe-eval'`
    const document = `<!doctype html><html data-theme="${getColorScheme()}"><head><meta charset="UTF-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; worker-src blob:; script-src ${sources}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-src 'none'">
    <style>body { margin: 0; color-scheme: light; } .dil-root { overflow-wrap: anywhere; }</style></head>
    <body><div id="cards" class="dil-root live"></div>
    <template id="worker-code">${escapeHtml(worker)}</template>
    <script>${renderScript}</script><script>${frameScript}</script></body></html>`
    return {
        sources: `${sources} ${launchHash}`,
        html: `<template id="interactive-card-frame">${escapeHtml(document)}</template><script>${launchScript}</script>`,
    }
}

export interface InteractiveOptions {
    head: string
    extraScripts?: string
    renderContent: (message: ConversationNodeMessage, fallback: string) => string
}

export async function interactiveOptions(conversation: ConversationResult): Promise<InteractiveOptions> {
    const programs = new Map(conversation.conversationNodes.flatMap(({ message }) => {
        const program = message && cardProgram(message)
        return program ? [[message.id, program] as const] : []
    }))
    const [pageHash, cards] = await Promise.all([scriptHash(page), programs.size ? cardRuntime() : null])
    return {
        head: `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${pageHash}${cards ? ` ${cards.sources}` : ''}; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'${cards ? '; worker-src blob:; frame-src \'self\'' : ''}">`,
        extraScripts: cards?.html,
        renderContent(message: ConversationNodeMessage, fallback: string) {
            const program = programs.get(message.id)
            if (!program) return fallback
            return `<div class="ce-rendered-reply" data-card-title="${escapeHtml(i18n.t('Rendered reply'))}">
                <div class="ce-rendered-fallback">${fallback}</div>
                <p role="status" hidden>${escapeHtml(i18n.t('Rendered HTML card unavailable'))}</p>
                <template>${escapeHtml(JSON.stringify(program))}</template>
            </div>`
        },
    }
}
