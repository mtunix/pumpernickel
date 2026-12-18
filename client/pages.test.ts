// The first load is the start page's code only (Today, More, the header): every other page is a chunk of its own,
// loaded when first opened (pages.ts; the service worker caches them all on install, so they open offline too). Here:
// starting the app (Root) evaluates none of their modules. Each page opening is in the page and App tests.
const later = [
  './TodayPage.tsx', // Training
  './HistoryPage.tsx',
  './PlanPage.tsx',
  './ExercisesPage.tsx',
  './FoodsPage.tsx',
  './ProfilePage.tsx',
  './SupplementsPage.tsx',
  './DataPage.tsx',
  './SettingsPage.tsx',
  './AboutPage.tsx',
  './AccountPage.tsx',
  './UsersPage.tsx',
  './setup/WelcomePage.tsx',
  './signin/SignInPage.tsx',
  './signin/SetupPage.tsx',
  './signin/LinkPage.tsx',
  './signin/InvitePage.tsx',
  './signin/ResetPage.tsx',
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
