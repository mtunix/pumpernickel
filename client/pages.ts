// The pages a start doesn't need: everything but Today and More (App) and the device's people (Switcher). Each is a
// chunk of its own, loaded when first opened, so the first load is the start page's code only. The service worker
// caches every chunk on install (sw-plugin.ts), so a page also opens offline, the first time too. Render them inside
// <Suspense fallback={null}>: nothing while the chunk loads, as a page shows nothing while its data loads.
import { lazy } from 'react'

export const TodayPage = lazy(() => import('./TodayPage.tsx').then((module) => ({ default: module.TodayPage }))) // Training
export const HistoryPage = lazy(() => import('./HistoryPage.tsx').then((module) => ({ default: module.HistoryPage })))
export const PlanPage = lazy(() => import('./PlanPage.tsx').then((module) => ({ default: module.PlanPage })))
export const ExercisesPage = lazy(() => import('./ExercisesPage.tsx').then((module) => ({ default: module.ExercisesPage })))
export const FoodsPage = lazy(() => import('./FoodsPage.tsx').then((module) => ({ default: module.FoodsPage })))
export const ProfilePage = lazy(() => import('./ProfilePage.tsx').then((module) => ({ default: module.ProfilePage })))
export const MealNamesCard = lazy(() => import('./MealNamesCard.tsx').then((module) => ({ default: module.MealNamesCard })))
export const RemindersCard = lazy(() => import('./RemindersCard.tsx').then((module) => ({ default: module.RemindersCard })))
export const SupplementsPage = lazy(() => import('./SupplementsPage.tsx').then((module) => ({ default: module.SupplementsPage })))
export const DataPage = lazy(() => import('./DataPage.tsx').then((module) => ({ default: module.DataPage })))
export const SettingsPage = lazy(() => import('./SettingsPage.tsx').then((module) => ({ default: module.SettingsPage })))
export const AboutPage = lazy(() => import('./AboutPage.tsx').then((module) => ({ default: module.AboutPage })))
export const AccountPage = lazy(() => import('./AccountPage.tsx').then((module) => ({ default: module.AccountPage })))
export const UsersPage = lazy(() => import('./UsersPage.tsx').then((module) => ({ default: module.UsersPage })))
export const WelcomePage = lazy(() => import('./setup/WelcomePage.tsx').then((module) => ({ default: module.WelcomePage })))
export const SignInPage = lazy(() => import('./signin/SignInPage.tsx').then((module) => ({ default: module.SignInPage })))
export const SetupPage = lazy(() => import('./signin/SetupPage.tsx').then((module) => ({ default: module.SetupPage })))
export const LinkPage = lazy(() => import('./signin/LinkPage.tsx').then((module) => ({ default: module.LinkPage })))
export const InvitePage = lazy(() => import('./signin/InvitePage.tsx').then((module) => ({ default: module.InvitePage })))
export const ResetPage = lazy(() => import('./signin/ResetPage.tsx').then((module) => ({ default: module.ResetPage })))
