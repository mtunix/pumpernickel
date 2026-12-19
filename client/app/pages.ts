// The pages a start doesn't need: everything but Today and More (App) and the device's people (Switcher). Each is a
// chunk of its own, loaded when first opened, so the first load is the start page's code only. The service worker
// caches every chunk on install (sw-plugin.ts), so a page also opens offline, the first time too. Render them inside
// <Suspense fallback={null}>: nothing while the chunk loads, as a page shows nothing while its data loads.
import { lazy } from 'react'

export const TodayPage = lazy(() => import('../training/TodayPage.tsx').then((module) => ({ default: module.TodayPage }))) // Training
export const HistoryPage = lazy(() => import('../history/HistoryPage.tsx').then((module) => ({ default: module.HistoryPage })))
export const PlanPage = lazy(() => import('../training/plan/PlanPage.tsx').then((module) => ({ default: module.PlanPage })))
export const ExercisesPage = lazy(() => import('../training/exercises/ExercisesPage.tsx').then((module) => ({ default: module.ExercisesPage })))
export const FoodsPage = lazy(() => import('../diary/FoodsPage.tsx').then((module) => ({ default: module.FoodsPage })))
export const ProfilePage = lazy(() => import('../body/ProfilePage.tsx').then((module) => ({ default: module.ProfilePage })))
export const MealNamesCard = lazy(() => import('../diary/MealNamesCard.tsx').then((module) => ({ default: module.MealNamesCard })))
export const RemindersCard = lazy(() => import('../reminders/RemindersCard.tsx').then((module) => ({ default: module.RemindersCard })))
export const SupplementsPage = lazy(() => import('../supplements/SupplementsPage.tsx').then((module) => ({ default: module.SupplementsPage })))
export const DataPage = lazy(() => import('../data/DataPage.tsx').then((module) => ({ default: module.DataPage })))
export const SettingsPage = lazy(() => import('../settings/SettingsPage.tsx').then((module) => ({ default: module.SettingsPage })))
export const AboutPage = lazy(() => import('../settings/AboutPage.tsx').then((module) => ({ default: module.AboutPage })))
export const AccountPage = lazy(() => import('../accounts/AccountPage.tsx').then((module) => ({ default: module.AccountPage })))
export const UsersPage = lazy(() => import('../accounts/UsersPage.tsx').then((module) => ({ default: module.UsersPage })))
export const WelcomePage = lazy(() => import('../setup/WelcomePage.tsx').then((module) => ({ default: module.WelcomePage })))
export const SignInPage = lazy(() => import('../accounts/signin/SignInPage.tsx').then((module) => ({ default: module.SignInPage })))
export const SetupPage = lazy(() => import('../accounts/signin/SetupPage.tsx').then((module) => ({ default: module.SetupPage })))
export const LinkPage = lazy(() => import('../accounts/signin/LinkPage.tsx').then((module) => ({ default: module.LinkPage })))
export const InvitePage = lazy(() => import('../accounts/signin/InvitePage.tsx').then((module) => ({ default: module.InvitePage })))
export const ResetPage = lazy(() => import('../accounts/signin/ResetPage.tsx').then((module) => ({ default: module.ResetPage })))
