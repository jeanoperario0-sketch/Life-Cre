import { describe, expect, it } from 'vitest'
import pkg from '../../package.json'

/**
 * Phase 12 guard (G-2). The AI assistant is a proposal only (ADR-0023, Proposed).
 * The browser must never call an AI provider: if the assistant is approved, calls go through the
 * Life OS API so consent, review, limits and the API key stay on the server.
 */
const AI_PACKAGE = /anthropic|openai|gemini|generative-?ai|mistral|cohere|ollama|langchain|llm|^ai$|@ai-sdk\//i

describe('no AI provider in the frontend (Phase 12 guard)', () => {
  it('installs no AI SDK', () => {
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies })
    expect(names.filter((name) => AI_PACKAGE.test(name))).toEqual([])
  })
})
