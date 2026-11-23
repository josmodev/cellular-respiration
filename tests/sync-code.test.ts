// Synkkoden (src/quiz/syncCode.ts): normalisering ved inntasting og koden i adressen.
import { describe, expect, test } from 'vitest'
import { isCode, normalizeCode, syncLink, takeSyncParam } from '../src/quiz/syncCode'

describe('normalizeCode', () => {
  test.each([
    ['lampe-skog-tavle-ost-42', 'lampe-skog-tavle-ost-42'],
    ['  Lampe Skog Tavle Ost 42 ', 'lampe-skog-tavle-ost-42'],
    ['LAMPE--SKOG_tavle.ost 42', 'lampe-skog-tavle-ost-42'],
    ['-lampe-skog-tavle-ost-42-', 'lampe-skog-tavle-ost-42'],
    ['https://x.workers.dev/#/ov?synk=lampe-skog-tavle-ost-42', 'lampe-skog-tavle-ost-42'],
    [
      'https://x.workers.dev/#/ov?uke=3&synk=lampe%20skog-tavle-ost-42&a=b',
      'lampe-skog-tavle-ost-42',
    ],
    ['', ''],
  ])('%j → %j', (input, expected) => {
    expect(normalizeCode(input)).toBe(expected)
  })

  test('isCode godtar bare fire ord og to sifre', () => {
    expect(isCode('Lampe skog tavle ost 42')).toBe(true)
    expect(isCode('lampe-skog-tavle-42')).toBe(false)
    expect(isCode('lampe-skog-tavle-ost-4')).toBe(false)
    expect(isCode('lampe-skog-tavle-ost-421')).toBe(false)
    expect(isCode('lampe-skog-tavle-øst-42')).toBe(false)
    expect(isCode('')).toBe(false)
  })
})

describe('koden i adressen', () => {
  test('tas ut, og resten av adressen står', () => {
    expect(takeSyncParam('#/ov?synk=lampe-skog-tavle-ost-42')).toEqual({
      code: 'lampe-skog-tavle-ost-42',
      hash: '#/ov',
    })
    expect(takeSyncParam('#/ov?uke=3&synk=Lampe+Skog+tavle+ost+42&modus=tom')).toEqual({
      code: 'lampe-skog-tavle-ost-42',
      hash: '#/ov?uke=3&modus=tom',
    })
  })

  test('uten kode er adressen uendret', () => {
    expect(takeSyncParam('#/ov?uke=3')).toEqual({ code: null, hash: '#/ov?uke=3' })
    expect(takeSyncParam('#/kart')).toEqual({ code: null, hash: '#/kart' })
    expect(takeSyncParam('')).toEqual({ code: null, hash: '' })
  })

  test('lenken', () => {
    expect(syncLink('https://x.workers.dev/', 'lampe-skog-tavle-ost-42')).toBe(
      'https://x.workers.dev/#/ov?synk=lampe-skog-tavle-ost-42',
    )
  })
})
