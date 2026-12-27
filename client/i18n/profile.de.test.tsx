// More → Profile & targets, Data and About in German: labels, decimal commas in the form and the pace hint, German
// grouping of kcal and counts, German dates and the food countries' German names (Intl, with the article a sentence
// needs).
import { render, screen, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { AboutPage } from '../settings/AboutPage.tsx'
import { DataPage } from '../data/DataPage.tsx'
import { MealNamesCard } from '../diary/MealNamesCard.tsx'
import { paceHint } from '../body/profile-form.ts'
import { ProfilePage } from '../body/ProfilePage.tsx'
import { RemindersCard } from '../reminders/RemindersCard.tsx'
import { startTestApi } from '../testing/test-api.ts'
import { setLanguage } from './index.ts'

beforeEach(() => setLanguage('de-DE'))

describe('More → Profile & targets in German', () => {
  test('a new profile: German labels, numbers in the fields with a decimal comma, the pace hint in German', async () => {
    const api = startTestApi()
    for (const [date, kg] of [
      ['2026-11-15', 80.2],
      ['2026-11-16', 80],
      ['2026-11-17', 79.8],
    ] as const)
      await api.put(`/api/weights/${date}`).send({ kg })
    render(<ProfilePage today="2026-11-17" />)

    expect(await screen.findByRole('textbox', { name: 'Aktivitätslevel (PAL)' })).toHaveValue('1,4')
    expect(screen.getByText('Ein Tag ohne Training; Bürojob ≈ 1,4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Körper' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeDisabled()
    expect(screen.getByText('Wähle Geschlecht und Ziel, um zu speichern.')).toBeInTheDocument()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Geschlecht' }), 'männlich')
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Ziel' }), 'Abnehmen')
    expect(screen.getByRole('textbox', { name: '% Körpergewicht pro Woche' })).toHaveValue('0,5')
    expect(
      screen.getByText('= 0,4 kg pro Woche abnehmen, etwa 440 kcal am Tag unter deiner Basis; 1,71 kg im Monat. Bezogen auf 80 kg (7-Tage-Schnitt).'),
    ).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Geburtsdatum'), '1990-01-01')
    await userEvent.type(screen.getByRole('textbox', { name: 'Größe (cm)' }), '182,5')
    await userEvent.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/^Gespeichert\. Gilt ab 17\. Nov\.$/)
    expect((await api.get('/api/profile')).body).toMatchObject({ heightCm: 182.5, ratePct: 0.5 })
  })

  test('the pace hint in kcal: the percentage with a decimal comma', () => {
    const weight = { kg: 81.3, asOf: '2026-11-17', count: 7, fewDataPoints: false, weighIn: 81, changeKg: null, changePct: null }
    expect(paceHint('cut', 'kcal', '500', weight, 'metric')).toBe(
      '= 0,45 kg pro Woche abnehmen (0,56 % von 81,3 kg); 1,95 kg im Monat. Bezogen auf 81,3 kg (7-Tage-Schnitt).',
    )
    expect(paceHint('gain', 'rate', '0,25', null, 'metric')).toBe('Trag ein Gewicht ein, um das in kg und kcal zu sehen.')
  })

  test('a saved profile: its base in kcal with German grouping', async () => {
    const api = startTestApi()
    await api.put('/api/profile').send({ validFrom: '2026-11-01', sex: 'male', birthDate: '1990-01-01', heightCm: 180, goal: 'maintain' })
    await api.put('/api/weights/2026-11-16').send({ kg: 80 })
    render(<ProfilePage today="2026-11-17" />)

    expect(await screen.findByText('Die aktuellen Einstellungen gelten ab 1. Nov.')).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: 'Adaptive Schätzung' })).toBeInTheDocument()
    const base = await screen.findByText((_, element) => element?.tagName === 'P' && !!element.textContent?.startsWith('Deine Basis jetzt:'))
    expect(base).toHaveTextContent(/^Deine Basis jetzt: \d\.\d{3} kcal \(Grundumsatz × PAL\)$/)
    expect(screen.getByText(/^Noch keine Schätzung\./)).toBeInTheDocument()
  })

  test('the meal names and the reminders', async () => {
    startTestApi()
    render(
      <>
        <MealNamesCard />
        <RemindersCard />
      </>,
    )
    const meals = await screen.findByRole('form', { name: 'Namen der Mahlzeiten' })
    expect(within(meals).getByRole('textbox', { name: 'Name der Mahlzeit 1' })).toBeInTheDocument()
    await userEvent.type(within(meals).getByRole('textbox', { name: 'Name der Mahlzeit 1' }), ' früh')
    await userEvent.click(within(meals).getByRole('button', { name: 'Namen speichern' }))
    expect(await within(meals).findByRole('status')).toHaveTextContent('Gespeichert.')

    const reminders = await screen.findByRole('form', { name: 'Erinnerungen' })
    await userEvent.click(within(reminders).getByRole('switch', { name: 'Erinnerungen an' }))
    expect(within(reminders).getByText('Kein Wiegen bis')).toBeInTheDocument()
    expect(within(reminders).getByRole('button', { name: 'Testnachricht senden' })).toBeInTheDocument()
  })
})

/** Answers the food database card's requests: a Swiss database with many foods, an import for the UK running. */
function foodAnswers() {
  const answers: Record<string, unknown> = {
    '/api/foods/status': {
      databaseMissing: false,
      country: { code: 'CH', name: 'Switzerland' },
      databaseCountry: { code: 'CH', name: 'Switzerland' },
      importedAt: '2026-12-16T10:00:00.000Z',
      usda: { version: null, rows: 1234 },
      off: { version: null, rows: 40000 },
    },
    '/api/foods/country': {
      code: 'CH',
      name: 'Switzerland',
      from: 'stored',
      countries: [
        { code: 'GB', name: 'the United Kingdom' },
        { code: 'CH', name: 'Switzerland' },
        { code: 'DE', name: 'Germany' },
        { code: 'AT', name: 'Austria' },
      ],
    },
    '/api/foods/import': {
      state: 'running',
      mode: 'auto',
      country: { code: 'GB', name: 'the United Kingdom' },
      stage: 'off',
      bytes: 25,
      totalBytes: 100,
      products: 40000,
      kept: 1234,
    },
  }
  vi.stubGlobal('fetch', async (url: string) =>
    url in answers
      ? new Response(JSON.stringify(answers[url]), { headers: { 'Content-Type': 'application/json' } })
      : new Response('{}', { status: 404, headers: { 'Content-Type': 'application/json' } }),
  )
}

describe('More → Data in German', () => {
  test('the downloads, the ONT import and the food database: counts with German grouping, a German date, German country names', async () => {
    foodAnswers()
    render(<DataPage />)

    expect(screen.getByRole('heading', { name: 'Deine Daten' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Alle Daten (JSON)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Import aus OpenNutriTracker' })).toBeInTheDocument()
    expect(screen.getByText('Exportdatei (.zip)')).toBeInTheDocument()

    expect(await screen.findByText('Für die Schweiz, importiert am 16. Dezember 2026.')).toBeInTheDocument()
    expect(screen.getByText('USDA FoodData Central: 1.234 allgemeine Lebensmittel')).toBeInTheDocument()
    expect(screen.getByText('Open Food Facts: 40.000 Produkte')).toBeInTheDocument()

    // the picker: Intl's German names, in German order
    const picker = screen.getByRole('combobox', { name: 'Lebensmittel-Land' })
    expect(
      within(picker)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Deutschland', 'Österreich', 'Schweiz', 'Vereinigtes Königreich'])

    const progress = screen.getByRole('status', { name: 'Lebensmittelimport' })
    expect(progress).toHaveTextContent('Lebensmitteldatenbank für das Vereinigte Königreich wird aufgebaut…')
    expect(progress).toHaveTextContent('Open Food Facts wird gelesen: 25 %')
    expect(progress).toHaveTextContent('1.234 Produkte von 40.000 gelesenen behalten')

    await userEvent.selectOptions(picker, 'AT')
    expect(screen.getByRole('group', { name: 'Lebensmittel-Land umstellen' })).toHaveTextContent(
      'Auf Österreich umstellen? Die Lebensmitteldatenbank wird neu aufgebaut: etwa 10 Minuten, lädt etwa 1,5 GB herunter; deine eigenen Lebensmittel bleiben.',
    )
  })
})

test('More → About in German: the app’s sentences translated, the sources’ names kept', async () => {
  vi.stubEnv('APP_VERSION', '0.1.0')
  try {
    startTestApi()
    render(<AboutPage />)
    expect(await screen.findByText('Version 0.1.0')).toBeInTheDocument()
  } finally {
    vi.unstubAllEnvs()
  }
  expect(screen.getByRole('heading', { name: 'Datenquellen' })).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Allgemeine Lebensmittel: BLS 4.0' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Quellcode' })).toBeInTheDocument()
  expect(screen.getByText(/^Lizenziert unter CC BY 4\.0\./)).toBeInTheDocument()
})
