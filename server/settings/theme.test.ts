// The colour theme setting (GET/PUT /api/settings): the default theme until changed, any well-formed theme id kept.
import request from 'supertest'
import { isThemeId } from '../../shared/theme.ts'
import { testApp } from '../testing/test-databases.ts'

test('theme ids: lower-case words joined by "-", at most 40 characters', () => {
  for (const id of ['pumpernickel', 'rye-field', 'solarized-2', 'a'.repeat(40)]) expect(isThemeId(id)).toBe(true)
  for (const id of ['', 'Rye Field', 'rye_field', '-rye', 'rye-', 'rye--field', '../x', 'a'.repeat(41), 7, null]) expect(isThemeId(id)).toBe(false)
})

test('the theme is pumpernickel until changed, kept as any theme id, and exported', async () => {
  const app = (await testApp()).app
  expect((await request(app).get('/api/settings')).body.theme).toBe('pumpernickel')
  await request(app).put('/api/settings').send({ theme: 'Rye Field' }).expect(400)
  expect((await request(app).put('/api/settings').send({ theme: 'rye-field' }).expect(200)).body).toEqual({
    units: 'metric',
    language: 'auto',
    theme: 'rye-field',
    restTimer: 'silent',
    secondarySets: 'full',
    equipment: null,
    waistEvery: 7,
  })
  // a theme only another build has is kept too: the client shows its default for it
  await request(app).put('/api/settings').send({ theme: 'community-theme' }).expect(200)
  expect((await request(app).get('/api/settings')).body.theme).toBe('community-theme')
  const exported = (await request(app).get('/api/export.json')).body.app_settings
  expect(exported).toContainEqual({ key: 'theme', value: '"community-theme"' })
})
