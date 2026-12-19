// The body's tables: the profile versions, the weigh-ins and the waist measurements. profile.ts, weight.ts and waist.ts
// read and write them; waistTables says which of them the export holds (export.ts names profile and weights itself).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, RealType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/**
 * Profile and goal settings. A row applies from validFrom until the next one, so a past day is always judged by the
 * settings it had. Amounts: ratePct is % body weight per week, fixedKcal kcal per day; goal says whether they are lost
 * or gained.
 */
export const Profile = defineEntity({
  name: 'Profile',
  tableName: 'profile',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    validFrom: p.type(DayType).primary(), // YYYY-MM-DD
    sex: p.text(), // 'male' or 'female'
    birthDate: p.type(DayType),
    heightCm: p.type(RealType),
    pal: p.type(RealType), // activity level of a day without training
    goal: p.text(), // 'cut', 'maintain' or 'gain'
    goalMode: p.text(), // 'rate' or 'kcal'
    ratePct: p.type(RealType),
    fixedKcal: p.type(RealType),
    macroMode: p.text(), // 'perKg' or 'ratio'
    proteinPerKg: p.type(RealType),
    fatPerKg: p.type(RealType),
    proteinPct: p.type(RealType),
    carbsPct: p.type(RealType),
    fatPct: p.type(RealType),
    activityShare: p.type(RealType),
    fibreMinG: p.type(RealType),
    saltMaxG: p.type(RealType),
    sugarMaxPct: p.type(RealType),
    saturatedFatMaxPct: p.type(RealType),
    tdeeMode: p.text(), // 'formula' or 'adaptive'
    adaptiveBaseKcal: p.type(RealType).nullable(), // accepted adaptive TDEE estimate, used while tdee_mode = 'adaptive'
    goalWeightKg: p.type(RealType).nullable(), // optional, for the forecast only
    // Daily mean activity kcal in the window of the accepted adaptive estimate (see adaptiveBase); NULL = 0.
    adaptiveActivityKcal: p.type(RealType).nullable(),
  },
  checks: [
    { name: 'profile_sex_check', expression: "sex IN ('male', 'female')" },
    { name: 'profile_height_cm_check', expression: 'height_cm BETWEEN 100 AND 250' },
    { name: 'profile_pal_check', expression: 'pal BETWEEN 1 AND 2.5' },
    { name: 'profile_goal_check', expression: "goal IN ('cut', 'maintain', 'gain')" },
    { name: 'profile_goal_mode_check', expression: "goal_mode IN ('rate', 'kcal')" },
    { name: 'profile_rate_pct_check', expression: 'rate_pct BETWEEN 0 AND 2' },
    { name: 'profile_fixed_kcal_check', expression: 'fixed_kcal BETWEEN 0 AND 1500' },
    { name: 'profile_macro_mode_check', expression: "macro_mode IN ('perKg', 'ratio')" },
    { name: 'profile_protein_per_kg_check', expression: 'protein_per_kg >= 0' },
    { name: 'profile_fat_per_kg_check', expression: 'fat_per_kg >= 0' },
    { name: 'profile_activity_share_check', expression: 'activity_share BETWEEN 0 AND 1' },
    { name: 'profile_tdee_mode_check', expression: "tdee_mode IN ('formula', 'adaptive')" },
    { name: 'profile_goal_weight_kg_check', expression: 'goal_weight_kg BETWEEN 20 AND 400' },
    { name: 'profile_adaptive_activity_kcal_check', expression: 'adaptive_activity_kcal >= 0' },
    { name: 'profile_pct_check', expression: 'abs(protein_pct + carbs_pct + fat_pct - 100) < 0.01' },
  ],
})

/** One weigh-in per date; entering again replaces it. */
export const Weight = defineEntity({
  name: 'Weight',
  tableName: 'weights',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    kg: p.type(RealType),
  },
  checks: [{ name: 'weights_kg_check', expression: 'kg BETWEEN 20 AND 400' }],
})

export const waistTables = ['waist']

/** One waist measurement per date (with the neck, optional); entering again replaces it. */
export const Waist = defineEntity({
  name: 'Waist',
  tableName: 'waist',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    cm: p.type(RealType),
    neckCm: p.type(RealType).nullable(), // for the Navy body fat estimate
  },
  checks: [
    { name: 'waist_cm_check', expression: 'cm BETWEEN 30 AND 250' },
    { name: 'waist_neck_cm_check', expression: 'neck_cm BETWEEN 20 AND 80' },
  ],
})
