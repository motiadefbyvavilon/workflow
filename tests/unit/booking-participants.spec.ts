// Парсинг участников брони: список email через запятую/точку с запятой/
// перенос строки — trim, lower-case, дедуп, отдельный список битых токенов.
import { describe, expect, it } from 'vitest'
import { parseParticipants } from '../../shared/booking'

describe('parseParticipants', () => {
  it('разбивает по запятой, чистит пробелы и регистр', () => {
    expect(parseParticipants('  A@Example.COM , b@test.ru ').participants).toEqual(['a@example.com', 'b@test.ru'])
  })

  it('дедуплицирует повторы', () => {
    expect(parseParticipants('a@test.ru, a@test.ru, b@test.ru').participants).toEqual(['a@test.ru', 'b@test.ru'])
  })

  it('принимает точку с запятой и перенос строки как разделители', () => {
    expect(parseParticipants('a@test.ru; b@test.ru\nc@test.ru').participants).toEqual([
      'a@test.ru',
      'b@test.ru',
      'c@test.ru',
    ])
  })

  it('игнорирует пустые токены и пустую строку целиком', () => {
    expect(parseParticipants('').participants).toEqual([])
    expect(parseParticipants(' , , ').participants).toEqual([])
  })

  it('битые email попадают в invalid и не проходят в participants', () => {
    const result = parseParticipants('a@test.ru, не-email, b@test, c@d.ru')
    expect(result.participants).toEqual(['a@test.ru', 'c@d.ru'])
    expect(result.invalid).toEqual(['не-email', 'b@test'])
  })

  it('idn и плюс-адреса проходят проверку формата', () => {
    expect(parseParticipants('user+tag@example.com, имя@домен.рф').invalid).toEqual([])
  })
})
