// The starter content in the language now (locale.ts): the names of the groups and exercises, the easier variations,
// and the starter plans' names, descriptions, day names and notes. English is the data itself (groups.ts,
// exercises.ts, templates.ts); other languages translate it by the English text. Used by addStarter (in the language
// of the request, so a German setup adds German rows; they are ordinary data afterwards and never translated again)
// and by the client (the setup's plan cards, Add from library, the standard groups).
import type { StarterExercise } from './exercises.ts'
import { starterExercises } from './exercises.ts'
import { starterGroups } from './groups.ts'
import { starterTemplates, type StarterTemplate } from './templates.ts'

/** A library exercise with its groups named in the language now. */
export type LocalStarterExercise = Omit<StarterExercise, 'groups'> & { groups: string[] }

export type LocalStarter = {
  groups: string[] // the 12 standard groups, in order
  exercises: LocalStarterExercise[] // the library, in order
  templates: StarterTemplate[] // entries name the exercises as in `exercises`
}

/** The starter content in the language now. (So far English only; translations: see TODO.) */
export function localStarter(): LocalStarter {
  return { groups: [...starterGroups], exercises: starterExercises, templates: starterTemplates }
}
