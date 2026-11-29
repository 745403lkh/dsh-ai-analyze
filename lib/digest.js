/**
 * Digest helpers: turn committed Session events into a few short, ordered
 * lines that a second model can read.
 *
 * Everything here is a pure function over already-recorded data. The plugin
 * never appends to a Session log, so a Session with the observer disabled and
 * a Session with it enabled keep byte-identical logs.
 */

/** Maximum characters kept from one digest line. */
export const DIGEST_LINE_MAX = 260

/**
 * Collapse whitespace so one message stays on one digest line.
 * @param {unknown} value raw text.
 * @returns {string}
 */
export function collapse(value) {
  return String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim()
}

/**
 * Collapse and clip one string.
 * @param {unknown} value raw text.
 * @param {number} limit maximum characters.
 * @returns {string}
 */
export function clip(value, limit) {
  const text = collapse(value)
  if (text.length <= limit) return text
  return `${text.slice(0, limit)}…`
}

/**
 * Visible text of one message content array.
 * @param {unknown} content message content blocks.
 * @returns {string}
 */
export function contentText(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block === null || typeof block !== 'object') continue
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
    else if (block.type === 'image') parts.push('[图片]')
    else if (block.type === 'file' && block.attachment && typeof block.attachment.name === 'string') {
      parts.push(`[文件 ${block.attachment.name}]`)
    }
  }
  return parts.join(' ').trim()
}

/**
 * Reasoning text of one message content array (empty when the log carries no
 * reasoning blocks, which is normal for providers that do not expose them).
 * @param {unknown} content message content blocks.
 * @returns {string}
 */
export function contentReasoning(content) {
  if (!Array.isArray(content)) return ''
  const parts = []
  for (const block of content) {
    if (block === null || typeof block !== 'object') continue
    if (block.type === 'reasoning' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join(' ').trim()
}

/**
 * Human label for one digest kind.
 * @param {string} kind digest kind.
 * @param {'zh' | 'en'} language output language.
 * @returns {string}
 */
export function kindLabel(kind, language) {
  const zh = {
    user: '用户',
    assistant: '助手',
    think: '思考',
    tool: '工具',
    result: '结果',
    error: '错误',
    turn: '轮次',
    note: '备注',
  }
  const en = {
    user: 'user',
    assistant: 'assistant',
    think: 'thinking',
    tool: 'tool',
    result: 'result',
    error: 'error',
    turn: 'turn',
    note: 'note',
  }
  return (language === 'en' ? en : zh)[kind] || kind
}
