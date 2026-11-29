/**
 * The observer model call.
 *
 * One analysis = one ordinary `llm.stream`/`prepareCall` request.
 */

import { clip, kindLabel } from './digest.js'

/** Phases the UI knows how to colour; anything else is dropped. */
const PHASES = new Set(['调研', '规划', '实现', '调试', '验证', '收尾', '受阻', '闲聊'])

/** English phase words mapped onto the same buckets so the UI stays uniform. */
const PHASE_ALIASES = new Map([
  ['research', '调研'],
  ['planning', '规划'],
  ['implementation', '实现'],
  ['implementing', '实现'],
  ['debugging', '调试'],
  ['verification', '验证'],
  ['verifying', '验证'],
  ['wrapping up', '收尾'],
  ['blocked', '受阻'],
  ['idle', '闲聊'],
])

/**
 * Audience-dependent rules appended to the observer contract.
 *
 * `plain` explains to a non-programmer; `professional` addresses an engineer
 * and may use file names, commands and error codes directly.
 * @param {'zh' | 'en'} language output language.
 * @param {'plain' | 'professional'} style requested output style.
 * @returns {string[]} rule lines.
 */
function styleRules(language, style) {
  if (language === 'en') {
    if (style === 'professional') {
      return [
        '5. Output style: professional. The reader is an engineer: use file names, function names, commands, tool names and error codes directly; skip common-sense explanations; stay terse and precise.',
        '6. Keep each field under 300 characters.',
      ]
    }
    return [
      '5. Output style: plain. The reader is not a programmer: explain in everyday language what it is doing, why, and what the user will get. Avoid API paths, function names, command text and English abbreviations; if a file name, command or error code is essential, explain it in one plain sentence first and put the original in parentheses.',
      '6. Keep each field under 300 characters.',
    ]
  }
  if (style === 'professional') {
    return [
      '5. 输出风格：专业。读者是工程师：可以直接使用文件名、函数名、命令、工具名和报错码，省略常识解释，保持简短精准。',
      '6. 每个字段不超过 300 字。',
    ]
  }
  return [
    '5. 输出风格：普通。假设读者不懂编程：用日常语言说清楚它在做什么、为什么这样做、最后会得到什么。不要出现接口路径、函数名、命令原文或英文缩写；必须提到文件名、命令或报错时，先用一句人话解释它的作用，再在括号里给出原文。',
    '6. 每个字段不超过 300 字。',
  ]
}

/**
 * System prompt: the observer identity, strict evidence rules, JSON contract.
 *
 * Beta.3: the verdict is ONE fused narrative — what it is doing and what it
 * seems to be mulling over in the same flowing sentences. No attention field,
 * no “inferred” labels.
 * @param {'zh' | 'en'} language output language.
 * @param {'plain' | 'professional'} style requested output style.
 * @returns {string}
 */
function systemPrompt(language, style) {
  if (language === 'en') {
    return [
      'You are a silent session observer. You are NOT part of the conversation: you only read a digest of a coding session\'s recent log and report its state to the user.',
      'Rules:',
      '1. Base every statement on the supplied digest. When the log is weak, say so plainly instead of inventing files, commands, findings or intentions.',
      '2. Never address the session, never give it advice, never propose actions.',
      '3. Output exactly one JSON object, no Markdown fence and no extra prose. Shape:',
      '{"verdict":"2-3 sentences in ONE flowing paragraph: weave together what it is doing right now AND what it seems to be weighing or worrying about — do not split into two topics, do not use bullet points, do not add labels like \\"inferred\\"; write it as one natural narration","progress":0,"phase":"research|planning|implementation|debugging|verification|wrapping up|blocked|idle"}',
      '4. progress is an integer 0-100 for the CURRENT task only: low while gathering context, middle while implementing, high while verifying or wrapping up.',
      ...styleRules(language, style),
    ].join('\n')
  }
  return [
    '你是一名安静的「会话观察员」。你不属于这个会话：你只阅读一个 AI 编程会话最近的日志摘要，然后向用户汇报它的状态。',
    '规则：',
    '1. 只依据给出的日志摘要陈述；证据不足时就直说，不要编造文件、命令、结论或意图。',
    '2. 不要对会话说话，不要给它建议，不要提出下一步方案。',
    '3. 只输出一个 JSON 对象，不要 Markdown 代码块，不要额外文字。结构：',
    '{"verdict":"2-3 句、一整段连贯的话：把「它现在正在做什么」和「它心里大概在盘算什么」自然地融在一起讲——不要分成两个话题，不要分点，不要出现「推断」之类的标注，就像旁白一样顺下来","progress":0,"phase":"调研|规划|实现|调试|验证|收尾|受阻|闲聊"}',
    '4. progress 是当前任务完成度的整数 0-100：收集信息时低，实现中居中，验证和收尾时高。',
    ...styleRules(language, style),
  ].join('\n')
}

/**
 * Format the digest handed to the observer model.
 * @param {object} record live per-session observation record.
 * @param {import('./config.js').normalizeConfig} config resolved config (typed loosely).
 * @returns {string}
 */
function payloadFor(record, config) {
  const language = config.language
  const lines = record.digest
    .slice(-config.maxDigestLines)
    .map((line) => `[${kindLabel(line.k, language)}] ${line.t}`)
  const previous = record.analysis
  const previousLine =
    previous && typeof previous.verdict === 'string' && previous.verdict !== ''
      ? language === 'en'
        ? `Previous verdict: ${clip(previous.verdict, 160)} (progress ${previous.progress === null || previous.progress === undefined ? 'unknown' : `${previous.progress}%`})`
        : `上次判断：${clip(previous.verdict, 160)}（进度 ${previous.progress === null || previous.progress === undefined ? '未知' : `${previous.progress}%`}）`
      : ''
  const header =
    language === 'en'
      ? [
          `Session title: ${record.title || '(untitled)'}`,
          `Working directory: ${record.cwd || '(unknown)'}`,
          `State: ${record.running ? 'running' : 'idle'}; turns: ${record.turn}; tool calls: ${record.toolCalls}; errors: ${record.errors}`,
          previousLine,
          `Recent log (oldest first, ${lines.length} lines):`,
        ]
      : [
          `会话标题：${record.title || '（未命名）'}`,
          `工作目录：${record.cwd || '（未知）'}`,
          `状态：${record.running ? '运行中' : '空闲'}；轮次：${record.turn}；工具调用：${record.toolCalls}；错误：${record.errors}`,
          previousLine,
          `最近日志（从早到晚，共 ${lines.length} 条）：`,
        ]
  return [...header.filter((line) => line !== ''), ...lines].join('\n')
}

/**
 * Extract the first balanced JSON object from model text.
 * @param {string} text model output.
 * @returns {string | null}
 */
function findJsonObject(text) {
  const start = text.indexOf('{')
  if (start === -1) return null
  let depth = 0
  let inString = false
  let escaped = false
  for (let index = start; index < text.length; index += 1) {
    const char = text[index]
    if (inString) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === '"') inString = false
      continue
    }
    if (char === '"') inString = true
    else if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return text.slice(start, index + 1)
    }
  }
  return null
}

/**
 * Clamp one progress value.
 * @param {unknown} value raw value.
 * @returns {number | null}
 */
function progressOf(value) {
  const numeric = typeof value === 'number' ? value : Number.parseFloat(String(value === null || value === undefined ? '' : value))
  if (!Number.isFinite(numeric)) return null
  return Math.max(0, Math.min(100, Math.round(numeric)))
}

/**
 * Normalize one phase word.
 * @param {unknown} value raw phase.
 * @returns {string}
 */
function phaseOf(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (PHASES.has(text)) return text
  const alias = PHASE_ALIASES.get(text.toLowerCase())
  if (alias !== undefined) return alias
  return ''
}

/**
 * Parse one model response into the displayed analysis.
 *
 * The verdict is one fused narrative. Old-shape replies (doing/thinking) are
 * still accepted and merged, so a stale model answer never breaks the page.
 * A non-JSON answer yields a usable verdict line marked degraded.
 * @param {string} raw model output.
 * @param {'zh' | 'en'} language output language.
 * @returns {{ verdict: string, progress: number | null, phase: string, degraded: boolean }}
 */
export function parseAnalysis(raw, language) {
  const text = String(raw === null || raw === undefined ? '' : raw).trim()
  const jsonText = findJsonObject(text)
  let parsed = null
  if (jsonText !== null) {
    try {
      parsed = JSON.parse(jsonText)
    } catch {
      parsed = null
    }
  }
  if (parsed !== null && typeof parsed === 'object') {
    let verdict = clip(parsed.verdict, 600)
    if (verdict === '') {
      // Old-shape fields: fuse them so the page still reads naturally.
      const doing = clip(parsed.doing, 400)
      const thinking = clip(parsed.thinking, 400)
      verdict = [doing, thinking].filter((part) => part !== '').join(' ')
    }
    return {
      verdict: verdict || (language === 'en' ? 'The observer did not return a summary.' : '观察员没有给出摘要。'),
      progress: progressOf(parsed.progress),
      phase: phaseOf(parsed.phase),
      degraded: false,
    }
  }
  return {
    verdict: clip(text.split(/\n+/).find((line) => line.trim() !== '') || '', 600) ||
      (language === 'en' ? 'The observer returned no readable summary.' : '观察员没有返回可读摘要。'),
    progress: null,
    phase: '',
    degraded: true,
  }
}

/**
 * Resolve the provider/model route for one analysis.
 *
 * Preference: explicit patch override → the watched session's own route →
 * the Harness default selection → the first registered provider/model.
 * @param {object} ctx Host context.
 * @param {object} llm llm service.
 * @param {object} session watched session.
 * @param {object} config resolved config.
 * @returns {Promise<{ provider: string, model: string }>}
 */
async function resolveRoute(ctx, llm, session, config) {
  const providers = (() => {
    try {
      const list = typeof llm.listProviders === 'function' ? llm.listProviders() : []
      return Array.isArray(list) ? list.map((entry) => entry && entry.id).filter((id) => typeof id === 'string' && id !== '') : []
    } catch {
      return []
    }
  })()

  const usable = (provider, model) =>
    typeof provider === 'string' && provider !== '' && typeof model === 'string' && model !== '' &&
    (providers.length === 0 || providers.includes(provider))

  if (config.provider !== '' && config.model !== '') {
    return { provider: config.provider, model: config.model }
  }

  try {
    const header = typeof session.requestHeader === 'function' ? session.requestHeader() : undefined
    const route = header && header.config
    if (route && usable(route.provider, route.model)) return { provider: route.provider, model: route.model }
  } catch {
    // The header is a cached epoch; a missing one just falls through.
  }

  try {
    const preferred = ctx.get('agentDefaultModel')?.currentSelection?.()
    if (preferred && usable(preferred.provider, preferred.model)) {
      return { provider: preferred.provider, model: preferred.model }
    }
  } catch {
    // No default-model service in this composition.
  }

  for (const provider of providers) {
    try {
      const models = await llm.listModels(provider)
      const model = Array.isArray(models) ? models[0]?.id : undefined
      if (typeof model === 'string' && model !== '') return { provider, model }
    } catch {
      // Try the next provider.
    }
  }
  throw new Error(config.language === 'en' ? 'No model route is available for the observer.' : '没有可用的模型路由，观察员无法调用。')
}

/**
 * Run one observer analysis.
 * @param {{
 *   ctx: object,
 *   llm: object,
 *   session: object,
 *   record: object,
 *   config: object,
 *   style?: 'plain' | 'professional',
 *   signal: AbortSignal,
 * }} options
 * @returns {Promise<{ verdict: string, progress: number | null, phase: string, degraded: boolean, model: string, style: 'plain' | 'professional' }>}
 */
export async function analyzeSession(options) {
  const { ctx, llm, session, record, config, signal } = options
  const style = options.style === 'plain' || options.style === 'professional' ? options.style : config.style
  const route = await resolveRoute(ctx, llm, session, config)
  const base = {
    provider: route.provider,
    model: route.model,
    maxTokens: config.maxTokens,
    temperature: 0.2,
  }
  const system = systemPrompt(config.language, style)
  const messages = [{ role: 'user', content: [{ type: 'text', text: payloadFor(record, config) }] }]

  let stream
  if (typeof llm.prepareCall === 'function') {
    const call = await llm.prepareCall(base, signal, (controls, model) => {
      const effort = model && model.reasoning && Array.isArray(model.reasoning.efforts)
        ? model.reasoning.efforts[0]?.id
        : undefined
      return effort === undefined ? { ...controls } : { ...controls, reasoningEffort: effort }
    })
    stream = call.stream({ ...call.config, messages, system, signal })
  } else {
    stream = llm.stream({ ...base, messages, system, signal })
  }

  let text = ''
  let finish
  for await (const chunk of stream) {
    if (chunk === null || typeof chunk !== 'object') continue
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') text += chunk.text
    else if (chunk.type === 'finish') finish = chunk.reason
  }
  if (finish !== undefined && finish !== null && (finish.kind === 'error' || finish.kind === 'aborted')) {
    const message = finish.failure && finish.failure.message ? finish.failure.message : 'model call failed'
    throw new Error(message)
  }
  if (text.trim() === '') throw new Error(config.language === 'en' ? 'The observer returned an empty response.' : '观察员返回了空内容。')
  return {
    ...parseAnalysis(text, config.language),
    model: `${route.provider}/${route.model}`,
    style,
  }
}
