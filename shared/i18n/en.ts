// The server's messages in English (en-GB and en-US): the source of truth for their shape (de.ts must match it).
// Plain strings, or small functions for numbers and names. Grouped by the module that uses them (the file names in
// the comments are under server/).
//
// Not here (they stay English): messages about the shape of a request that only a broken client can cause, which
// name API fields, query parameters or wire formats ("done can only be true.", "Send ?from= and ?to= (YYYY-MM-DD).",
// "The date must be YYYY-MM-DD.", "Times are HH:MM, e.g. 10:00."); log lines; the food import's own technical errors
// (download, file layout); SQLite's messages other than a taken name.

export const en = {
  units: {
    /** "20 and 400 kg": the two limits of a range in a message ("between … and …"). */
    and: 'and',
    /** "kg/week" */
    perWeek: (unit: string) => `${unit}/week`,
  },

  /** platform/refusals.ts: a UNIQUE constraint broken by a name typed. */
  nameTaken: 'This name is already taken.',
  /** platform/refusals.ts: the other constraints; the field as the API names it, where it is known. */
  refused: {
    reference: 'Something this refers to does not exist (any more).',
    missing: (field?: string) => (field ? `"${field}" is missing.` : 'A value is missing.'),
    notAllowed: (field?: string) => (field ? `The value of "${field}" is not allowed.` : 'A value is not allowed.'),
  },
  /** platform/errors.ts: a request no route answered, or that failed. */
  errors: {
    unreadable: 'This request could not be read.',
    tooLarge: 'This is too large to be saved.',
    /** json-body.ts */
    nul: "A text here has a character that can't be saved (NUL, U+0000).",
    noSuchRoute: 'The server has no such address.',
    fault: 'Something went wrong on the server. Its log says more.',
    /** The same in the app without a server (standalone/), where a change that failed is undone. */
    faultOnDevice: 'Something went wrong in the app. Nothing was changed. Try again, or reload the page.',
    /** There, when the browser's file can't be written. */
    noRoomOnDevice:
      'This was not saved: there seems to be no room left on this device. Free up some space, then enter it again. What was saved before is still there.',
  },
  /** idempotency.ts: the same change sent again while the first is still running. */
  stillSaving: 'This change is still being saved.',
  /** auth/guards.ts requireAdmin: a change of the whole instance (the food country, the food import) by a member. */
  adminOnly: 'Only an admin can change this, as it is the same for everyone here.',
  /** rate-limit.ts: a client over a rate limit (HTTP 429); minutes until it may try again, at least 1. */
  tooManyRequests: (minutes: number) => (minutes <= 1 ? 'Too many requests. Try again in a minute.' : `Too many requests. Try again in ${minutes} minutes.`),

  /** server/auth/: signing in and out, the account, the setup and sign-in links. */
  auth: {
    /** 401: a request of someone's data without a signed-in person (or their session ended). */
    signIn: 'Please sign in.',
    /** 401: the app asked for one person's data, but someone else is signed in on the device now (another tab). */
    otherPerson: 'Someone else is signed in on this device now.',
    /** 401: an API token that is no token of ours, revoked, expired, or its person's account disabled or deleted. */
    token: 'This API token is not valid: it is wrong, revoked or expired.',
    /** 403: a route an API token may not reach (not on its allowlist: api-tokens.ts). */
    tokenScope: "An API token can't do this: use the app for it.",
    /** 403: a change (not GET or HEAD) with an API token that may only read. */
    tokenReadOnly: 'This API token can only read.',
    /** 404: GET /api/me/token of a request without an API token (a session's). */
    noToken: 'This request was not made with an API token.',
    /** POST /api/me/tokens: a name that isn't 1 to max characters (trimmed). */
    tokenName: (max: number) => `Enter a name for the API token, at most ${max} characters.`,
    /** POST /api/me/tokens: an end at or before now. */
    tokenEndPast: 'The end of an API token must be in the future.',
    /** POST /api/me/tokens: the person has max API tokens already. */
    apiTokensTooMany: (max: number) => `You have ${max} API tokens already: revoke one first.`,
    /** DELETE /api/me/tokens/:id with an id that isn't one of the person's API tokens. */
    noSuchToken: 'There is no such API token.',
    /** A wrong username or password: the same answer whether the name exists or not. */
    wrongLogin: 'Wrong username or password.',
    /** Too many failed sign-ins from this address or for this name (HTTP 429); minutes until it may try again. */
    tooManySignIns: (minutes: number) =>
      minutes <= 1 ? 'Too many failed sign-ins. Try again in a minute.' : `Too many failed sign-ins. Try again in ${minutes} minutes.`,
    /** POST /api/auth/login with PASSWORD_LOGIN=false. */
    passwordOff: 'Signing in with a password is switched off on this server.',
    /** A sign-in route with AUTH=none. */
    off: 'Nobody signs in on this server: it is open to everyone who can reach it (AUTH=none).',
    /** A route of signing in or out (password, links, sessions) with AUTH=header: the proxy in front does that. */
    proxy: 'The proxy in front of this server signs you in and out (AUTH=header).',
    /** A route of signing in with an OpenID Connect provider where none is set up (OIDC_*). */
    oidcOff: 'Signing in with an OpenID Connect provider is not set up on this server.',
    /** The provider's discovery document could not be fetched (yet): the button is hidden until it can. */
    oidcUnavailable: (name: string) => `${name} can't be reached right now. Try again in a while.`,
    /** DELETE /api/auth/identities/:id with an id that isn't one of the person's linked logins. */
    noSuchIdentity: 'There is no such linked login.',
    /** Unlinking (or removing) the person's last way to sign in. */
    lastWayIn: "This is your last way to sign in: add another one first (a password, a passkey or a linked login). A person can't remove their last way in.",
    /** A passkey route where passkeys are off (PASSKEYS=false, or PUBLIC_URL not https). */
    passkeysOff: 'Passkeys are not switched on on this server.',
    /** Adding a passkey or linking a login without a recent sign-in, for someone without a password: sign in again first. */
    reauth: 'Sign in again first: you signed in more than 15 minutes ago, or the app was switched to you since.',
    /** Adding a passkey to someone who has max already. */
    passkeysTooMany: (max: number) => `You have ${max} passkeys already: remove one first.`,
    /** A passkey's answer without its flow (no cookie, a changed or ended one, or one used before). */
    passkeyFlow: 'That took too long, or was sent twice. Try again.',
    /** A passkey's answer that doesn't check out (signature, origin, user verification, counter). */
    passkeyFailed: "The passkey couldn't be checked. Try again.",
    /** Signing in with a passkey that no account here has (for this address). */
    passkeyUnknown: "This passkey isn't known here. Sign in another way, then add it in More → Account.",
    /** Adding a passkey, but by the time it was made someone else was signed in on the device (or nobody). */
    passkeySignedOut: 'Someone else is signed in on this device now (or nobody): the passkey was not added.',
    /** A passkey that is someone's already (its credential id). */
    passkeyTaken: 'This passkey is added already.',
    /** A passkey route with an id that isn't one of the person's passkeys. */
    noSuchPasskey: 'There is no such passkey.',
    passkeyName: (max: number) => `Enter a name for the passkey, at most ${max} characters.`,
    /** The account switcher: switching to someone who isn't signed in on this device (any more). */
    switchSignedOut: "They aren't signed in on this device any more. Sign in again.",
    /** The account switcher: switching to someone with a PIN, without one. */
    pinNeeded: 'Enter the PIN.',
    /** The account switcher: a wrong PIN; tries left before they are signed out on this device. */
    wrongPin: (left: number) => (left === 1 ? 'Wrong PIN. One try left.' : `Wrong PIN. ${left} tries left.`),
    /** The account switcher: five tries were sent at once and are still being checked; this one wasn't. */
    pinWait: 'The PINs sent before are still being checked. Try again in a moment.',
    /** The account switcher: the last wrong PIN; their session on this device has ended. */
    pinLocked: (tries: number) => `Signed out on this device after ${tries} wrong PINs: sign in again.`,
    /** Setting a PIN that isn't 4 to 6 digits. */
    pinFormat: 'A PIN is 4 to 6 digits.',
    /** Changing the password: the current one given is wrong. */
    wrongCurrent: 'The current password is wrong.',
    passwordShort: (min: number) => `The password must be at least ${min} characters long.`,
    passwordLong: (max: number) => `The password can be at most ${max} characters long.`,
    usernameLength: (max: number) => `The username must be 1 to ${max} characters long.`,
    usernameCharacters: "The username can have only the letters a–z, digits, '.', '_' and '-' (no spaces).",
    displayName: (max: number) => `Enter a name to show, at most ${max} characters.`,
    /** A setup or sign-in link that is no link, was used, or ran out. */
    linkUnknown: 'This link is not valid. Check that it was copied whole.',
    linkUsed: 'This link has been used already. Each link works once.',
    linkExpired: 'This link has expired. Ask for a new one.',
    /** The admin's setup once an admin can sign in. */
    setupClosed: 'The setup is done. Sign in instead.',
    /** DELETE /api/auth/sessions/:id with an id that isn't one of the person's sessions. */
    noSuchSession: 'There is no such session.',
    /** The setup or an invite: someone else has the username already. */
    usernameTaken: 'This username is taken already. Pick another one.',
    /** Signing in with the right password to an account an admin disabled (said only after a right password). */
    disabled: 'This account is disabled. Ask your admin.',
    /** As disabled, for a deleted account (removed 30 days after it was deleted). */
    deleted: 'This account has been deleted: it is removed 30 days after that. Ask your admin if you want it back.',
  },

  /** auth/people.ts: the admin's management of people (More → Users). */
  people: {
    /** 403: a member asked for a route of the people's management. */
    adminOnly: 'Only an admin can manage the people here.',
    noSuchPerson: 'There is no such person.',
    noSuchInvite: 'There is no such invite: it was used or withdrawn, or it has expired.',
    note: (max: number) => `The note can be at most ${max} characters long.`,
    /** A change that would leave no admin who can sign in. */
    lastAdmin: 'Then nobody could sign in as an admin. Make someone else an admin first.',
    /** An admin disabling or deleting their own account in the list of people. */
    notYourself: 'Not your own account here: you delete it under More → Account.',
    /** A reset link for a disabled (or deleted) person. */
    disabledNoLink: 'This account is disabled: enable it first.',
    /** Enabling a deleted person: undoing the delete does that. */
    deletedRestore: 'This account is deleted: undo the delete instead.',
    /** Undoing the delete of someone not deleted. */
    notDeleted: 'This account is not deleted.',
    /** AUTH=header: a role changed in the app (AUTH_ADMINS decides, at each request). */
    proxyRoles: 'Who is an admin is set by AUTH_ADMINS on this server (AUTH=header), not here.',
    /** AUTH=header: an invite or a reset link (the proxy lets people in; there are no passwords). */
    proxyLinks: 'The proxy in front of this server lets people in (AUTH=header): there are no invites or reset links.',
  },

  body: {
    /** heightCm, pal, ratePct, fixedKcal, activityShare: limits already formatted. */
    height: (limits: string) => `The height must be between ${limits}.`,
    /** birthDate after validFrom. */
    birthDate: "The birth date can't be after the date the settings apply from.",
    pal: (min: string, max: string) => `The activity level (PAL) must be between ${min} and ${max}.`,
    pace: (min: string, max: string) => `The pace must be between ${min} and ${max} % body weight per week.`,
    deficit: (min: string, max: string) => `The deficit or surplus must be between ${min} and ${max} kcal a day.`,
    activityShare: (min: string, max: string) => `The activity kcal added must be between ${min} and ${max} %.`,
    perKg: "Protein and fat per kg can't be less than 0.",
    macrosSum: 'Protein, carbs and fat must add up to 100 %.',
    goalWeight: (limits: string) => `The goal weight must be between ${limits}, or empty.`,
    weight: (limits: string) => `Enter a weight between ${limits}.`,
  },

  waist: {
    /** The unit in "Enter the waist in …" for imperial ("in in" would read oddly). */
    inches: 'inches',
    waist: (unit: string, limits: string) => `Enter the waist in ${unit} (${limits}).`,
    neck: (unit: string, limits: string) => `Enter the neck in ${unit} (${limits}), or leave it empty.`,
  },

  adaptive: {
    profileFirst: 'Set up your profile first.',
    noEstimate: 'There is no estimate yet.',
  },

  activities: {
    unknown: 'Unknown activity.',
    minutes: 'Enter the minutes.',
    weightFirst: 'Enter your weight first: activity kcal depend on it.',
    minutesPerSet: 'Enter the minutes per set.',
  },

  nutritionHistory: {
    atMostAYear: 'At most a year at a time.',
  },

  supplements: {
    enterName: 'Enter a name.',
    nameTooLong: 'The name can be at most 60 characters long.',
    dose: 'Enter the usual dose as a number above 0.',
    unit: (units: string) => `The unit must be one of ${units}.`,
    water: (limits: string) => `The water held must be between ${limits}.`,
    creatineInGrams: 'Creatine is counted in grams: set the unit to g.',
    step: 'Enter the amount per tap as a number above 0, or leave it empty.',
    stepAtMostDose: 'The amount per tap can be at most the dose.',
    amount: 'Enter the amount as a number above 0.',
    nameTaken: 'There is already a supplement with this name.',
    notFound: 'No such supplement.',
    period: 'Enter a start date on or before the end date.',
    periodDays: (days: number) => `At most ${days} days at a time.`,
    slot: (slots: string) => `The time must be one of ${slots}.`,
    schedule: (schedules: string) => `How often must be one of ${schedules}.`,
    weekdays: 'Pick at least one weekday (1 = Monday … 7 = Sunday).',
    /** The times of day that aren't meals (the meals are named as in the diary). */
    slots: { waking: 'On waking', bed: 'Before bed', any: 'Any time' },
  },

  reminders: {
    weighIn: { title: 'Weigh-in', text: 'No weigh-in today yet.' },
    logged: { title: 'Food diary', text: 'Nothing logged today yet.' },
    notTaken: (name: string) => `${name}: not taken yet`,
    /** "Omega-3: 1 of 2 capsules so far"; unit as supplementUnit gives it. */
    soFar: (name: string, amount: string, dose: string, unit: string) => `${name}: ${amount} of ${dose} ${unit} so far`,
    /** A supplement's unit after a number: the counted ones (capsule, tablet, drop, scoop) in the plural unless 1. */
    unit: (unit: string, count: number) => (['capsule', 'tablet', 'drop', 'scoop'].includes(unit) && count !== 1 ? `${unit}s` : unit),
    test: 'Test message: reminders reach this phone.',
    serverUrl: 'The ntfy server is a URL like http://localhost:8080.',
    topic: 'The topic has 1–64 letters, digits, - or _.',
    serverFirst: 'Enter the ntfy server first.',
    unreachable: (url: string) => `Could not reach ntfy at ${url}.`,
    notAllowed: 'This server may not send to that ntfy server: ask the admin to add it to NTFY_SERVERS.',
  },

  setup: {
    noSuchTemplate: 'There is no such starter plan.',
    planNotEmpty: "Today's plan has entries already. A starter plan only goes into an empty one.",
  },

  training: {
    noSuchExercise: 'There is no such exercise.',
    archivedExercise: 'This exercise is archived. Restore it first.',
    exerciseUsed: 'This exercise has been used by now, so it was not deleted. You can archive it.',
    swapItself: 'An exercise can’t be swapped for itself.',
    extraHasSets: 'Sets are logged for this exercise on this day: remove it together with them, or keep it.',
    noSuchGroup: 'There is no such muscle group.',
    noSuchPlan: 'There is no such plan.',
    noSuchEntry: 'There is no such plan entry.',
    noSuchMilestone: 'There is no such milestone.',
    noSuchSkill: 'There is no such skill.',
    /** from, to: the names of the library's exercises */
    noStepPlanned: (from: string, to: string) => `Neither ${from} nor ${to} is in your plan. Choose the days for ${to}.`,
    exerciseName: 'Give the exercise a name.',
    copyName: 'Give the copy a name.',
    /** max: 80 */
    exerciseNameLong: (max: number) => `An exercise's name has at most ${max} characters.`,
    timer: 'The timer has hang seconds (or none: count up), reps, and rests in seconds.',
    setting: 'The setting has a name (up to 40 characters), a unit (up to 12) and harder: less or more.',
    settingValue: 'The setting is a number.',
    planStart: 'A plan needs the date it starts on.',
    /** date: YYYY-MM-DD */
    planAfterLast: (date: string) => `A new plan starts after the last one (${date}).`,
    planBetween: 'A plan starts after the one before it and before the one after it.',
    onlyLastPlan: 'Only the last plan can be deleted, and not the only one.',
    noSuchHoliday: 'There is no such holiday.',
    holidayDates: 'A holiday needs the day it starts on and the day it ends on, not before it starts.',
    /** from, to: YYYY-MM-DD, the first and last day of the holiday it overlaps */
    holidayOverlaps: (from: string, to: string) => `It overlaps your holiday ${from} – ${to}.`,
    holidayEnded: 'A holiday that has ended stays: its days were planned with it.',
    order: "The order needs each of the day's entries once.",
    planMinutes: 'Minutes are a number above 0 and up to 1,440, or none.',
    /** unit: kg or lb */
    reps: (unit: string) => `Reps are whole numbers, ${unit} a number.`,
    rpe: 'RPE is a whole number from 1 to 10.',
    milestone: 'Choose an exercise or say what you reached.',
    setBands: "A set's bands are up to 3 of your bands, each at most as often as you have it.",
    noSuchBand: 'There is no such band.',
    band: 'A band needs a name (up to 40 characters), a colour, its range in kg (the lower end not above the upper) and how many you have (1 to 4).',
    gym: 'A gym needs a name (up to 40 characters) and 1 to 20 colours, each with a name of its own and one of the colours to show it.',
    noSuchGym: 'There is no such gym.',
    gymChanged: "The gym's colours have changed since you opened them. Check them and save again.",
    noSuchColour: 'There is no such colour.',
    climbs: 'Boulders are three whole numbers from 0 to 99: flashes, sends and tries.',
    /** The note of a level-up milestone (stored): the setting's name, its new and old value ("55 cm"). */
    levelUp: (setting: string, value: string, before: string) => `Harder: ${setting.toLowerCase()} ${value} (was ${before})`,
  },

  diary: {
    /** The name of a quick add left without one (stored as typed). */
    quickAdd: 'Quick add',
    /** The default names of the meals (a name changed is stored as typed). */
    meals: { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snacks: 'Snacks' },
    chooseMeal: 'Choose a meal.',
    noSuchFood: 'No such food.',
    noSuchEntry: 'No such entry.',
    noSuchRecipe: 'No such recipe.',
    noSuchCombo: 'No such combo.',
    thisFoodNotFound: 'This food could not be found.',
    aFoodNotFound: 'A food could not be found.',
    portions: 'Enter how many portions.',
    noPortion: (portion: string) => `The food has no portion "${portion}".`,
    amount: 'Enter the amount.',
    amountLimit: (most: string) => `An amount is at most ${most} g or ml.`,
    amountOf: (food: string) => `Enter the amount of ${food}.`,
    kcalOrMacros: 'Enter the kcal or the macros.',
    enterName: 'Enter a name.',
    // Your foods
    unit: 'The unit is g or ml.',
    kcalPer100: 'Enter the kcal per 100.',
    portionName: 'Every portion needs a name.',
    portionAmount: (portion: string) => `Enter the amount of "${portion}".`,
    samePortionNames: 'Two portions have the same name.',
    notABarcode: (code: string) => `"${code}" is not a barcode (4 to 14 digits).`,
    barcodeTaken: (code: string, food: string) => `Barcode ${code} already belongs to ${food}.`,
    /** The search doesn't show an archived food, so it says where it is. */
    barcodeTakenArchived: (code: string, food: string) => `Barcode ${code} already belongs to ${food}, which is archived (More → Foods → Archived).`,
    // Recipes
    recipeInItself: "A recipe can't contain itself.",
    cookedWeight: 'The cooked weight must be more than 0 g.',
    servings: 'The number of portions must be more than 0.',
    addIngredient: 'Add at least one ingredient.',
    addFood: 'Add at least one food.',
    recipeAsIngredient: (food: string) => `${food} is a recipe; a recipe can't be an ingredient.`,
    // Combos
    comboNoFoods: "This meal has no foods to save (quick adds can't be part of a combo).",
    chooseFood: 'Choose at least one food.',
    comboFoodNotFound: 'A food of this combo could not be found.',
  },

  foods: {
    barcode: 'A barcode has 4 to 14 digits.',
    noProduct: 'No product with this barcode.',
    offNotAsked: "Open Food Facts can't be asked right now. Try again later.",
  },

  foodImport: {
    off: 'The food import is switched off in the app (FOOD_IMPORT=off); it is run on the server.',
    running: 'A food import is running already.',
    interrupted: 'Interrupted: the server stopped during the import.',
    notStarted: (reason: string) => `The import could not be started: ${reason}`,
    timedOut: (minutes: number) => `Stopped: no result after ${minutes} minutes.`,
    /** signal: SIGKILL, SIGTERM … */
    stopped: (signal: string, outOfMemory: boolean) => `The import was stopped (${signal}${outOfMemory ? ', perhaps out of memory' : ''}).`,
    exitCode: (code: number | null) => `The import ended with exit code ${code}.`,
    /** ntfy, after an automatic import failed: the error, then that it is tried again. */
    failedTitle: 'Food import failed',
    failedText: (error: string) => `${error} It is tried again tomorrow night.`,
  },

  ont: {
    sendZip: 'Send the export zip as the body.',
    tooLarge: (mb: number) => `The file is larger than ${mb} MB.`,
    notZip: 'This is not a zip file.',
    tooBig: (mb: number) => `The export is too big to import here (more than ${mb} MB of data).`,
    notUnpacked: (file: string) => `${file} could not be unpacked, or the export is too big to import here.`,
    notADate: (text: string) => `Not a date: ${text}`,
    intakeLacks: 'A diary item lacks its amount, meal type or date.',
    activityLacks: 'An activity lacks its date, duration or kcal.',
    missingFile: (file: string) => `The export has no ${file}. Export from ONT with Settings → Export / Import App Data.`,
    notJson: (file: string) => `${file} is not valid JSON.`,
    notAList: (file: string) => `${file} is not a list.`,
    notFields: (file: string) => `${file} has an entry without fields.`,
    intakeBelow0: (food: string, date: string) => `The diary item "${food}" of ${date} has an amount, a serving or an energy below 0.`,
    recipeBelow0: (recipe: string) => `The recipe "${recipe}" has a weight, portions or an energy below 0.`,
    notOnt: 'This zip is not an OpenNutriTracker export (no user_intake.json or user_intake.csv).',
    dayBoundary: 'The day boundary is outside 0–1439 minutes.',
    /** Names of imported entries without one. */
    quickAdd: 'Quick add',
    unnamedFood: 'Unnamed food',
  },
}

export type ServerMessages = typeof en
