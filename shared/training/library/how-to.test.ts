// The library's how-to texts. That every exercise has one in both languages is the type checker's (HowTo); here, what a
// text must say and how long it may be.
import { starterExercises } from '../starter/exercises.ts'
import { howTo as german } from './how-to.de.ts'
import { howTo as english } from './how-to.en.ts'

const texts: [string, Record<string, string>, { perSide: RegExp; seconds: RegExp }][] = [
  ['English', english, { perSide: /\b(Reps|Seconds) count per (leg|arm|hand|side)\./, seconds: /Seconds count/ }],
  ['German', german, { perSide: /\b(Wiederholungen|Sekunden) zählen pro (Bein|Arm|Hand|Seite)\./, seconds: /Sekunden zählen/ }],
]

describe.each(texts)('in %s', (_language, howTo, says) => {
  test('the exercises counted per side say so, in what they count, and no others', () => {
    const wrong = starterExercises.filter(({ id, perSide, measure }) => {
      const text = howTo[id]
      return says.perSide.test(text) !== !!perSide || (perSide && says.seconds.test(text) !== (measure === 'seconds'))
    })
    expect(wrong.map(({ id }) => id)).toEqual([])
  })

  test('each is two or three sentences, and a last one for per side, short enough to read between sets', () => {
    const wrong = starterExercises.filter(({ id }) => {
      const sentences = howTo[id]
        .replace(says.perSide, '')
        .split(/[.!?](?:\s|$)/)
        .filter((sentence) => sentence.trim())
      return sentences.length < 2 || sentences.length > 3 || howTo[id].length > 370
    })
    expect(wrong.map(({ id }) => id)).toEqual([])
  })
})
