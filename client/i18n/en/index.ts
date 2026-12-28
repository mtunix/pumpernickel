// The app's texts in English (en-GB and en-US): the source of truth. One file per page or feature; each exports an
// object of plain strings or small functions (plurals, numbers and names put in). de/ must have the same shape.
//
//   common     buttons, nutrients, sets and reps, NotLoaded             (many pages)
//   app        bottom bar, header, More                                (app/App.tsx, app/MorePage.tsx)
//   settings   More → Settings                                         (settings/SettingsPage.tsx, diary/MealNamesCard.tsx, reminders/RemindersCard.tsx)
//   setup      the first-run setup                                     (setup/)
//   training   the Training screen                                     (training/TrainingPage.tsx, training/day/, training/EmptyDay.tsx, training/HangTimer.tsx)
//   sets       sets shown and parsed, the next-step hint               (training/sets.ts, training/progression.ts, training/day/EntryCard.tsx)
//   records    records and milestones                                  (training/RecordsCard.tsx)
//   plan       More → Plan                                             (training/plan/)
//   skills     More → Skills                                           (training/skills/)
//   exercises  More → Exercises                                        (training/exercises/ExercisesPage.tsx, training/exercises/ExerciseActivityFields.tsx, training/exercises/ExerciseInfo.tsx, training/exercises/BandsCard.tsx, training/exercises/GymsCard.tsx, common/ArchivedToggle.tsx)
//   today      the Today screen's cards                                (today/TodayOverview.tsx, body/WeightCard.tsx, activities/ActivitiesCard.tsx, body/WaistEntry.tsx, energy/CheckInCard.tsx)
//   diary      meals, adding food, amounts                             (diary/DiaryMeals.tsx, diary/AddFoodSheet.tsx, diary/FoodSearch.tsx, diary/AmountStep.tsx, diary/ComboStep.tsx, diary/UsualCard.tsx)
//   barcode    scanning                                                (diary/barcode/BarcodeScanner.tsx, diary/barcode/barcode.ts)
//   foods      More → Foods: your foods, recipes, combos               (diary/FoodsPage.tsx, diary/FoodForm.tsx, diary/RecipesPanel.tsx, diary/CombosPanel.tsx, diary/ItemRows.tsx)
//   supplements  More → Supplements and Today's card                   (supplements/SupplementsPage.tsx and its parts, supplements/SupplementsCard.tsx, supplements/supplement-types.ts)
//   profile    More → Profile & targets                                (body/ProfilePage.tsx, energy/AdaptiveTdeeCard.tsx)
//   data       More → Data                                             (data/DataPage.tsx, data/OntImportCard.tsx, food-data/FoodDatabaseCard.tsx, food-data/FoodImport.tsx)
//   about      More → About                                            (settings/AboutPage.tsx)
//   history    History                                                 (history/HistoryPage.tsx, history/TrainingWeeks.tsx, history/ExerciseProgress.tsx, common/LineChart.tsx, energy/NutritionHistory.tsx, energy/NutritionCharts.tsx, body/WeightHistory.tsx, body/WaistHistory.tsx, energy/history-types.ts)
//   offline    sync status, offline messages                           (app/SyncStatus.tsx, offline/, common/api.ts, common/page-data.ts)
//   account    signing in, the account                                 (accounts/signin/, accounts/account.ts, accounts/AccountPage.tsx and its cards)
//   people     More → Users: an admin's people, invites, reset links   (accounts/UsersPage.tsx)
//   standalone what only the app without a server says                 (standalone/)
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
import { skills } from './skills.ts'
import { standalone } from './standalone.ts'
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
  skills,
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
  standalone,
}

export type Messages = typeof en
