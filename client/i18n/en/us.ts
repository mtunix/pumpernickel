// American English (en-US): en/ with the words it says otherwise, "vacation" for "holiday"; everything else is the
// same as en-GB's (the formats differ: common/dates.ts). getT (i18n/index.ts) gives these texts for en-US.
import { en, type Messages } from './index.ts'
import { holidayTexts } from './plan.ts'
import { afterHolidayText } from './skills.ts'

export const enUS: Messages = {
  ...en,
  plan: { ...en.plan, ...holidayTexts('vacation') },
  skills: { ...en.skills, sheet: { ...en.skills.sheet, ...afterHolidayText('vacation') } },
}
