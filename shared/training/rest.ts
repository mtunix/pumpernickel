// The rest timer's stored values: a person's setting (GET/PUT /api/settings) and an exercise's own rest
// (exercises.rest_seconds). When it runs and for how long is the client's (client/training/rest.ts).

/** Whether a rest counts down after a set, and how it ends: without a sound (it vibrates where the phone can) or with. */
export const restTimers = ['off', 'silent', 'sound'] as const
export type RestTimer = (typeof restTimers)[number]
export const defaultRestTimer: RestTimer = 'silent'

export const isRestTimer = (value: unknown): value is RestTimer => restTimers.includes(value as RestTimer)

/** How long a rest may be, in seconds: 5 s to 30 min (the table checks it too). */
export const restLimits = { min: 5, max: 1800 }

export const isRestSeconds = (value: unknown): value is number => Number.isInteger(value) && Number(value) >= restLimits.min && Number(value) <= restLimits.max
