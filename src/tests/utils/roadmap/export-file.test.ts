import { describe, expect, it } from 'vitest'
import {
  MAX_FILENAME_SLUG_LENGTH,
  roadmapExportFilename,
  slugifyFilename,
} from '@/utils/roadmap/export-file'

describe('slugifyFilename', () => {
  it('lower-cases words into a kebab-case slug', () => {
    expect(slugifyFilename('Learn Rust in 30 days')).toBe('learn-rust-in-30-days')
  })

  it('folds accents and strips diacritics', () => {
    expect(slugifyFilename('Roteiro de Francês: do zero ao B1! 🚀')).toBe(
      'roteiro-de-frances-do-zero-ao-b1',
    )
  })

  it('collapses punctuation runs into a single hyphen', () => {
    expect(slugifyFilename('C++ / C# -- systems!')).toBe('c-c-systems')
  })

  it('trims leading and trailing hyphens', () => {
    expect(slugifyFilename('  ...hello world...  ')).toBe('hello-world')
  })

  it('returns an empty string when nothing usable remains', () => {
    expect(slugifyFilename('')).toBe('')
    expect(slugifyFilename('!!! ??? ...')).toBe('')
    expect(slugifyFilename('🚀🚀🚀')).toBe('')
    expect(slugifyFilename('学习路线图')).toBe('')
  })

  it('truncates long input at a word boundary within the limit', () => {
    const prompt =
      'Learn Rust in 30 days by building a small command line tool and a web service'
    const slug = slugifyFilename(prompt)

    expect(slug).toBe('learn-rust-in-30-days-by-building-a-small-command-line-tool')
    expect(slug.length).toBeLessThanOrEqual(MAX_FILENAME_SLUG_LENGTH)
    expect(slug).not.toMatch(/-$/)
  })

  it('honours a custom limit and never ends in a hyphen', () => {
    const slug = slugifyFilename('one two three four five', 12)

    expect(slug).toBe('one-two')
  })

  it('hard-cuts a single word longer than the limit', () => {
    expect(slugifyFilename('supercalifragilisticexpialidocious', 10)).toBe(
      'supercalif',
    )
  })
})

describe('roadmapExportFilename', () => {
  it('names the JPEG from the prompt', () => {
    expect(
      roadmapExportFilename({ prompt: 'Learn Rust in 30 days', format: 'jpeg' }),
    ).toBe('roadmap-learn-rust-in-30-days.jpeg')
  })

  it('names the PDF from the prompt', () => {
    expect(
      roadmapExportFilename({ prompt: 'Learn Rust in 30 days', format: 'pdf' }),
    ).toBe('roadmap-learn-rust-in-30-days.pdf')
  })

  it('falls back to the roadmap title when the prompt is missing', () => {
    expect(
      roadmapExportFilename({ title: 'HTML Basics', format: 'pdf' }),
    ).toBe('roadmap-html-basics.pdf')
  })

  it('falls back to the roadmap title when the prompt is not slug-able', () => {
    expect(
      roadmapExportFilename({
        prompt: '🚀🚀',
        title: 'Rust Basics',
        format: 'jpeg',
      }),
    ).toBe('roadmap-rust-basics.jpeg')
  })

  it('falls back to untitled when neither prompt nor title is usable', () => {
    expect(roadmapExportFilename({ format: 'pdf' })).toBe('roadmap-untitled.pdf')
    expect(
      roadmapExportFilename({ prompt: '', title: '学习路线图', format: 'jpeg' }),
    ).toBe('roadmap-untitled.jpeg')
  })

  it('never emits path separators, double hyphens or a trailing hyphen', () => {
    const filename = roadmapExportFilename({
      prompt: '../../etc/passwd',
      format: 'pdf',
    })

    expect(filename).toBe('roadmap-etc-passwd.pdf')
    expect(filename).not.toMatch(/--/)
    expect(filename).not.toContain('/')
  })

  it('keeps the prefix and extension on a very long prompt', () => {
    const filename = roadmapExportFilename({
      prompt: 'word '.repeat(50),
      format: 'jpeg',
    })

    expect(filename.startsWith('roadmap-')).toBe(true)
    expect(filename.endsWith('.jpeg')).toBe(true)
    expect(filename).not.toMatch(/-\./)
    expect(filename.length).toBeLessThanOrEqual('roadmap-.jpeg'.length + 60)
  })
})
