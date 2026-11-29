/**
 * dsh-ai-analyze — Host entry.
 *
 * Gives the sidebar an observer for one conversation: another model
 * periodically reads a digest of that conversation's committed events and
 * reports what it is doing, what it seems to be thinking, and how far the
 * task has come.
 *
 * Observation listens to `session/event` and reads `session.ownEvents()`;
 * analysis calls `ctx.llm` directly. The only network surface is the
 * same-origin route below, consumed by the Client half that registers its
 * page through dsh-better-sidebar.
 */

import { readFileSync } from 'node:fs'
import { normalizeConfig, PLUGIN_NAME } from './lib/config.js'
import { createAnalyzeEngine } from './lib/engine.js'
import { createAnalyzeRouteHandler, ROUTE_PREFIX } from './lib/routes.js'

/** Loader row id, package name and Client module id are kept identical. */
export const name = PLUGIN_NAME

/**
 * Package version, read once for diagnostics. A missing manifest is not fatal.
 * @returns {string}
 */
function readVersion() {
  try {
    const manifest = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
    return typeof manifest.version === 'string' ? manifest.version : ''
  } catch {
    return ''
  }
}

/** Version reported by the diagnostics endpoint. */
export const version = readVersion()

/**
 * Mount the plugin.
 * @param {object} ctx Host Cordis context.
 * @param {unknown} rawConfig Loader row config.
 */
export function apply(ctx, rawConfig) {
  const config = normalizeConfig(rawConfig)
  const engine = createAnalyzeEngine(ctx, config)

  ctx.effect(() => {
    const disposers = []
    try {
      disposers.push(ctx.on('session/event', (session, event) => engine.observe(session, event)))
    } catch (error) {
      console.warn(`[${PLUGIN_NAME}] session/event listener failed:`, error)
    }
    try {
      disposers.push(ctx.on('api-session/status', (sessionId, running) => engine.setRunning(sessionId, running)))
    } catch {
      // Older hosts may not announce session status; digest turn events suffice.
    }
    try {
      disposers.push(ctx.on('session/disposed', (session) => engine.forget(session)))
    } catch {
      // Disposal cleanup is best-effort.
    }
    return () => {
      for (const dispose of disposers.reverse()) {
        try {
          dispose()
        } catch {
          // Ignore a double-dispose.
        }
      }
    }
  }, `${PLUGIN_NAME}: observe sessions`)

  // The scheduler only *asks* the engine whether something is due; the engine
  // itself decides using cadence, watcher state and digest freshness.
  ctx.effect(() => {
    const timer = setInterval(() => {
      try {
        engine.tick()
      } catch (error) {
        console.error(`[${PLUGIN_NAME}] scheduler tick failed:`, error)
      }
    }, 2000)
    if (typeof timer.unref === 'function') timer.unref()
    return () => clearInterval(timer)
  }, `${PLUGIN_NAME}: analysis scheduler`)

  ctx.inject(['webServer'], (host) => {
    host.effect(() => {
      try {
        return host.webServer.register({
          kind: 'prefix',
          path: ROUTE_PREFIX,
          handler: createAnalyzeRouteHandler(engine),
        })
      } catch (error) {
        console.error(`[${PLUGIN_NAME}] HTTP route registration failed:`, error)
        return () => {}
      }
    }, `${PLUGIN_NAME}: http routes`)
  })
}
