// ICS-экспорт (iCalendar, RFC 5545): структура VCALENDAR/VEVENT,
// даты в UTC (YYYYMMDDTHHMMSSZ), экранирование текста, CRLF, ATTENDEE.
import { describe, expect, it } from 'vitest'
import { buildIcsCalendar, buildIcsEvent, formatIcsUtc, icsEscape, type IcsEventInput } from '../../shared/booking'

const STAMP = '2026-11-28T00:00:00.000Z'

function makeInput(overrides: Partial<IcsEventInput> = {}): IcsEventInput {
  return {
    uid: 'booking-42@workflow',
    title: 'Планёрка',
    description: null,
    startAt: '2026-11-29T01:00:00.000Z',
    endAt: '2026-11-29T02:30:00.000Z',
    attendees: [],
    stamp: STAMP,
    ...overrides,
  }
}

function makeEvent(overrides: Partial<IcsEventInput> = {}): string {
  return buildIcsEvent(makeInput(overrides))
}

describe('formatIcsUtc', () => {
  it('форматирует дату в UTC без смещений', () => {
    expect(formatIcsUtc(new Date('2026-11-29T09:30:00.000Z'))).toBe('20261129T093000Z')
  })
})

describe('icsEscape', () => {
  it('экранирует запятую, точку с запятой, обратный слеш и переносы строк', () => {
    expect(icsEscape('а, б; с \\ д\nе\r\nж')).toBe('а\\, б\\; с \\\\ д\\nе\\nж')
  })
})

describe('buildIcsEvent', () => {
  it('собирает VEVENT с обязательными полями в UTC', () => {
    const event = makeEvent()
    expect(event).toContain('BEGIN:VEVENT')
    expect(event).toContain('END:VEVENT')
    expect(event).toContain('UID:booking-42@workflow')
    expect(event).toContain('DTSTAMP:20261128T000000Z')
    expect(event).toContain('DTSTART:20261129T010000Z')
    expect(event).toContain('DTEND:20261129T023000Z')
    expect(event).toContain('SUMMARY:Планёрка')
  })

  it('не включает DESCRIPTION, если он пустой', () => {
    expect(makeEvent()).not.toContain('DESCRIPTION')
    expect(makeEvent({ description: 'Подробности' })).toContain('DESCRIPTION:Подробности')
  })

  it('экранирует текст темы и описания', () => {
    const event = makeEvent({ title: 'Планёрка, команда; A', description: 'Строка 1\nСтрока 2' })
    expect(event).toContain('SUMMARY:Планёрка\\, команда\\; A')
    expect(event).toContain('DESCRIPTION:Строка 1\\nСтрока 2')
  })

  it('добавляет ATTENDEE для каждого участника', () => {
    const event = makeEvent({ attendees: ['a@b.ru', 'c@d.ru'] })
    expect(event).toContain('ATTENDEE;CN=a@b.ru:mailto:a@b.ru')
    expect(event).toContain('ATTENDEE;CN=c@d.ru:mailto:c@d.ru')
  })

  it('строки разделены CRLF (RFC 5545 §3.1)', () => {
    const event = makeEvent()
    expect(event).toContain('\r\n')
    expect(event).not.toMatch(/[^\r]\n/)
  })
})

describe('buildIcsCalendar', () => {
  it('оборачивает события в VCALENDAR с VERSION и PRODID', () => {
    const cal = buildIcsCalendar([makeInput()])
    expect(cal.startsWith('BEGIN:VCALENDAR')).toBe(true)
    expect(cal.endsWith('END:VCALENDAR')).toBe(true)
    expect(cal).toContain('VERSION:2.0')
    expect(cal).toContain('PRODID:-//WorkFlow//Booking//RU')
    expect(cal).toContain('BEGIN:VEVENT')
  })

  it('поддерживает несколько событий в одном файле', () => {
    const cal = buildIcsCalendar([makeInput(), makeInput({ uid: 'booking-43@workflow' })])
    expect(cal.match(/BEGIN:VEVENT/g)).toHaveLength(2)
    expect(cal).toContain('UID:booking-43@workflow')
  })

  it('пустой календарь — валидный VCALENDAR без VEVENT', () => {
    const cal = buildIcsCalendar([])
    expect(cal).not.toContain('BEGIN:VEVENT')
    expect(cal.endsWith('END:VCALENDAR')).toBe(true)
  })
})
