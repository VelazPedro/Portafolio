import { describe, expect, it } from 'vitest'
import { EXTERNAL_REL, isExternalHref, linkAttrs } from './externalLink'

describe('linkAttrs', () => {
  it('abre externos en pestaña nueva con rel seguro', () => {
    expect(linkAttrs('https://example.com')).toEqual({ target: '_blank', rel: 'noopener noreferrer' })
    expect(linkAttrs('//cdn.example.com/x')).toEqual({ target: '_blank', rel: EXTERNAL_REL })
    expect(EXTERNAL_REL.split(' ').sort()).toEqual(['noopener', 'noreferrer'])
  })
  it('deja anclas, relativos y vacíos sin target', () => {
    expect(linkAttrs('#instalacion')).toEqual({})
    expect(linkAttrs('docs/README.md')).toEqual({})
    expect(linkAttrs(undefined)).toEqual({})
    expect(isExternalHref('mailto:a@b.c')).toBe(false)
  })
})
