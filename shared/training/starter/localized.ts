// The starter content in the language now (shared/locale.ts): the names of the groups and exercises, the easier
// variations, and the starter plans' names, descriptions, day names and notes. English is the data itself (groups.ts,
// exercises.ts, templates.ts); other languages translate it by the English text (de.ts). Used by addStarter (in the
// language of the request, so a German setup adds German rows; they are ordinary data afterwards and never translated
// again) and by the client (the setup's plan cards, Add from library, the standard groups).
import { currentLocale, type Language, languageOf } from '../../locale.ts'
import { de } from './de.ts'
import type { StarterEasierName, StarterExercise, StarterExerciseId, StarterExerciseName } from './exercises.ts'
import { starterExercises } from './exercises.ts'
import type { StarterGroup } from './groups.ts'
import { starterGroups } from './groups.ts'
import { starterTemplates, type StarterReps, type StarterTemplate, type StarterTemplateText } from './templates.ts'

/** A library exercise with its groups named in the language now; its other names are also the English ones. */
export type LocalStarterExercise = Omit<StarterExercise, 'primary' | 'secondary'> & { primary: string[]; secondary: string[] }

export type LocalStarter = {
  groups: string[] // the 12 standard groups, in order
  exercises: LocalStarterExercise[] // the library, in order
  templates: StarterTemplate[] // entries name the exercises as in `exercises`
}

/** A translation of the starter content, by the English text (tsc checks that every text has one). */
export type StarterTranslation = {
  groups: Record<StarterGroup, string>
  exercises: Record<StarterExerciseName, string>
  /** Other names of an exercise in the language, by its id; most have none. */
  aliases: Partial<Record<StarterExerciseId, string[]>>
  easier: Record<StarterEasierName, string>
  /** The templates' names and descriptions, the days' names and the entries' notes. */
  texts: Record<StarterTemplateText, string>
  /** Reps with words in them ("10 s, 3 min rest"); the others ("8–12", "30–45 s") stay as they are. */
  reps: Partial<Record<StarterReps, string>>
}

const english: LocalStarter = { groups: [...starterGroups], exercises: starterExercises, templates: starterTemplates }

const translations: Partial<Record<Language, StarterTranslation>> = { de }

/** The English content translated (the texts are looked up by their English, which tsc knows to be complete). */
function translated(translation: StarterTranslation): LocalStarter {
  const lookup = (map: Record<string, string>) => (text: string) => map[text] ?? text
  const group = lookup(translation.groups)
  const exercise = lookup(translation.exercises)
  const easier = lookup(translation.easier)
  const aliases = translation.aliases as Record<string, string[] | undefined>
  const text = lookup(translation.texts)
  const reps = lookup(translation.reps as Record<string, string>)
  return {
    groups: starterGroups.map(group),
    exercises: starterExercises.map((e) => ({
      ...e,
      name: exercise(e.name),
      aliases: [...(aliases[e.id] ?? []), e.name, ...(e.aliases ?? [])],
      primary: e.primary.map(group),
      secondary: e.secondary.map(group),
      ...(e.easier && { easier: easier(e.easier) }),
    })),
    templates: starterTemplates.map((template) => ({
      ...template,
      name: text(template.name),
      description: text(template.description),
      days: template.days.map((day) => ({
        ...day,
        name: text(day.name),
        entries: day.entries.map((entry) => ({
          ...entry,
          exercise: exercise(entry.exercise),
          reps: reps(entry.reps),
          ...(entry.notes && { notes: text(entry.notes) }),
        })),
      })),
    })),
  }
}

const cache = new Map<Language, LocalStarter>()

/** The starter content in the language now (shared: read it, don't change it). */
export const localStarter = () => starterIn(languageOf(currentLocale()))

/** The starter content in every language, English first. */
export const everyStarter = () => [english, ...(Object.keys(translations) as Language[]).map(starterIn)]

const names = new Intl.Collator('en', { sensitivity: 'base' }) // any case, with or without accents

/** The place of the standard group (groups.ts) of this name in any of the app's languages; -1 for one of your own. */
export const standardGroup = (name: string) => Math.max(...everyStarter().map(({ groups }) => groups.findIndex((group) => names.compare(group, name) === 0)))

function starterIn(language: Language): LocalStarter {
  const translation = translations[language]
  if (!translation) return english
  if (!cache.has(language)) cache.set(language, translated(translation))
  return cache.get(language)!
}
