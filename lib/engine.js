/**
 * Session observation engine.
 *
 * Responsibilities:
 *  - keep a small digest of the events a Session committed (user/assistant
 *    text, reasoning text, tool calls and results);
 *  - decide when another model should look at that digest;
 *  - hold the latest verdict so the sidebar can render it immediately.
 *
 * Digest state comes from `session/event` notifications and
 * `Session#ownEvents()`; verdicts stay in memory for the sidebar.
 */

import { analyzeSession } from './analyze.js'
import { clip, collapse, contentReasoning, contentText, DIGEST_LINE_MAX } from './digest.js'

/** Digest lines kept per session (older lines are dropped). */
const MAX_DIGEST_LINES = 200
/** Analysis history entries kept per session (newest appended last). */
const HISTORY_MAX = 20
/** Sessions tracked at once; the oldest idle record is evicted past this. */
const MAX_RECORDS = 40
/** Events replayed when the plugin starts after a Session already has history. */
const BOOTSTRAP_EVENTS = 240

/**
 * @param {unknown} session candidate session object.
 * @returns {string}
 */
function sessionIdOf(session) {
  if (session === null || session === undefined) return ''
  const id = session.id
  return typeof id === 'string' ? id : ''
}

/**
 * Read the folded title of one live session, tolerating hosts without the
 * `sessionTitle` service.
 * @param {object} ctx Host context.
 * @param {object | undefined} session live session.
 * @returns {string}
 */
function titleOf(ctx, session) {
  if (session === undefined) return ''
  try {
    const service = typeof ctx.get === 'function' ? ctx.get('sessionTitle') : undefined
    if (service && typeof service.get === 'function') {
      const snapshot = service.get(session)
      const title = snapshot && (snapshot.title || snapshot.text)
      if (typeof title === 'string' && title.trim() !== '') return title.trim().slice(0, 160)
    }
  } catch {
    // Title discovery is best-effort.
  }
  return ''
}

/**
 * @param {unknown} error thrown value.
 * @param {'zh' | 'en'} language message language.
 * @returns {string}
 */
function messageOf(error, language) {
  if (error instanceof Error && error.message !== '') return error.message
  const text = collapse(error)
  if (text !== '') return text
  return language === 'en' ? 'Unknown error.' : '未知错误。'
}

/**
 * Create the observation engine for one plugin activation.
 * @param {object} ctx Host Cordis context.
 * @param {ReturnType<import('./config.js').normalizeConfig>} config resolved config.
 */
export function createAnalyzeEngine(ctx, config) {
  /** @type {Map<string, object>} */
  const records = new Map()
  /** Running state per session, from `api-session/status`. @type {Map<string, boolean>} */
  const running = new Map()

  /**
   * Live session lookup.
   * @param {string} sessionId session id.
   * @returns {object | undefined}
   */
  function sessionById(sessionId) {
    try {
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
      if (sessions && typeof sessions.get === 'function') return sessions.get(sessionId)
    } catch {
      // Fall through: the session may already be gone.
    }
    return undefined
  }

  /**
   * @param {string} sessionId session id.
   * @returns {object | undefined}
   */
  function recordOf(sessionId) {
    return records.get(String(sessionId))
  }

  /**
   * Append one digest line, trimming old lines and bumping the version.
   * @param {object} record target record.
   * @param {string} kind digest kind.
   * @param {unknown} value raw text.
   * @param {number} [at] event time.
   */
  function append(record, kind, value, at) {
    const text = clip(value, DIGEST_LINE_MAX)
    if (text === '') return
    const time = typeof at === 'number' && Number.isFinite(at) ? at : Date.now()
    record.digest.push({ k: kind, t: text, at: time })
    record.digestVersion += 1
    record.lastEventAt = time
    if (record.digest.length > MAX_DIGEST_LINES) {
      record.digest.splice(0, record.digest.length - MAX_DIGEST_LINES)
    }
  }

  /**
   * Fold one committed Session event into a record.
   * @param {object} record target record.
   * @param {unknown} event SessionEvent.
   * @param {boolean} bootstrap replaying pre-existing history.
   */
  function applyEvent(record, event, bootstrap) {
    if (event === null || typeof event !== 'object') return
    const type = typeof event.type === 'string' ? event.type : ''
    const data = event.data !== null && typeof event.data === 'object' ? event.data : {}
    const at = typeof event.time === 'number' ? event.time : Date.now()

    switch (type) {
      case 'turn/start': {
        record.turn = Math.max(record.turn, Number(data.turn) || 0)
        record.running = true
        return
      }
      case 'turn/end': {
        record.turn = Math.max(record.turn, Number(data.turn) || 0)
        record.running = false
        const reason = data.reason || {}
        if (reason.kind === 'error') {
          record.errors += 1
          const failure = reason.error || {}
          append(record, 'error', `本轮出错：${failure.message || failure.code || 'unknown'}`, at)
        } else if (reason.kind === 'aborted') {
          append(record, 'note', '本轮被中断', at)
        } else if (reason.kind === 'max-tokens') {
          append(record, 'note', '本轮达到输出上限', at)
        }
        return
      }
      case 'user/message': {
        append(record, 'user', contentText(data.content), at)
        return
      }
      case 'assistant/message': {
        record.turn = Math.max(record.turn, Number(data.turn) || 0)
        record.step = Math.max(record.step, Number(data.step) || 0)
        const text = contentText(data.message && data.message.content)
        if (text !== '') append(record, 'assistant', text, at)
        const reasoning = contentReasoning(data.message && data.message.content)
        if (reasoning !== '') append(record, 'think', reasoning, at)
        if (data.interrupted === true) append(record, 'note', '本次回复被中断', at)
        return
      }
      case 'tool/call': {
        record.toolCalls += 1
        const name = typeof data.name === 'string' ? data.name : 'tool'
        append(record, 'tool', `${name} ${clip(data.arguments, 160)}`, at)
        return
      }
      case 'tool/result': {
        const error = data.error
        if (error !== null && typeof error === 'object') {
          record.errors += 1
          const reason = error.reason ? ` ${clip(error.reason, 120)}` : ''
          append(record, 'error', `${error.name || 'tool'}: ${error.code || 'error'}${reason}`, at)
        } else {
          append(record, 'result', contentText(data.message && data.message.content), at)
        }
        return
      }
      case 'session/title': {
        const title = typeof data.title === 'string' ? data.title.trim() : ''
        if (title !== '') record.title = title.slice(0, 160)
        return
      }
      case 'session/end-seed': {
        if (bootstrap) append(record, 'note', '会话历史结束', at)
        return
      }
      default:
        return
    }
  }

  /**
   * Create and bootstrap one record from the live Session log.
   * @param {object} session live session.
   * @returns {object}
   */
  function createRecord(session) {
    const id = sessionIdOf(session)
    const record = {
      id,
      title: titleOf(ctx, session),
      cwd: (session.header && typeof session.header.cwd === 'string' && session.header.cwd) || '',
      createdAt: (session.header && Number(session.header.createdAt)) || 0,
      lastEventAt: 0,
      turn: 0,
      step: 0,
      toolCalls: 0,
      errors: 0,
      running: false,
      digest: [],
      digestVersion: 0,
      analyzedVersion: 0,
      analyses: 0,
      lastAnalysisAt: 0,
      lastErrorAt: 0,
      analyzing: false,
      watchedUntil: 0,
      watchGapMs: 0,
      style: config.style,
      analysis: null,
      history: [],
      bootstrapped: false,
    }
    records.set(id, record)
    try {
      const events = typeof session.ownEvents === 'function' ? session.ownEvents() : []
      if (Array.isArray(events)) {
        for (const event of events.slice(-BOOTSTRAP_EVENTS)) applyEvent(record, event, true)
      }
      if (record.title === '') record.title = titleOf(ctx, session)
      if (typeof session.header === 'object' && session.header !== null) {
        if (record.cwd === '' && typeof session.header.cwd === 'string') record.cwd = session.header.cwd
      }
    } catch (error) {
      console.warn('[dsh-ai-analyze] bootstrap failed:', error)
    }
    record.bootstrapped = true
    evictRecords()
    return record
  }

  /** Keep the record table bounded on long-lived hosts. */
  function evictRecords() {
    if (records.size <= MAX_RECORDS) return
    const sorted = [...records.values()].sort((a, b) => a.lastEventAt - b.lastEventAt)
    for (const record of sorted) {
      if (records.size <= MAX_RECORDS) break
      if (record.analyzing) continue
      if (sessionById(record.id) !== undefined) continue
      records.delete(record.id)
    }
  }

  /**
   * Observe one committed Session event.
   * @param {object} session session whose log grew.
   * @param {unknown} event appended event.
   */
  function observe(session, event) {
    const id = sessionIdOf(session)
    if (id === '') return
    let record = records.get(id)
    if (record === undefined) {
      // First sight: bootstrap replays this event too, so do not apply twice.
      createRecord(session)
      return
    }
    applyEvent(record, event, false)
    if (record.title === '') {
      const title = titleOf(ctx, session)
      if (title !== '') record.title = title
    }
  }

  /**
   * Track running state announced by the API-session layer.
   * @param {string} sessionId session id.
   * @param {boolean} value running flag.
   */
  function setRunning(sessionId, value) {
    const id = String(sessionId)
    running.set(id, value === true)
    const record = records.get(id)
    if (record !== undefined) record.running = value === true
  }

  /**
   * Drop one session's record when the Session leaves the store.
   * @param {unknown} session disposed session.
   */
  function forget(session) {
    const id = sessionIdOf(session)
    if (id === '') return
    records.delete(id)
    running.delete(id)
  }

  /**
   * Mark a session as currently watched by a sidebar poll.
   *
   * `gapMs` is the cadence the page asked for. 0 means "manual only": the
   * watch window is cleared, so the scheduler stops analysing this session
   * until the user clicks analyze again.
   * @param {string} sessionId session id.
   * @param {unknown} [gapMs] requested cadence in milliseconds.
   * @returns {object | undefined}
   */
  function watch(sessionId, gapMs) {
    const record = records.get(String(sessionId))
    if (record === undefined) return undefined
    const gap = gapMs === undefined ? record.watchGapMs || config.minIntervalMs : Number(gapMs)
    if (!Number.isFinite(gap) || gap <= 0) {
      record.watchedUntil = 0
      record.watchGapMs = 0
      return record
    }
    record.watchGapMs = Math.max(1500, Math.min(600000, Math.round(gap)))
    record.watchedUntil = Date.now() + Math.max(config.watchWindowMs, record.watchGapMs + 5000)
    return record
  }

  /**
   * Snapshot handed to the sidebar.
   * @param {string} sessionId session id.
   * @param {{ style?: 'plain' | 'professional' }} [options] requested output style.
   * @returns {object | null}
   */
  function snapshot(sessionId, options = {}) {
    const id = String(sessionId)
    const record = records.get(id)
    const session = sessionById(id)
    if (record === undefined && session === undefined) return null
    const current = record || createRecord(session)
    if (options.style === 'plain' || options.style === 'professional') current.style = options.style
    if (session !== undefined) {
      if (current.title === '') {
        const title = titleOf(ctx, session)
        if (title !== '') current.title = title
      }
      if (current.cwd === '' && session.header && typeof session.header.cwd === 'string') {
        current.cwd = session.header.cwd
      }
      if (running.has(id)) current.running = running.get(id) === true
    }
    const digest = current.digest.slice(-40).map((line) => ({ k: line.k, t: line.t, at: line.at }))
    return {
      ok: true,
      session: {
        id,
        title: current.title,
        cwd: current.cwd,
        createdAt: current.createdAt,
        running: current.running === true,
        live: session !== undefined,
        turn: current.turn,
        step: current.step,
        toolCalls: current.toolCalls,
        errors: current.errors,
        lastEventAt: current.lastEventAt,
      },
      analysis: current.analysis === null ? null : { ...current.analysis },
      history: current.history
        .slice()
        .reverse()
        .map((entry) => ({ ...entry })),
      digest,
      stats: {
        lines: current.digest.length,
        analyses: current.analyses,
        digestVersion: current.digestVersion,
        analyzing: current.analyzing,
      },
      config: {
        minIntervalMs: config.minIntervalMs,
        minNewLines: config.minNewLines,
        alwaysOn: config.alwaysOn,
        watchWindowMs: config.watchWindowMs,
        language: config.language,
        style: current.style,
        watchGapMs: current.watchGapMs,
      },
    }
  }

  /**
   * Run one analysis if the record is due. Single-flight per session.
   * @param {string} sessionId session id.
   * @param {{ force?: boolean }} [options] force bypasses cadence checks.
   * @returns {Promise<object | null>} the settled analysis, or null.
   */
  async function maybeAnalyze(sessionId, options = {}) {
    if (!config.enabled) return null
    const record = records.get(String(sessionId))
    if (record === undefined) return null
    if (record.analyzing) return record.analysis
    const session = sessionById(record.id)
    if (session === undefined) return null
    const now = Date.now()
    const requestedStyle = record.style
    const settledStyle =
      record.analysis && record.analysis.status === 'ready' ? record.analysis.style : undefined
    const styleStale = settledStyle !== undefined && settledStyle !== requestedStyle
    const gapMs = record.watchGapMs > 0 ? record.watchGapMs : config.minIntervalMs
    if (options.force !== true) {
      const watched = record.watchedUntil > now
      if (!watched && !config.alwaysOn) return null
      // A style switch alone is enough to refresh the verdict, even when the
      // log has not grown since the last analysis.
      if (record.digestVersion - record.analyzedVersion < config.minNewLines && !styleStale) return null
      if (now - record.lastAnalysisAt < gapMs) return null
      if (record.lastErrorAt !== 0 && now - record.lastErrorAt < gapMs * 2) return null
    }
    const llm = (() => {
      try {
        return typeof ctx.get === 'function' ? ctx.get('llm') : undefined
      } catch {
        return undefined
      }
    })()
    if (!llm) return null

    record.analyzing = true
    record.lastAnalysisAt = now
    record.analysis = {
      ...(record.analysis || {}),
      status: 'analyzing',
      style: requestedStyle,
      error: '',
      updatedAt: now,
    }

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(new Error('analysis timeout')), config.timeoutMs)
    try {
      const result = await analyzeSession({
        ctx,
        llm,
        session,
        record,
        config,
        style: requestedStyle,
        signal: controller.signal,
      })
      const at = Date.now()
      const entry = {
        verdict: result.verdict,
        progress: result.progress,
        phase: result.phase,
        model: result.model,
        style: requestedStyle,
        degraded: result.degraded,
        at,
      }
      record.analysis = {
        status: 'ready',
        verdict: result.verdict,
        progress: result.progress,
        phase: result.phase,
        model: result.model,
        style: requestedStyle,
        degraded: result.degraded,
        error: '',
        updatedAt: at,
      }
      record.history.push(entry)
      if (record.history.length > HISTORY_MAX) {
        record.history.splice(0, record.history.length - HISTORY_MAX)
      }
      record.analyses += 1
      record.analyzedVersion = record.digestVersion
      record.lastErrorAt = 0
    } catch (error) {
      const aborted = error instanceof Error && (error.name === 'AbortError' || /abort/i.test(error.message))
      record.analysis = {
        status: 'error',
        verdict: '',
        progress: null,
        phase: '',
        model: record.analysis && record.analysis.model ? record.analysis.model : '',
        style: requestedStyle,
        degraded: false,
        error: aborted
          ? config.language === 'en'
            ? 'The observer call timed out.'
            : '观察员调用超时。'
          : messageOf(error, config.language),
        updatedAt: Date.now(),
      }
      record.analyzedVersion = record.digestVersion
      record.lastErrorAt = Date.now()
    } finally {
      clearTimeout(timer)
      record.analyzing = false
    }
    return record.analysis
  }

  /** Scheduler tick: analyse every watched (or always-on) session that is due. */
  function tick() {
    if (!config.enabled) return
    const now = Date.now()
    for (const record of [...records.values()]) {
      if (record.analyzing) continue
      if (record.watchedUntil <= now && !config.alwaysOn) continue
      const settledStyle =
        record.analysis && record.analysis.status === 'ready' ? record.analysis.style : undefined
      const styleStale = settledStyle !== undefined && settledStyle !== record.style
      if (record.digestVersion - record.analyzedVersion < config.minNewLines && !styleStale) continue
      const gapMs = record.watchGapMs > 0 ? record.watchGapMs : config.minIntervalMs
      if (now - record.lastAnalysisAt < gapMs) continue
      void maybeAnalyze(record.id).catch(() => {})
    }
  }

  /**
   * Health/diagnostics payload for the sidebar and manual checks.
   * @returns {object}
   */
  function health() {
    let llm = false
    try {
      llm = typeof ctx.get === 'function' && ctx.get('llm') !== undefined
    } catch {
      llm = false
    }
    let liveSessions = 0
    try {
      const sessions = typeof ctx.get === 'function' ? ctx.get('sessions') : undefined
      if (sessions && typeof sessions.list === 'function') liveSessions = sessions.list().length
    } catch {
      liveSessions = 0
    }
    return {
      ok: true,
      name: 'dsh-ai-analyze',
      enabled: config.enabled,
      llm,
      liveSessions,
      tracked: records.size,
      config: {
        minIntervalMs: config.minIntervalMs,
        minNewLines: config.minNewLines,
        alwaysOn: config.alwaysOn,
        maxDigestLines: config.maxDigestLines,
        language: config.language,
        style: config.style,
      },
    }
  }

  /**
   * Summarize every tracked session (used by the diagnostics endpoint).
   * @returns {Array<object>}
   */
  function listSessions() {
    return [...records.values()]
      .sort((a, b) => b.lastEventAt - a.lastEventAt)
      .map((record) => ({
        id: record.id,
        title: record.title,
        live: sessionById(record.id) !== undefined,
        running: record.running === true,
        progress: record.analysis && typeof record.analysis.progress === 'number' ? record.analysis.progress : null,
        status: record.analysis ? record.analysis.status : 'idle',
        lastEventAt: record.lastEventAt,
        updatedAt: record.analysis ? record.analysis.updatedAt : 0,
      }))
  }

  return {
    observe,
    setRunning,
    forget,
    watch,
    snapshot,
    listSessions,
    maybeAnalyze,
    tick,
    health,
    recordOf,
    config,
  }
}
