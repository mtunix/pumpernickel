// Accounts (docs/reference/accounts.md, "Accounts and sign-in"): signing out and in with the password, an invite for a
// second person who signs up and sees only their own data, the switcher between the two on one device, and a passkey
// made and used with Chromium's virtual authenticator. Each test starts on a device of its own (no saved sign-in), so
// the device the other journeys share (admin.json) keeps the admin active.
import { expect, test, type Page } from '@playwright/test'
import { admin, signIn } from './app.ts'

test.use({ storageState: { cookies: [], origins: [] } })

const bottomBar = (page: Page) => page.getByRole('navigation', { name: 'Main' })

async function signOut(page: Page) {
  await bottomBar(page).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('alertdialog', { name: 'Sign out on this device?' }).getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
}

test('sign out and in, invite a second person, and switch between the two', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await signIn(page, admin)
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await signOut(page)
  await signIn(page, admin)
  await expect(page.getByRole('button', { name: "Who's using this? Now: Anna" })).toBeVisible()

  // The admin makes an invite link.
  await bottomBar(page).getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('button', { name: /^Signed in as Anna \(anna · Admin\)/ })).toBeVisible()
  await page.getByRole('button', { name: /^Users/ }).click()
  await page.getByRole('textbox', { name: 'For whom (optional)' }).fill('Ben')
  await page.getByRole('button', { name: 'Make an invite link' }).click()
  const link = await page.getByRole('textbox', { name: 'The link' }).inputValue()
  expect(link).toMatch(/\/invite\?token=/)
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByRole('list', { name: 'Open invites' })).toContainText('Ben')

  // Ben opens it on the same device and makes his account: signed in next to Anna, with a setup of his own.
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Join Pumpernickel' })).toBeVisible()
  await page.getByRole('textbox', { name: 'Username' }).fill('ben')
  await page.getByRole('textbox', { name: 'Name to show' }).fill('Ben')
  await page.getByRole('textbox', { name: 'New password', exact: true }).fill('pretzels and mustard')
  await page.getByRole('textbox', { name: 'New password again' }).fill('pretzels and mustard')
  await page.getByRole('button', { name: 'Create my account' }).click()
  await expect(page).toHaveURL('/welcome')
  await page.getByRole('button', { name: 'Skip setup' }).click()

  // Only his own data: no weigh-in today (Anna has one since her first run), no plan.
  await expect(page.getByRole('heading', { name: 'Today', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: "Who's using this? Now: Ben" })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Weigh-in (kg)' })).toHaveValue('')
  await bottomBar(page).getByRole('button', { name: 'Training' }).click()
  await expect(page.getByRole('heading', { name: 'No plan yet' })).toBeVisible()

  // The switcher: back to Anna with a tap, her data again, then to Ben.
  await page.getByRole('button', { name: "Who's using this? Now: Ben" }).click()
  const chooser = page.getByRole('dialog', { name: "Who's using this?" })
  await chooser.getByRole('button', { name: 'Switch to Anna' }).click()
  await expect(page.getByRole('button', { name: "Who's using this? Now: Anna" })).toBeVisible()
  await expect(page).toHaveURL('/')
  await bottomBar(page).getByRole('button', { name: 'Training' }).click()
  await expect(page.getByRole('heading', { name: 'No plan yet' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Add an extra' })).toBeVisible()
  await page.getByRole('button', { name: "Who's using this? Now: Anna" }).click()
  await chooser.getByRole('button', { name: 'Switch to Ben' }).click()
  await expect(page.getByRole('button', { name: "Who's using this? Now: Ben" })).toBeVisible()
})

test('add a passkey and sign in with it', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium has a virtual authenticator to test with.')
  // A platform authenticator that verifies the user (as a fingerprint would) and keeps resident keys.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  })

  await page.goto('/')
  await signIn(page, admin)
  await bottomBar(page).getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /^Signed in as Anna/ }).click()
  await expect(page).toHaveURL('/more/account')
  const passkeys = page.getByRole('region', { name: 'Passkeys' })
  await expect(passkeys).toContainText('No passkey yet.')
  // Signed in a moment ago: no password asked.
  await passkeys.getByRole('button', { name: 'Add a passkey' }).click()
  await expect(passkeys).not.toContainText('No passkey yet.')
  await expect(passkeys.getByRole('listitem')).toHaveCount(1)

  await signOut(page)
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click()
  await expect(page.getByRole('button', { name: "Who's using this? Now: Anna" })).toBeVisible()
})
