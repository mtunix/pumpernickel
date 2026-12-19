// More → Account. Each card is in a file of its own next to it: NameCard.tsx, PasswordCard.tsx, IdentitiesCard.tsx,
// PasskeysCard.tsx, PinCard.tsx, DevicesCard.tsx and DeleteCard.tsx (with ErrorLine, which they all show).
import { useMe } from './account.ts'
import { DownloadCard } from '../data/DataPage.tsx'
import { DeleteCard } from './DeleteCard.tsx'
import { DevicesCard } from './DevicesCard.tsx'
import { IdentitiesCard } from './IdentitiesCard.tsx'
import { NameCard } from './NameCard.tsx'
import { PasskeysCard } from './PasskeysCard.tsx'
import { PasswordCard } from './PasswordCard.tsx'
import { PinCard } from './PinCard.tsx'

/**
 * More → Account (with sign-in: AUTH=accounts or header), every person's: the name shown, a new password (while
 * password sign-in is on), the linked logins of the OIDC provider (when there is one), passkeys (when they are on), the
 * PIN for the account switcher (AUTH=accounts), the devices signed in,
 * downloading one's data, and deleting the account. With AUTH=header the proxy signs people in and out: no password,
 * no devices, a line saying so.
 */
export function AccountPage() {
  const me = useMe()
  const accounts = me?.auth === 'accounts'
  return (
    <div className="flex flex-col gap-4">
      <NameCard />
      {accounts && me.methods.includes('password') && <PasswordCard />}
      {accounts && me.methods.includes('oidc') && <IdentitiesCard />}
      {accounts && me.methods.includes('passkey') && <PasskeysCard />}
      {accounts && <PinCard />}
      {accounts && <DevicesCard />}
      <DownloadCard />
      <DeleteCard />
    </div>
  )
}
