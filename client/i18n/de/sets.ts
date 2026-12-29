import type { Messages } from '../en/index.ts'

const unit = (seconds: boolean) => (seconds ? 's' : 'Wdh.')
const reached = (planned: string) => `Letztes Mal hat jeder Satz ${planned} geschafft: mach es schwerer`

const such = (name?: string) => (name ? `, etwa ${name}` : '')

export const sets: Messages['sets'] = {
  done: (done) => `${done} ${done === 1 ? 'Satz' : 'Sätze'}`,
  ofPlanned: (done, planned, max) => `${done} / ${planned} ${max === 1 ? 'Satz' : 'Sätze'}`,
  repsUnit: 'Wdh.',
  secondsUnit: 's',
  reps: (n) => `${n} Wdh.`,
  inTime: (reps, time) => `${reps} in ${time}`,
  separator: ', ',
  // with a decimal comma in the weights ("8 × 22,5; 6 × 20 kg")
  separatorMixed: '; ',
  bandsJoin: ' + ',
  unknownBand: (id) => `Band ${id}`,
  noBand: 'kein Band',
  noLoad: (unit) => `Ohne ${unit}`,
  gain: {
    reps: (n) => `+${n} Wdh.`,
    seconds: (n) => `+${n} s`,
    easierReps: (n) => `+${n} leichtere Wdh.`,
    easierSeconds: (n) => `+${n} s leichter`,
  },
  hint: {
    planned: (min, max, seconds) => `${min === max ? min : `${min}–${max}`} ${unit(seconds)}`,
    amount: (n, seconds) => `${n} ${unit(seconds)}`,
    harderSetting: (change, planned) => `Schwerere Einstellung als letztes Mal (${change}): weniger Wiederholungen sind okay, Ziel: ${planned}.`,
    below: (planned, lowest, load, min) =>
      `Letztes Mal unter ${planned} (${lowest}): bleib${load === null ? '' : ` bei ${load}`}, bis jeder Satz ${min} schafft.`,
    repeat: (planned, rpe) => `Obergrenze von ${planned} erreicht, aber es fühlte sich wie RPE ${rpe} an: wiederhole es noch einmal, bevor du steigerst.`,
    heavier: (planned, load) => `Letztes Mal hat jeder Satz ${planned} geschafft: steigere auf ${load}.`,
    far: (lowest, seconds) => ` (${lowest}+ ${unit(seconds)}, weit über dem Plan: oder passe den Plan an)`,
    trySetting: (planned, setting, far) => `${reached(planned)}, versuch ${setting}${far}.`,
    settingWay: (planned, name, harder, far) => `${reached(planned)} (${name}: ${harder === 'less' ? 'weniger' : 'mehr'} ist schwerer)${far}.`,
    settingBeyond: (planned, name, harder, value, far) => `${reached(planned)}: ${name} ${harder === 'less' ? 'unter' : 'über'} ${value}${far}.`,
    harderVariation: (planned, far, name) => `Letztes Mal hat jeder Satz ${planned} geschafft: mehr Gewicht oder eine schwerere Variante${such(name)}${far}.`,
    strongestBands: (planned, far, name) =>
      `Letztes Mal hat jeder Satz ${planned} mit deinen stärksten Bändern geschafft: probiere eine schwerere Variante${such(name)}${far}.`,
    sameBands: (load) => `${load} mit denselben Bändern`,
    lessHelp: (planned, load) => `Letztes Mal hat jeder Satz ${planned} geschafft: weniger Hilfe, geh runter auf ${load}.`,
    withoutBand: (planned) => `Letztes Mal hat jeder Satz ${planned} geschafft: weniger Hilfe, mach es ohne Band.`,
    unassisted: (planned, far, name) => `Letztes Mal hat jeder Satz ${planned} ohne Band geschafft: probiere eine schwerere Variante${such(name)}${far}.`,
    lighterWeek: (sessions, how) => `Leichtere Woche ${how}: kein Fortschritt in ${sessions} Trainings, und sie waren hart.`,
    lighterAt: (load) => `mit ${load}`,
    withoutAdded: 'ohne Zusatzgewicht',
    lessAdded: 'mit deutlich weniger Zusatzgewicht',
    lighterStay: (load) => `Leichtere Woche: ${load === null ? 'weiter ohne Zusatzgewicht' : `bleib bei ${load}`}.`,
    backTo: (load) => `Letztes Mal war die leichtere Woche: zurück auf ${load}.`,
    tryVariation: (sessions, name) => `Probiere eine Variante${such(name)}: kein Fortschritt in ${sessions} Trainings.`,
    holding: (load, sessions) => `Bleib ${load === null ? 'dabei' : `bei ${load}`}: seit ${sessions} Trainings gehalten, beim Abnehmen das Ziel.`,
    nextStep: (names) => `Bereit für den nächsten Schritt: ${names}. Du hast den Zielwert zweimal hintereinander erreicht.`,
    stepBack: (names) => `Vielleicht besser einen Schritt zurück: ${names}. Die letzten zwei Trainings waren weit vom Zielwert entfernt.`,
    or: 'oder',
    targetOnce: 'Zielwert erreicht: Schaff das noch einmal, dann ist der nächste Schritt dran.',
    upToTarget: (planned, target) => `Letztes Mal hat jeder Satz ${planned} geschafft: steigere dich auf ${target}, den Zielwert dieses Schritts.`,
    upToNext: (planned, amount) => `Letztes Mal hat jeder Satz ${planned} geschafft: steigere dich vor dem nächsten Schritt noch auf ${amount}.`,
    atTarget: (target) => `Der Zielwert dieses Schritts ist ${target}: Bleib dabei.`,
    targetLongAgo: 'Du hast den Zielwert erreicht, aber vor drei Wochen oder mehr: Schau, ob es noch klappt.',
    goalReached: (skill, next, more) => `Ziel erreicht: ${skill}. ${next ? `Als Nächstes${more ? ' zum Beispiel' : ''}: ${next}.` : 'Bleib dran.'}`,
    more: (planned, seconds) => `Bei ${planned}: versuch pro Satz eine ${seconds ? 'Sekunde' : 'Wiederholung'} mehr als letztes Mal.`,
  },
}
