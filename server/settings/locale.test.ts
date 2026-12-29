// Language & format: which locale a browser or request gets, numbers written and read per locale, the setting
// (GET/PUT /api/settings) and the server's messages in the request's language.
import request from 'supertest'
import { serverMessages } from '../../shared/i18n/index.ts'
import { acceptedLanguages, currentLocale, isLanguageSetting, type Locale, localeFromLanguages } from '../../shared/locale.ts'
import { withLocale } from './request-locale.ts'
import { formatKcal, formatNumber, formatWeightPerWeek, inputNumber, parseNumber, weightLimits } from '../../shared/units.ts'
import { testApp } from '../testing/test-databases.ts'

test('the first language the app has decides; any German is de-DE, other English en-GB, else en-GB', () => {
  expect(localeFromLanguages(['de-AT', 'en'])).toBe('de-DE')
  expect(localeFromLanguages(['de'])).toBe('de-DE')
  expect(localeFromLanguages(['en-US', 'de-DE'])).toBe('en-US')
  expect(localeFromLanguages(['en-AU'])).toBe('en-GB')
  expect(localeFromLanguages(['fr-FR', 'de-CH'])).toBe('de-DE')
  expect(localeFromLanguages(['fr-FR', 'es'])).toBe('en-GB')
  expect(localeFromLanguages([])).toBe('en-GB')
  expect(localeFromLanguages(['fr', 'en', 'de'])).toBe('en-GB')
  expect(localeFromLanguages(['en-NZ', 'de'])).toBe('en-GB')
  expect(localeFromLanguages([' EN-us '])).toBe('en-US')
})

test('Accept-Language in order of q', () => {
  expect(acceptedLanguages('fr;q=0.5, de-DE,en;q=0.8,*;q=0.1')).toEqual(['de-DE', 'en', 'fr'])
  expect(acceptedLanguages(undefined)).toEqual([])
  expect(localeFromLanguages(acceptedLanguages('en-US,en;q=0.9'))).toBe('en-US')
  expect(acceptedLanguages('fr, de, en')).toEqual(['fr', 'de', 'en']) // the same q: as listed
  expect(acceptedLanguages('fr;q=1, de-DE ; q=0.5, en;q=0.7')).toEqual(['fr', 'en', 'de-DE'])
  expect(acceptedLanguages('de;q=0, en')).toEqual(['en']) // q=0: not acceptable
})

test('the language settings: auto or a locale the app has', () => {
  for (const value of ['auto', 'en-GB', 'en-US', 'de-DE']) expect(isLanguageSetting(value)).toBe(true)
  for (const value of ['', 'fr-FR', 'de', null]) expect(isLanguageSetting(value)).toBe(false)
})

const inLocale = <T>(locale: Locale, fn: () => T) => withLocale(locale, fn)

describe('numbers per locale', () => {
  test('en-GB as before: decimal point, no grouping, U+2212 minus', () => {
    expect(currentLocale()).toBe('en-GB') // outside a request
    expect(formatNumber(1234.56)).toBe('1234.6')
    expect(formatNumber(-0.42, { digits: 2, signed: true })).toBe('−0.42')
    expect(formatNumber(0.04, { signed: true, fixed: true })).toBe('±0.0')
    expect(formatNumber(80, { fixed: true })).toBe('80.0')
    expect(formatKcal(2450.4)).toBe('2,450')
    expect(inLocale('en-US', () => formatNumber(1234.56))).toBe('1234.6')
  })

  test('de-DE: decimal comma and grouping, the same rounding and signs', () => {
    inLocale('de-DE', () => {
      expect(formatNumber(1234.56)).toBe('1.234,6')
      expect(formatNumber(80.25, { digits: 2 })).toBe('80,25')
      expect(formatNumber(80, { fixed: true })).toBe('80,0')
      expect(formatNumber(-0.42, { digits: 2, signed: true })).toBe('−0,42')
      expect(formatNumber(0.3, { signed: true })).toBe('+0,3')
      expect(formatNumber(0, { signed: true })).toBe('±0')
      expect(formatKcal(2450.4)).toBe('2.450')
      expect(formatWeightPerWeek(-0.4, 'metric')).toBe('−0,40 kg/Woche')
      expect(weightLimits(20, 400, 'imperial')).toBe('44,1 und 881,8 lb')
    })
  })

  test('a field holds no grouping and a plain minus, so it reads back', () => {
    inLocale('de-DE', () => {
      expect(inputNumber(1234.5)).toBe('1234,5')
      expect(inputNumber(-2.25)).toBe('-2,25')
      expect(parseNumber(inputNumber(1234.567))).toBe(1234.57)
    })
    expect(inputNumber(1234.5)).toBe('1234.5')
  })

  test('typed: a point or a comma in every locale, never a thousands separator', () => {
    for (const locale of ['en-GB', 'en-US', 'de-DE'] as const)
      inLocale(locale, () => {
        expect(parseNumber('47,5')).toBe(47.5)
        expect(parseNumber('47.5')).toBe(47.5)
        expect(parseNumber(' 12 ')).toBe(12)
        expect(parseNumber('−3,5')).toBe(-3.5)
        expect(parseNumber('1.234,5')).toBeNaN()
        expect(parseNumber('1,234.5')).toBeNaN()
        expect(parseNumber('1 234')).toBeNaN()
        expect(parseNumber('')).toBeNaN()
      })
  })
})

test('the German messages have every key of the English ones, each of the same kind', () => {
  const shape = (value: unknown): unknown =>
    typeof value === 'object' && value !== null ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)])) : typeof value
  expect(shape(serverMessages.de)).toEqual(shape(serverMessages.en))
})

describe('the setting and the messages', () => {
  test('auto until changed; only auto or a locale the app has', async () => {
    const app = (await testApp()).app
    await request(app).put('/api/settings').send({ language: 'fr-FR' }).expect(400)
    const german = { units: 'metric', language: 'de-DE', theme: 'pumpernickel', restTimer: 'silent', secondarySets: 'full', equipment: null, waistEvery: 7 }
    await request(app).put('/api/settings').send({ language: 'de-DE' }).expect(200, german)
    await request(app).get('/api/settings').expect(200, german)
  })

  test('auto: the message is in the language of the request (Accept-Language), else English', async () => {
    const app = (await testApp()).app
    const english = await request(app).put('/api/weights/2026-12-16').send({ kg: 5 }).expect(400)
    expect(english.body.error).toBe('Enter a weight between 20 and 400 kg.')
    const german = await request(app).put('/api/weights/2026-12-16').set('Accept-Language', 'de-DE,de;q=0.9').send({ kg: 5 }).expect(400)
    expect(german.body.error).toMatch(/20 und 400 kg/)
    expect(german.body.error).not.toBe(english.body.error)
  })

  test('a stored language wins over the request', async () => {
    const app = (await testApp()).app
    await request(app).put('/api/settings').send({ language: 'de-DE', units: 'imperial' })
    const { body } = await request(app).put('/api/weights/2026-12-16').set('Accept-Language', 'en-GB').send({ kg: 5 }).expect(400)
    expect(body.error).toMatch(/44,1 und 881,8 lb/)
  })
})
