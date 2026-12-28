// The first load is the start page's code only (Today, More, the header): every other page is a chunk of its own,
// loaded when first opened (pages.ts; the service worker caches them all on install, so they open offline too). Here:
// starting the app (Root) evaluates none of their modules. Each page opening is in the page and App tests.
const later = [
  '../training/TrainingPage.tsx',
  '../history/HistoryPage.tsx',
  '../training/plan/PlanPage.tsx',
  '../training/skills/SkillsPage.tsx',
  '../training/exercises/ExercisesPage.tsx',
  '../diary/FoodsPage.tsx',
  '../body/ProfilePage.tsx',
  '../supplements/SupplementsPage.tsx',
  '../data/DataPage.tsx',
  '../settings/SettingsPage.tsx',
  '../settings/AboutPage.tsx',
  '../accounts/AccountPage.tsx',
  '../accounts/UsersPage.tsx',
  '../setup/WelcomePage.tsx',
  '../accounts/signin/SignInPage.tsx',
  '../accounts/signin/SetupPage.tsx',
  '../accounts/signin/LinkPage.tsx',
  '../accounts/signin/InvitePage.tsx',
  '../accounts/signin/ResetPage.tsx',
]

afterEach(() => {
  for (const page of later) vi.doUnmock(page)
  vi.resetModules()
})

test("starting the app loads none of the other pages' code", async () => {
  const loaded: string[] = []
  vi.resetModules()
  for (const page of later)
    vi.doMock(page, async (importOriginal) => {
      loaded.push(page)
      return importOriginal()
    })
  await import('./Root.tsx')
  expect(loaded).toEqual([])
})
