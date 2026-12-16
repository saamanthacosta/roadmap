import { afterEach, describe, expect, it, vi } from 'vitest'
import { enUS } from '@/i18n/dictionaries/en-US'
import { ptBR } from '@/i18n/dictionaries/pt-BR'
import { translate, type Dictionary } from '@/i18n/translate'

afterEach(() => vi.restoreAllMocks())

describe('dictionary parity', () => {
  it('exposes exactly the same keys in both locales', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(enUS).sort())
  })

  it('has no empty message values', () => {
    for (const [key, value] of Object.entries({ ...enUS, ...ptBR })) {
      expect(value.trim().length, key).toBeGreaterThan(0)
    }
  })
})

describe('translate — interpolation', () => {
  it('fills provider names into the waiting status', () => {
    expect(translate(enUS, 'status.waiting', { provider: 'OpenAI' })).toBe(
      'Waiting for OpenAI…',
    )
    expect(translate(ptBR, 'status.waiting', { provider: 'Anthropic' })).toBe(
      'Aguardando Anthropic…',
    )
  })

  it('leaves an unknown placeholder untouched', () => {
    expect(translate(enUS, 'status.waiting')).toBe('Waiting for {provider}…')
  })
})

describe('translate — pluralization', () => {
  it.each([
    ['en-US', enUS, 1, '1 step', 2, '2 steps'],
    ['pt-BR', ptBR, 1, '1 etapa', 2, '2 etapas'],
  ])('selects the right step form for %s', (_locale, dictionary, one, oneText, two, twoText) => {
    expect(translate(dictionary, 'roadmap.steps', { count: one })).toBe(oneText)
    expect(translate(dictionary, 'roadmap.steps', { count: two })).toBe(twoText)
  })
})

describe('translate — fallback', () => {
  it('falls back to EN-US for a key missing from the active dictionary', () => {
    const broken = { ...enUS } as Record<string, string>
    delete broken['chat.you']
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(translate(broken as unknown as Dictionary, 'chat.you')).toBe(enUS['chat.you'])
    expect(warn).toHaveBeenCalled()
  })

  it('returns the key when it is missing everywhere', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(translate({} as Dictionary, 'chat.you', {}, {} as Dictionary)).toBe('chat.you')
  })
})
