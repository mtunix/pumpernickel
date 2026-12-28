// Opening a skill's page from anywhere: the list of skills, or an exercise that is a step of it.
import { navigate } from '../../app/router.ts'

export function openSkill(id: string) {
  navigate({ tab: 'more', page: 'skills', skill: id })
  window.scrollTo?.({ top: 0 }) // (the page it is opened from may be scrolled down)
}
