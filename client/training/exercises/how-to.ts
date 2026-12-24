// The library's how-to texts, for an exercise's info (ExerciseInfo.tsx): one chunk per language, loaded when an info is
// first opened, so no page carries them. The service worker caches the chunks on install (sw-plugin.ts), so they open
// offline too; before it is installed they need a connection.
import { useEffect, useState } from 'react'
import { type Language, languageOf } from '../../../shared/locale.ts'
import type { HowTo } from '../../../shared/training/library/how-to.en.ts'
import { useLocale } from '../../i18n/index.ts'

/** Each language's texts (the tests put a failing one here). */
export const howToLoaders: Record<Language, () => Promise<HowTo>> = {
  en: async () => (await import('../../../shared/training/library/how-to.en.ts')).howTo,
  de: async () => (await import('../../../shared/training/library/how-to.de.ts')).howTo,
}

/** The texts in the language shown: undefined while they load, null when they can't be loaded (retry asks again). */
export function useHowTo() {
  const language = languageOf(useLocale())
  const [loaded, setLoaded] = useState<{ language: Language; texts: Record<string, string> | null }>()
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let current = true
    const show = (texts: HowTo | null) => current && setLoaded({ language, texts })
    howToLoaders[language]().then(show, () => show(null))
    return () => void (current = false)
  }, [language, attempt])
  return {
    texts: loaded?.language === language ? loaded.texts : undefined,
    retry() {
      setLoaded(undefined)
      setAttempt((n) => n + 1)
    },
  }
}
