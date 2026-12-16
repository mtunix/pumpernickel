import type { Messages } from '../en/index.ts'

export const records: Messages['records'] = {
  title: 'Rekorde & Meilensteine',
  description:
    'Bester Satz pro Übung: zuerst die schwerere Einstellung (Füße näher), dann das meiste Gewicht, dann die meisten Wiederholungen oder Sekunden. Meilensteine zählen mit.',
  noneYet: (unit) => `Noch keine Wiederholungen oder ${unit} notiert.`,
  listLabel: 'Persönliche Rekorde',
  since: (gain, date) => `${gain} seit ${date}`,
  percentOfBody: (percent) => `${percent} % KG`,
  showFewer: 'Weniger anzeigen',
  showAll: (n) => `Alle ${n} anzeigen`,
  milestones: 'Meilensteine',
  addMilestone: 'Meilenstein hinzufügen',
  milestonesEmpty:
    'Ein Maximum, dein erster Muscle-up, ein Boulder-Grad: trag es mit Datum ein. Sätze von vor der App zählen für die Rekorde oben.',
  rowLabel: (title, date) => `${title}, ${date}`,
  edit: (title) => `${title} bearbeiten`,
  delete: (title) => `${title} löschen`,
  deleteTitle: 'Diesen Meilenstein löschen?',
  deleteText: (title, value, date) => `${title}${value && `, ${value}`} am ${date}.`,
  keep: 'Behalten',
  form: {
    edit: 'Meilenstein bearbeiten',
    new: 'Neuer Meilenstein',
    exercise: 'Übung',
    noExercise: 'Keine Übung',
    seconds: 'Sekunden',
    reps: 'Wiederholungen',
    secondsUnit: 's',
    repsUnit: 'Wdh.',
    notePlaceholder: 'Notiz, z. B. Maximalversuch',
    whatPlaceholder: 'Was du erreicht hast, z. B. erster 7A-Boulder',
  },
}
