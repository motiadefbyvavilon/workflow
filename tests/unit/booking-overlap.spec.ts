// Брони — полуинтервалы [start, end): стык границ НЕ конфликт,
// любое общее внутреннее пересечение — конфликт.
import { describe, expect, it } from 'vitest'
import { overlaps } from '../../shared/booking'

describe('overlaps (полуинтервалы [start, end))', () => {
  it('стык границ — не конфликт (end A == start B)', () => {
    expect(overlaps(10, 11, 11, 12)).toBe(false)
    expect(overlaps(11, 12, 10, 11)).toBe(false)
  })

  it('частичное пересечение — конфликт', () => {
    expect(overlaps(10, 12, 11, 13)).toBe(true)
    expect(overlaps(11, 13, 10, 12)).toBe(true)
  })

  it('полное вложение — конфликт', () => {
    expect(overlaps(10, 14, 11, 12)).toBe(true)
    expect(overlaps(11, 12, 10, 14)).toBe(true)
  })

  it('совпадающие интервалы — конфликт', () => {
    expect(overlaps(10, 11, 10, 11)).toBe(true)
  })

  it('работает с ISO-строками', () => {
    expect(overlaps('2026-11-29T10:00:00.000Z', '2026-11-29T11:00:00.000Z', '2026-11-29T11:00:00.000Z', '2026-11-29T12:00:00.000Z')).toBe(false)
    expect(overlaps('2026-11-29T10:30:00.000Z', '2026-11-29T11:30:00.000Z', '2026-11-29T11:00:00.000Z', '2026-11-29T12:00:00.000Z')).toBe(true)
  })

  it('работает с Date и смешанными типами', () => {
    const aStart = new Date('2026-11-29T10:00:00.000Z')
    const aEnd = new Date('2026-11-29T11:00:00.000Z')
    expect(overlaps(aStart, aEnd, '2026-11-29T10:30:00.000Z', '2026-11-29T12:00:00.000Z')).toBe(true)
    expect(overlaps(aStart, aEnd, Date.parse('2026-11-29T11:00:00.000Z'), Date.parse('2026-11-29T12:00:00.000Z'))).toBe(false)
  })

  it('невалидная строка — понятная ошибка, а не молчаливый false', () => {
    expect(() => overlaps('не-дата', 11, 11, 12)).toThrow(/Невалидная дата/)
  })
})
