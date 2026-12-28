// The app's texts in German (de-DE): the same shape as en/ (typed as Messages, so tsc fails when a text is missing).
// Style: informal "du", short and plain like the English; imperatives as "Tippe …", "Gib … ein". Units stay symbols
// (kg, lb, g, ml, oz, kcal). Not translated: food names from the databases, Compendium activity descriptions, what
// the user typed, the app's name.
//
// Glossary (the same terms everywhere, also in shared/i18n/de.ts and shared/training/starter/de.ts):
//   Today / Training / History / More     Heute / Training / Verlauf / Mehr
//   set, sets / rep, reps                 Satz, Sätze / Wiederholung, Wiederholungen (Wdh. where space is tight)
//   weight (on a set) / body weight       Gewicht / Körpergewicht
//   muscle group / exercise / plan        Muskelgruppe / Übung / Trainingsplan (Plan where it is clear)
//   holiday / kept apart / done differently   Urlaub / getrennt geführt / hier anders ausgeführt
//   skill / step / target                 Skill (der) / Schritt / Ziel
//   rest / rest day                       Pause / Ruhetag
//   easier variation / hold               leichtere Variante / Halten
//   (resistance) band, bands              (Widerstands-)Band, Bänder
//   gym (bouldering) / boulder           Halle / Boulder
//   effort (RPE)                          Anstrengung (RPE)
//   record / New best / milestone         Rekord / Neue Bestleistung / Meilenstein
//   Up next / Later today                 Als Nächstes / Später heute
//   weekly zone (8–12 sets)               Zielbereich
//   kcal, calories                        kcal, Kalorien
//   protein / carbs / fat                 Eiweiß / Kohlenhydrate / Fett (letters E / K / F)
//   saturated fat / sugar / fibre / salt  gesättigte Fettsäuren / Zucker / Ballaststoffe / Salz
//   meal / Breakfast / Lunch / Dinner / Snacks   Mahlzeit / Frühstück / Mittagessen / Abendessen / Snacks
//   food / your foods / product           Lebensmittel / deine Lebensmittel / Produkt
//   generic foods                         allgemeine Lebensmittel
//   amount / portion / entry / diary      Menge / Portion / Eintrag / Tagebuch
//   recipe / combo / quick add            Rezept / Kombi / Schnelleintrag
//   food database / food country          Lebensmitteldatenbank / Lebensmittel-Land
//   BMR / TDEE / PAL                      Grundumsatz / Gesamtumsatz / PAL
//   base (kcal before the goal)           Basis
//   target / goal                         Ziel (kcal target: Kalorienziel)
//   deficit / surplus                     Defizit / Überschuss
//   cut / maintain / gain                 Abnehmen / Halten / Zunehmen
//   weigh-in / 7-day average / trend      Wiegen / 7-Tage-Schnitt / Trend
//   weekly check-in                       Wochen-Check-in
//   waist / neck / height                 Taille / Hals / Größe
//   activity                              Aktivität
//   supplement / dose / creatine          Supplement / Dosis / Kreatin
//   reminder                              Erinnerung
//   settings / units / metric, imperial   Einstellungen / Einheiten / Metrisch, Imperial
//   Save / Cancel / Delete / Add / Edit   Speichern / Abbrechen / Löschen / Hinzufügen / Bearbeiten
//   Done / Back / Next / Skip / Try again Fertig / Zurück / Weiter / Überspringen / Nochmal versuchen
//   Archive / Archived / Active           Archivieren / Archiviert / Aktiv
//   offline / sync / waiting to be sent   offline / synchronisieren / wartet aufs Senden
//   setup / Welcome                       Einrichtung / Willkommen
//   sign in / sign out / signed in        anmelden / abmelden / angemeldet
//   username / password / account        Benutzername / Passwort / Konto
//   admin / member / invite / reset link  Admin / Mitglied / Einladung / Link zum Zurücksetzen
//   disabled / deleted / Users (More)    gesperrt / gelöscht / Personen
import type { Messages } from '../en/index.ts'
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

export const de: Messages = {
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
