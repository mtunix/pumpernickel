// The app's texts in English (en-GB and en-US): the source of truth. One file per page or feature; each exports an
// object of plain strings or small functions (plurals, numbers and names put in). de/ must have the same shape.
//
//   common     buttons, nutrients, sets and reps, NotLoaded             (many pages)
//   app        bottom bar, header, More                                (App.tsx, MorePage.tsx)
//   settings   More → Settings                                         (SettingsPage.tsx)
//   setup      the first-run setup                                     (setup/)
//   training   the Training screen                                     (TodayPage.tsx, EmptyDay.tsx, HangTimer.tsx, timer.ts)
//   sets       sets shown and parsed, the next-step hint               (sets.ts, progression.ts)
//   records    records and milestones                                  (RecordsCard.tsx)
//   plan       More → Plan                                             (PlanPage.tsx, plan-volume.ts)
//   exercises  More → Exercises                                        (ExercisesPage.tsx, ExerciseActivityFields.tsx, ArchivedToggle.tsx)
//   today      the Today screen's cards                                (TodayOverview.tsx, WeightCard.tsx, ActivitiesCard.tsx, WaistEntry.tsx, CheckInCard.tsx)
//   diary      meals, adding food, amounts                             (DiaryMeals.tsx, AddFoodSheet.tsx, FoodSearch.tsx, AmountStep.tsx, ComboStep.tsx, UsualCard.tsx)
//   barcode    scanning                                                (BarcodeScanner.tsx, barcode.ts)
//   foods      More → Foods: your foods, recipes, combos               (FoodsPage.tsx, FoodForm.tsx, RecipesPanel.tsx, CombosPanel.tsx, ItemRows.tsx)
//   supplements  More → Supplements and Today's card                   (SupplementsPage.tsx, SupplementsCard.tsx, supplement-types.ts)
//   profile    More → Profile & targets                                (ProfilePage.tsx, AdaptiveTdeeCard.tsx, MealNamesCard.tsx, RemindersCard.tsx)
//   data       More → Data                                             (DataPage.tsx, OntImportCard.tsx, FoodDatabaseCard.tsx, FoodImport.tsx)
//   about      More → About                                            (AboutPage.tsx)
//   history    History                                                 (HistoryPage.tsx, LineChart.tsx, NutritionHistory.tsx, NutritionCharts.tsx, WeightHistory.tsx, WaistHistory.tsx, history-types.ts)
//   offline    sync status, offline messages                           (SyncStatus.tsx, offline/, api.ts, day-data.ts)
//   account    signing in, the account                                 (signin/, account.ts, AccountPage.tsx)
//   people     More → Users: an admin's people, invites, reset links   (UsersPage.tsx)
import { about } from './about.ts'
import { account } from './account.ts'
import { app } from './app.ts'
import { barcode } from './barcode.ts'
import { common } from './common.ts'
import { data } from './data.ts'
import { diary } from './diary.ts'
import { exercises } from './exercises.ts'
import { foods } from './foods.ts'
import { history } from './history.ts'
import { offline } from './offline.ts'
import { people } from './people.ts'
import { plan } from './plan.ts'
import { profile } from './profile.ts'
import { records } from './records.ts'
import { sets } from './sets.ts'
import { settings } from './settings.ts'
import { setup } from './setup.ts'
import { supplements } from './supplements.ts'
import { today } from './today.ts'
import { training } from './training.ts'

export const en = {
  common,
  app,
  settings,
  setup,
  training,
  sets,
  records,
  plan,
  exercises,
  today,
  diary,
  barcode,
  foods,
  supplements,
  profile,
  data,
  about,
  history,
  offline,
  account,
  people,
}

export type Messages = typeof en
