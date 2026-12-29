// Sets as shown and the next-step hint (training/sets.ts, training/progression.ts): used on Training, History, Records
// and Plan. Numbers come in already formatted (strings); counts as numbers where the plural needs them.

/** The library's next harder variation, where there is one: ", such as Archer push-up". */
const such = (name?: string) => (name ? `, such as ${name}` : '')

export const sets = {
  /** "1 set", "3 sets" (no plan) */
  done: (done: number) => `${done} ${done === 1 ? 'set' : 'sets'}`,
  /** "0 / 1 set", "2 / 5–6 sets": done of planned; max decides the plural. */
  ofPlanned: (done: number, planned: string, max: number) => `${done} / ${planned} ${max === 1 ? 'set' : 'sets'}`,
  /** After a list of reps (or a reps amount like "4 + 4"): "12, 10 reps", "4 + 4 reps". */
  repsUnit: 'reps',
  /** After seconds: "30, 25 s". */
  secondsUnit: 's',
  /** "12 reps" (reps within a held set, without its seconds): the plural by the count. */
  reps: (n: number) => `${n} ${n === 1 ? 'rep' : 'reps'}`,
  /** Reps within a held set: "12 in 45 s" (time already with its unit). */
  inTime: (reps: string, time: string) => `${reps} in ${time}`,
  /** Between the sets of a list: "12, 12, 10 × 25 kg"; mixed: when each set has its own weight ("8 × 20, 6 × 22.5 kg"). */
  separator: ', ',
  separatorMixed: ', ',
  /** Between the bands of a set: "Red + Blue". */
  bandsJoin: ' + ',
  /** A band of a set that is not (yet) known on this phone: "Band 9" (its id). */
  unknownBand: (id: number) => `Band ${id}`,
  /** What a set of an assisted exercise (its bands help) was done with when it had none: "5 × no band", "Use no band". */
  noBand: 'no band',
  /** The button that empties the kg (lb) of the next set. */
  noLoad: (unit: string) => `No ${unit}`,
  /** What a record gained: "+2 reps", "+5 s", "+1 easier rep". */
  gain: {
    reps: (n: number) => `+${n} ${n === 1 ? 'rep' : 'reps'}`,
    seconds: (n: number) => `+${n} s`,
    easierReps: (n: number) => `+${n} easier ${n === 1 ? 'rep' : 'reps'}`,
    easierSeconds: (n: number) => `+${n} easier s`,
  },
  /** The next-step hint (training/progression.ts); planned: "4–8 reps", "10 s"; load: "42.5 kg". */
  hint: {
    planned: (min: number, max: number, seconds: boolean) => `${min === max ? min : `${min}–${max}`} ${seconds ? 's' : max === 1 ? 'rep' : 'reps'}`,
    /** "8 reps", "45 s": the lowest set last time. */
    amount: (n: number, seconds: boolean) => `${n} ${seconds ? 's' : n === 1 ? 'rep' : 'reps'}`,
    harderSetting: (change: string, planned: string) => `Harder setting than last time (${change}): fewer reps are fine, aim for ${planned}.`,
    below: (planned: string, lowest: string, load: string | null, min: number) =>
      `Below ${planned} last time (${lowest}): stay${load === null ? '' : ` at ${load}`} until every set gets ${min}.`,
    repeat: (planned: string, rpe: number) => `Top of ${planned} reached, but it felt RPE ${rpe}: repeat it once more before going up.`,
    heavier: (planned: string, load: string) => `Every set reached ${planned} last time: go up to ${load}.`,
    /** Added to the next three: well above the plan ("12+ reps"). */
    far: (lowest: number, seconds: boolean) => ` (${lowest}+ ${seconds ? 's' : 'reps'}, well above the plan: or update the plan)`,
    /** setting: the next harder value ("50 cm"). */
    trySetting: (planned: string, setting: string, far: string) => `Every set reached ${planned} last time: make it harder, try ${setting}${far}.`,
    /** name: the setting's name ("Feet distance"); harder: which way is harder. */
    settingWay: (planned: string, name: string, harder: 'less' | 'more', far: string) =>
      `Every set reached ${planned} last time: make it harder (${name.toLowerCase()}: ${harder} is harder)${far}.`,
    settingBeyond: (planned: string, name: string, harder: 'less' | 'more', value: string, far: string) =>
      `Every set reached ${planned} last time: make it harder: ${name.toLowerCase()} ${harder === 'less' ? 'below' : 'above'} ${value}${far}.`,
    /** name, here and in the next ones: the harder variation, if the library knows one. */
    harderVariation: (planned: string, far: string, name?: string) =>
      `Every set reached ${planned} last time: add weight or a harder variation${such(name)}${far}.`,
    /** Bands, and no stronger combination of them than last time's. */
    strongestBands: (planned: string, far: string, name?: string) =>
      `Every set reached ${planned} last time with your strongest bands: try a harder variation${such(name)}${far}.`,
    /** Exercises with kg and bands: the kg to go up to or stay at, the bands as last time ("62.5 kg with the same bands"). */
    sameBands: (load: string) => `${load} with the same bands`,
    /** Assisted exercises (the bands help): the next weaker bands ("Red (7–16 kg)"), then none. */
    lessHelp: (planned: string, load: string) => `Every set reached ${planned} last time: less help, go down to ${load}.`,
    withoutBand: (planned: string) => `Every set reached ${planned} last time: less help, do it without a band.`,
    /** … and none last time already. */
    unassisted: (planned: string, far: string, name?: string) =>
      `Every set reached ${planned} last time without a band: try a harder variation${such(name)}${far}.`,
    /** A stall (4 sessions or more without progress): after hard ones a lighter week, how: the next three. What to do comes first: on a phone the hint is cut to one line. */
    lighterWeek: (sessions: number, how: string) => `Lighter week ${how}: no progress in ${sessions} sessions, and they were hard.`,
    lighterAt: (load: string) => `at ${load}`,
    withoutAdded: 'without added weight',
    /** Kg added to a body weight that isn't known, so no number. */
    lessAdded: 'with clearly less added weight',
    /** During the lighter week (load null: without added weight), then after it. */
    lighterStay: (load: string | null) => `Lighter week: stay ${load === null ? 'without added weight' : `at ${load}`}.`,
    backTo: (load: string) => `Last time was the lighter week: back to ${load}.`,
    tryVariation: (sessions: number, name?: string) => `Try a variation${such(name)}: no progress in ${sessions} sessions.`,
    /** A stall while losing weight, nothing lost (load as in below). */
    holding: (load: string | null, sessions: number) =>
      `Stay ${load === null ? 'there' : `at ${load}`}: held for ${sessions} sessions, the aim while you lose weight.`,
    /** A step of a skill followed (More → Skills). names: the next step, or two to choose from. */
    nextStep: (names: string) => `Ready for the next step: ${names}. You reached the target twice in a row.`,
    stepBack: (names: string) => `Maybe a step back: ${names}. The last two sessions were far from the target.`,
    or: 'or',
    targetOnce: 'Target reached: do that once more, then the next step is yours.',
    /** target: "15 s", above what is planned */
    upToTarget: (planned: string, target: string) => `Every set reached ${planned} last time: now go up to ${target}, the target of this step.`,
    /** amount: what is asked before the next step, more than this one's target */
    upToNext: (planned: string, amount: string) => `Every set reached ${planned} last time: now go up to ${amount} before the next step.`,
    /** With no next step due (it is planned already, say). target: "3 × 15 s" */
    atTarget: (target: string) => `This step’s target is ${target}: stay with it.`,
    targetLongAgo: 'You reached the target, but three weeks ago or more: see if you can still do it.',
    /** skill: "Pistol squat"; next: a skill or two that build on it, "Dragon squat" (empty: none does); more: there are others */
    goalReached: (skill: string, next: string, more: boolean) =>
      `Goal reached: ${skill}. ${next ? `Next${more ? ', for example' : ''}: ${next}.` : 'Keep it up.'}`,
    more: (planned: string, seconds: boolean) => `In ${planned}: aim for one more ${seconds ? 'second' : 'rep'} per set than last time.`,
  },
}
