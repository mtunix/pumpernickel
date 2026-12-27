// The training's tables: muscle groups, exercises, the plans (usual ones and holidays), their entries and the exercises
// a holiday keeps apart (plan.ts reads and writes them); the sets done, their details, skips, day notes and efforts
// (log.ts); milestones (records.ts); the setting changes (setting.ts); the bands (bands.ts); the gyms
// with their colours (gyms.ts); and the boulders climbed (climbs.ts). The …Tables lists say which of them the export holds (export.ts).
import { defineEntity, p } from '@mikro-orm/core'
import { DayType, FlagType, RealType } from '../platform/orm-types.ts'
import { owner } from '../platform/owner.ts'

/** A muscle group (Chest, Back & lats, …). */
export const MuscleGroup = defineEntity({
  name: 'MuscleGroup',
  tableName: 'muscle_groups',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'muscle_groups_name_unique', properties: ['userId', 'name'] }],
  checks: [{ name: 'muscle_groups_name_check', expression: "name <> ''" }],
})

/** An exercise: the groups it trains (ExerciseGroup), what Today asks per set, and how its sets count as activity. */
export const Exercise = defineEntity({
  name: 'Exercise',
  tableName: 'exercises',
  properties: {
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    measure: p.text().default('reps'), // what set_details.reps counts: 'reps' or 'seconds'
    archived: p.type(FlagType).default(0), // hidden from plan and pickers, history kept
    activityCode: p.text().nullable().default('02054'), // Compendium code its sets count as; NULL = not counted
    minutesPerSet: p.type(RealType).default(3), // incl. rest
    // What Today asks for per done set: just the count ('sets'), its reps (or seconds, see measure: 'amount'), or those
    // and the kg ('weighted'), the bands used ('bands') or both ('weighted_bands'); for bouldering what was climbed in the
    // session ('climbs': ClimbCount).
    track: p.text().default('sets'),
    // An easier variation each set ends with (pistols, then box pistols): its reps are noted per set too. NULL = none.
    easier: p.text().nullable(),
    // A held exercise that also counts reps in that time (side plank with hip dips): its sets note seconds and reps.
    countsReps: p.type(FlagType).default(0),
    // Its kg are added to body weight (weighted pull-ups, hangs, dips): sets also show as % of body weight.
    bodyweight: p.type(FlagType).default(0),
    ownEffort: p.type(FlagType).default(0), // its own effort (RPE) per day, apart from the rest of the day's training
    timer: p.text().nullable(), // the hang timer's settings as JSON (shared/training/rules.ts Timer); NULL = from the plan's reps
    setting: p.text().nullable(), // what makes it harder without kg, as JSON (shared/training/rules.ts Setting); NULL = none
    restSeconds: p.integer().nullable(), // the rest timer's length after a set; NULL = the plan's ("3 min rest"), else 2 min
    // With track 'bands': the bands help (band-assisted pull-ups), so less band is harder and none the hardest. 0: they
    // resist, the stronger the harder.
    assisted: p.type(FlagType).default(0),
    // The library exercise it is (shared/training/starter/exercises.ts, its id); NULL = the person's own. Several may be
    // the same one (a copy keeps it), and there is no foreign key: an id this version doesn't know counts as none.
    libraryId: p.text().nullable(),
    // All it needs, comma-separated ids (shared/training/starter/equipment.ts); NULL = not said, '' = needs none.
    equipment: p.text().nullable(),
    userId: owner, // the person's (owner.ts)
  },
  uniques: [{ name: 'exercises_name_unique', properties: ['userId', 'name'] }],
  checks: [
    { name: 'exercises_name_check', expression: "name <> ''" },
    { name: 'exercises_measure_check', expression: "measure IN ('reps', 'seconds')" },
    { name: 'exercises_minutes_per_set_check', expression: 'minutes_per_set >= 0' },
    { name: 'exercises_track_check', expression: "track IN ('sets', 'amount', 'weighted', 'bands', 'weighted_bands', 'climbs')" },
    { name: 'exercises_easier_check', expression: "easier <> ''" },
    { name: 'exercises_rest_seconds_check', expression: 'rest_seconds BETWEEN 5 AND 1800' }, // restLimits
  ],
})

/** Which muscle groups an exercise trains, and whether each is a primary one or only helps (secondary). */
export const ExerciseGroup = defineEntity({
  name: 'ExerciseGroup',
  tableName: 'exercise_groups',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    groupId: () => p.manyToOne(MuscleGroup).mapToPk().fieldName('group_id').primary().deleteRule('cascade').updateRule('no action'),
    secondary: p.type(FlagType).default(0), // it only helps; 0, as every link from before the column: it is done for it
  },
})

/**
 * A usual plan applies from startsOn until the day before the next usual plan starts; the first one also to the days
 * before it. A holiday's plan applies from startsOn to endsOn, both included, instead of the usual one (plan.ts).
 */
export const Plan = defineEntity({
  name: 'Plan',
  tableName: 'plans',
  properties: {
    id: p.integer().primary().autoincrement(),
    kind: p.text().default('usual'), // 'usual' (the plans over time) or 'holiday'
    startsOn: p.type(DayType), // YYYY-MM-DD
    endsOn: p.type(DayType).nullable(), // a holiday's last day (YYYY-MM-DD); NULL for a usual plan, which has no end stored
    note: p.text().default(''), // why it changed, optional
    equipment: p.text().nullable(), // what there is on a holiday, as exercises.equipment; NULL = your usual kit (the setting)
    userId: owner, // the person's (owner.ts)
  },
  // A holiday may start the day a usual plan starts. Two holidays never share a day: plan.ts refuses an overlap.
  uniques: [{ name: 'plans_starts_on_unique', properties: ['userId', 'kind', 'startsOn'] }],
  checks: [
    { name: 'plans_kind_check', expression: "kind IN ('usual', 'holiday')" },
    { name: 'plans_ends_on_check', expression: "(kind = 'holiday' AND ends_on IS NOT NULL) OR (kind <> 'holiday' AND ends_on IS NULL)" },
    { name: 'plans_range_check', expression: 'ends_on >= starts_on' },
    { name: 'plans_equipment_check', expression: "kind = 'holiday' OR equipment IS NULL" },
  ],
})

/** A plan repeats every week. sets and reps are free text such as "5–6" or "~10 min". */
export const PlanEntry = defineEntity({
  name: 'PlanEntry',
  tableName: 'plan_entries',
  properties: {
    id: p.integer().primary().autoincrement(),
    // Set for every entry (see ensurePlan); NULL only in databases from before plans, until their first start.
    planId: () => p.manyToOne(Plan).mapToPk().fieldName('plan_id').nullable().deleteRule('cascade').updateRule('no action'),
    weekday: p.integer(), // 1 = Monday
    position: p.integer().nullable(), // its place within the day (lowest first); entries from before it keep the order they were added in
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').deleteRule('cascade').updateRule('no action'),
    sets: p.text(),
    reps: p.text(),
    notes: p.text(),
    optional: p.type(FlagType),
    // Minutes the entry takes in all, as activity (a session's real length: bouldering 165 min on Thursday, 45 on
    // Tuesday). They count instead of the exercise's minutes per set: for the planned estimate of today, and for done
    // sets that day (minutes / the lower end of the sets, per set). NULL = sets × the exercise's minutes per set.
    minutes: p.type(RealType).nullable(),
    userId: owner, // the person's (owner.ts)
  },
  indexes: [
    { name: 'plan_entries_plan', properties: ['planId', 'weekday'] },
    { name: 'plan_entries_user', properties: ['userId'] },
  ],
  checks: [
    { name: 'plan_entries_weekday_check', expression: 'weekday BETWEEN 1 AND 7' },
    { name: 'plan_entries_minutes_check', expression: 'minutes > 0' },
  ],
})

/**
 * An exercise a holiday keeps apart from the usual progression, done differently there (dips without kg): its sessions
 * on the holiday's dates have a "Last time" of their own (plan.ts). Kept when the holiday's entries of it go (deleted,
 * archived), so the sessions logged stay apart; only a holiday's plan has rows (plan.ts checks).
 */
export const KeptApart = defineEntity({
  name: 'KeptApart',
  tableName: 'kept_apart',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    planId: () => p.manyToOne(Plan).mapToPk().fieldName('plan_id').primary().deleteRule('cascade').updateRule('no action'),
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
  },
})

export const planTables = ['muscle_groups', 'exercises', 'exercise_groups', 'plans', 'plan_entries', 'kept_apart']

/** The sets done of an exercise on a date. */
export const SetLog = defineEntity({
  name: 'SetLog',
  tableName: 'set_logs',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setsDone: p.integer(),
  },
})

/** Optional reps/weight (or bands) of single done sets. Removed with their day's log entry (SetLog). */
export const SetDetail = defineEntity({
  name: 'SetDetail',
  tableName: 'set_details',
  properties: {
    // [user id, date, exercise id]: the SetLog it belongs to (its columns user_id, date and exercise_id), the person's own.
    setLog: () => p.manyToOne(SetLog).mapToPk().fieldNames('user_id', 'date', 'exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    setNumber: p.integer().primary(), // 1 = first set of that exercise on that date
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    easierReps: p.integer().nullable(), // reps (or seconds) of the exercise's easier variation in that set
    timedReps: p.integer().nullable(), // reps done within the set's seconds (exercises that count them)
    bands: p.text().nullable(), // the bands used (bands.id), sorted, comma-separated: '3,3,5' is two of band 3 and band 5
    userId: owner, // the person's (owner.ts); the same column as setLog's first
  },
})

/** Planned exercises left out on purpose on one date; insteadId: the exercise done instead (a swap, swaps.ts). */
export const SkippedExercise = defineEntity({
  name: 'SkippedExercise',
  tableName: 'skipped_exercises',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(),
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    insteadId: () => p.manyToOne(Exercise).mapToPk().fieldName('instead_id').nullable().deleteRule('set null').updateRule('no action'),
  },
})

export const DayNote = defineEntity({
  name: 'DayNote',
  tableName: 'day_notes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    note: p.text(),
  },
})

/**
 * How hard a day's training felt (session RPE, 1–10): per exercise with its own effort (exercises.own_effort, e.g.
 * bouldering), and exercise id 0 for all the others together. No foreign key (0 is no exercise): exercises.ts
 * removes them with their exercise.
 */
export const DayEffort = defineEntity({
  name: 'DayEffort',
  tableName: 'day_efforts',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    date: p.type(DayType).primary(), // YYYY-MM-DD
    exerciseId: p.integer().primary(), // 0 = the exercises without an effort of their own
    rpe: p.integer(),
  },
  checks: [{ name: 'day_efforts_rpe_check', expression: 'rpe BETWEEN 1 AND 10' }],
})

export const logTables = ['set_logs', 'set_details', 'skipped_exercises', 'day_notes', 'day_efforts']

/** A milestone: a record set by hand or by a harder setting (levelUp), or a note not about one exercise. */
export const Milestone = defineEntity({
  name: 'Milestone',
  tableName: 'milestones',
  properties: {
    id: p.integer().primary().autoincrement(),
    date: p.type(DayType), // YYYY-MM-DD
    // NULL: not about one exercise, the note says what.
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').nullable().deleteRule('cascade').updateRule('no action'),
    reps: p.integer().nullable(), // or seconds, see exercises.measure
    weightKg: p.type(RealType).nullable(),
    note: p.text().default(''),
    levelUp: p.type(FlagType).default(0), // 1: made from a harder setting (training/setting.ts)
    userId: owner, // the person's (owner.ts)
  },
  indexes: [{ name: 'milestones_user', properties: ['userId'] }],
})

export const recordTables = ['milestones']

/** A change of an exercise's setting value (what makes it harder without kg): it applies from date until the next one. */
export const SettingChange = defineEntity({
  name: 'SettingChange',
  tableName: 'setting_changes',
  properties: {
    userId: () => owner().primary(), // the person's (owner.ts); first, so it leads the primary key
    exerciseId: () => p.manyToOne(Exercise).mapToPk().fieldName('exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    date: p.type(DayType).primary(), // YYYY-MM-DD: the value applies from here until the next change
    value: p.type(RealType),
  },
})

export const settingTables = ['setting_changes']

/**
 * A resistance band the person owns: what makes an exercise harder without kg plates. Its range is the kg printed on
 * it ("7–16 kg", the pull as it is stretched; one value printed: min = max). Archived instead of deleted, so the sets
 * done with it keep it. The rules of what it may hold: shared/training/bands.ts.
 */
export const Band = defineEntity({
  name: 'Band',
  tableName: 'bands',
  properties: {
    userId: () => owner(), // the person's (owner.ts); first, so it leads the unique key
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    colour: p.text(), // shared/training/bands.ts bandColours
    minKg: p.type(RealType),
    maxKg: p.type(RealType),
    owned: p.integer().default(1), // how many of it: 1–4
    archived: p.type(FlagType).default(0), // hidden from the pickers; the sets done with it keep it
  },
  uniques: [{ name: 'bands_name_unique', properties: ['userId', 'name'] }],
  checks: [
    { name: 'bands_name_check', expression: "trim(name) <> ''" },
    { name: 'bands_colour_check', expression: "colour IN ('yellow', 'orange', 'red', 'green', 'blue', 'purple', 'black', 'grey')" }, // bandColours
    { name: 'bands_min_kg_check', expression: 'min_kg > 0' },
    { name: 'bands_range_check', expression: 'min_kg <= max_kg' },
    { name: 'bands_max_kg_check', expression: 'max_kg <= 1000' }, // bandLimits.maxKg
    { name: 'bands_owned_check', expression: 'owned BETWEEN 1 AND 4' },
  ],
})

export const bandTables = ['bands']

/** A gym the person boulders in. Archived instead of deleted, as its colours are. */
export const Gym = defineEntity({
  name: 'Gym',
  tableName: 'gyms',
  properties: {
    userId: () => owner(), // the person's (owner.ts); first, so it leads the unique key
    id: p.integer().primary().autoincrement(),
    name: p.text(),
    archived: p.type(FlagType).default(0),
  },
  uniques: [{ name: 'gyms_name_unique', properties: ['userId', 'name'] }],
  checks: [{ name: 'gyms_name_check', expression: "trim(name) <> ''" }],
})

/**
 * A colour a gym marks its boulders with: its grade. Harder is a higher position, within one gym only. Archived instead
 * of deleted, so the boulders climbed keep it. No two of a gym have one name: isGym (shared/training/climbs.ts) checks
 * the whole list, which is always written at once (no unique key, so two can swap their names).
 */
export const GymColour = defineEntity({
  name: 'GymColour',
  tableName: 'gym_colours',
  properties: {
    userId: () => owner(), // the person's (owner.ts); first, so it leads the index
    id: p.integer().primary().autoincrement(),
    gymId: () => p.manyToOne(Gym).mapToPk().fieldName('gym_id').deleteRule('cascade').updateRule('no action'),
    name: p.text(),
    swatch: p.text(), // how it looks: shared/training/climbs.ts swatches
    position: p.integer(), // its place in the gym's list: 0 the easiest
    archived: p.type(FlagType).default(0), // no longer in the gym
  },
  indexes: [{ name: 'gym_colours_gym', properties: ['userId', 'gymId'] }],
  checks: [
    { name: 'gym_colours_name_check', expression: "trim(name) <> ''" },
    {
      name: 'gym_colours_swatch_check',
      expression: "swatch IN ('white', 'yellow', 'orange', 'red', 'pink', 'purple', 'blue', 'turquoise', 'green', 'brown', 'grey', 'black')", // swatches
    },
  ],
})

/**
 * The boulders of one colour climbed in a session (a SetLog; its one set is the whole session), removed with it. What a
 * row holds: shared/training/climbs.ts Climbs; one of nothing isn't kept.
 */
export const ClimbCount = defineEntity({
  name: 'ClimbCount',
  tableName: 'climbs',
  properties: {
    // [user id, date, exercise id]: the SetLog it belongs to, as a SetDetail's.
    setLog: () => p.manyToOne(SetLog).mapToPk().fieldNames('user_id', 'date', 'exercise_id').primary().deleteRule('cascade').updateRule('no action'),
    colourId: () => p.manyToOne(GymColour).mapToPk().fieldName('colour_id').primary().deleteRule('cascade').updateRule('no action'),
    flashes: p.integer(), // topped at the first try
    sends: p.integer(), // topped after more than one
    tries: p.integer(), // not topped
    userId: owner, // the person's (owner.ts); the same column as setLog's first
  },
  checks: [
    { name: 'climbs_flashes_check', expression: 'flashes BETWEEN 0 AND 99' }, // maxClimbs
    { name: 'climbs_sends_check', expression: 'sends BETWEEN 0 AND 99' },
    { name: 'climbs_tries_check', expression: 'tries BETWEEN 0 AND 99' },
  ],
})

export const climbTables = ['gyms', 'gym_colours', 'climbs']
