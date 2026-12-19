// The server's messages in German (de-DE), the same shape as en.ts. Informal "du", short and plain like the English.
// Glossary: see client/i18n/de/index.ts (the same terms on both sides).
import type { ServerMessages } from './en.ts'

/** Supplement units after a number (keys as stored): the counted ones in the singular and plural. */
const supplementUnits: Record<string, [one: string, many: string]> = {
  capsule: ['Kapsel', 'Kapseln'],
  tablet: ['Tablette', 'Tabletten'],
  drop: ['Tropfen', 'Tropfen'],
  scoop: ['Messlöffel', 'Messlöffel'],
  IU: ['IE', 'IE'],
}

export const de: ServerMessages = {
  units: {
    and: 'und',
    perWeek: (unit) => `${unit}/Woche`,
  },

  nameTaken: 'Dieser Name ist schon vergeben.',
  stillSaving: 'Diese Änderung wird noch gespeichert.',
  adminOnly: 'Das kann nur ein Admin ändern, weil es hier für alle gleich ist.',
  tooManyRequests: (minutes: number) =>
    minutes <= 1 ? 'Zu viele Anfragen. Versuch es in einer Minute nochmal.' : `Zu viele Anfragen. Versuch es in ${minutes} Minuten nochmal.`,

  auth: {
    signIn: 'Bitte melde dich an.',
    otherPerson: 'Auf diesem Gerät ist jetzt jemand anderes angemeldet.',
    wrongLogin: 'Benutzername oder Passwort ist falsch.',
    tooManySignIns: (minutes) =>
      minutes <= 1
        ? 'Zu viele fehlgeschlagene Anmeldungen. Versuch es in einer Minute nochmal.'
        : `Zu viele fehlgeschlagene Anmeldungen. Versuch es in ${minutes} Minuten nochmal.`,
    passwordOff: 'Die Anmeldung mit Passwort ist auf diesem Server ausgeschaltet.',
    off: 'Auf diesem Server meldet sich niemand an: Er ist offen für alle, die ihn erreichen (AUTH=none).',
    proxy: 'Der Proxy vor diesem Server meldet dich an und ab (AUTH=header).',
    oidcOff: 'Die Anmeldung über einen OpenID-Connect-Anbieter ist auf diesem Server nicht eingerichtet.',
    oidcUnavailable: (name) => `${name} ist gerade nicht erreichbar. Versuch es später nochmal.`,
    noSuchIdentity: 'Diese verknüpfte Anmeldung gibt es nicht.',
    lastWayIn:
      'Das ist deine letzte Möglichkeit, dich anzumelden: Füg zuerst eine andere hinzu (ein Passwort, einen Passkey oder eine verknüpfte Anmeldung). Die letzte Möglichkeit, sich anzumelden, kann man nicht entfernen.',
    passkeysOff: 'Passkeys sind auf diesem Server nicht eingeschaltet.',
    reauth: 'Melde dich zuerst nochmal an: Deine Anmeldung ist mehr als 15 Minuten her, oder seitdem wurde zu dir gewechselt.',
    passkeysTooMany: (max) => `Du hast schon ${max} Passkeys: Entfern zuerst einen.`,
    passkeyFlow: 'Das hat zu lange gedauert oder wurde zweimal gesendet. Versuch es nochmal.',
    passkeyFailed: 'Der Passkey konnte nicht geprüft werden. Versuch es nochmal.',
    passkeyUnknown: 'Dieser Passkey ist hier nicht bekannt. Melde dich anders an und füg ihn dann unter Mehr → Konto hinzu.',
    passkeySignedOut: 'Auf diesem Gerät ist jetzt jemand anderes angemeldet (oder niemand): Der Passkey wurde nicht hinzugefügt.',
    passkeyTaken: 'Dieser Passkey ist schon hinzugefügt.',
    noSuchPasskey: 'Diesen Passkey gibt es nicht.',
    passkeyName: (max) => `Gib dem Passkey einen Namen, höchstens ${max} Zeichen.`,
    switchSignedOut: 'Diese Person ist auf diesem Gerät nicht mehr angemeldet. Melde dich nochmal an.',
    pinNeeded: 'Gib die PIN ein.',
    wrongPin: (left) => (left === 1 ? 'Falsche PIN. Noch ein Versuch.' : `Falsche PIN. Noch ${left} Versuche.`),
    pinWait: 'Die PINs davor werden noch geprüft. Versuch es gleich nochmal.',
    pinLocked: (tries) => `Nach ${tries} falschen PINs auf diesem Gerät abgemeldet: Melde dich nochmal an.`,
    pinFormat: 'Eine PIN hat 4 bis 6 Ziffern.',
    wrongCurrent: 'Das aktuelle Passwort ist falsch.',
    passwordShort: (min) => `Das Passwort muss mindestens ${min} Zeichen lang sein.`,
    passwordLong: (max) => `Das Passwort darf höchstens ${max} Zeichen lang sein.`,
    usernameLength: (max) => `Der Benutzername muss 1 bis ${max} Zeichen lang sein.`,
    usernameCharacters: "Der Benutzername darf nur die Buchstaben a–z, Ziffern und '.', '_' und '-' enthalten (keine Leerzeichen).",
    displayName: (max) => `Gib einen Namen zum Anzeigen ein, höchstens ${max} Zeichen.`,
    linkUnknown: 'Dieser Link ist nicht gültig. Prüf, ob er vollständig kopiert wurde.',
    linkUsed: 'Dieser Link wurde schon benutzt. Jeder Link funktioniert nur einmal.',
    linkExpired: 'Dieser Link ist abgelaufen. Lass dir einen neuen geben.',
    setupClosed: 'Die Einrichtung ist abgeschlossen. Melde dich stattdessen an.',
    noSuchSession: 'Diese Sitzung gibt es nicht.',
    usernameTaken: 'Diesen Benutzernamen hat schon jemand. Wähl einen anderen.',
    disabled: 'Dieses Konto ist gesperrt. Frag deinen Admin.',
    deleted: 'Dieses Konto wurde gelöscht: Es wird 30 Tage danach entfernt. Frag deinen Admin, wenn du es zurückhaben willst.',
  },

  people: {
    adminOnly: 'Nur ein Admin kann die Personen hier verwalten.',
    noSuchPerson: 'Diese Person gibt es nicht.',
    noSuchInvite: 'Diese Einladung gibt es nicht: Sie wurde benutzt oder zurückgezogen, oder sie ist abgelaufen.',
    note: (max) => `Die Notiz darf höchstens ${max} Zeichen lang sein.`,
    lastAdmin: 'Dann könnte sich niemand mehr als Admin anmelden. Mach zuerst jemand anderen zum Admin.',
    notYourself: 'Nicht dein eigenes Konto hier: Du löschst es unter Mehr → Konto.',
    disabledNoLink: 'Dieses Konto ist gesperrt: Entsperr es zuerst.',
    deletedRestore: 'Dieses Konto ist gelöscht: Mach stattdessen das Löschen rückgängig.',
    notDeleted: 'Dieses Konto ist nicht gelöscht.',
    proxyRoles: 'Wer Admin ist, legt AUTH_ADMINS auf diesem Server fest (AUTH=header), nicht diese Seite.',
    proxyLinks: 'Der Proxy vor diesem Server lässt die Leute herein (AUTH=header): Es gibt keine Einladungen oder Links zum Zurücksetzen.',
  },

  body: {
    height: (limits) => `Die Größe muss zwischen ${limits} liegen.`,
    pal: (min, max) => `Der Aktivitätsfaktor (PAL) muss zwischen ${min} und ${max} liegen.`,
    pace: (min, max) => `Das Tempo muss zwischen ${min} und ${max} % des Körpergewichts pro Woche liegen.`,
    deficit: (min, max) => `Das Defizit oder der Überschuss muss zwischen ${min} und ${max} kcal am Tag liegen.`,
    activityShare: (min, max) => `Der Anteil der Aktivitäts-kcal muss zwischen ${min} und ${max} % liegen.`,
    macrosSum: 'Eiweiß, Kohlenhydrate und Fett müssen zusammen 100 % ergeben.',
    goalWeight: (limits) => `Das Zielgewicht muss zwischen ${limits} liegen oder leer sein.`,
    weight: (limits) => `Gib ein Gewicht zwischen ${limits} ein.`,
  },

  waist: {
    inches: 'Zoll',
    waist: (unit, limits) => `Gib den Taillenumfang in ${unit} ein (${limits}).`,
    neck: (unit, limits) => `Gib den Halsumfang in ${unit} ein (${limits}) oder lass ihn leer.`,
  },

  adaptive: {
    profileFirst: 'Richte zuerst dein Profil ein.',
    noEstimate: 'Es gibt noch keine Schätzung.',
  },

  activities: {
    unknown: 'Unbekannte Aktivität.',
    minutes: 'Gib die Minuten ein.',
    weightFirst: 'Gib zuerst dein Gewicht ein: Die Aktivitäts-kcal hängen davon ab.',
    minutesPerSet: 'Gib die Minuten pro Satz ein.',
  },

  nutritionHistory: {
    atMostAYear: 'Höchstens ein Jahr auf einmal.',
  },

  supplements: {
    enterName: 'Gib einen Namen ein.',
    nameTooLong: 'Der Name darf höchstens 60 Zeichen lang sein.',
    dose: 'Gib die übliche Dosis als Zahl über 0 ein.',
    unit: (units) => `Die Einheit muss eine davon sein: ${units}.`,
    water: (limits) => `Das gebundene Wasser muss zwischen ${limits} liegen.`,
    creatineInGrams: 'Kreatin wird in Gramm gezählt: Stell die Einheit auf g.',
    step: 'Gib die Menge pro Tippen als Zahl über 0 ein oder lass sie leer.',
    stepAtMostDose: 'Die Menge pro Tippen darf höchstens die Dosis sein.',
    amount: 'Gib die Menge als Zahl über 0 ein.',
    nameTaken: 'Es gibt schon ein Supplement mit diesem Namen.',
    notFound: 'Dieses Supplement gibt es nicht.',
    period: 'Gib ein Startdatum ein, das am oder vor dem Enddatum liegt.',
    periodDays: (days) => `Höchstens ${days} Tage auf einmal.`,
    slot: (slots) => `Die Zeit muss eine davon sein: ${slots}.`,
    schedule: (schedules) => `Wie oft muss eines davon sein: ${schedules}.`,
    weekdays: 'Wähl mindestens einen Wochentag (1 = Montag … 7 = Sonntag).',
    slots: { waking: 'Nach dem Aufstehen', bed: 'Vor dem Schlafen', any: 'Jederzeit' },
  },

  reminders: {
    weighIn: { title: 'Wiegen', text: 'Heute noch nicht gewogen.' },
    logged: { title: 'Ernährungstagebuch', text: 'Heute noch nichts eingetragen.' },
    notTaken: (name) => `${name}: noch nicht genommen`,
    soFar: (name, amount, dose, unit) => `${name}: erst ${amount} von ${dose} ${unit}`,
    unit: (unit, count) => {
      const words = supplementUnits[unit]
      return words ? words[count === 1 ? 0 : 1] : unit
    },
    test: 'Testnachricht: Erinnerungen kommen auf diesem Handy an.',
    serverUrl: 'Der ntfy-Server ist eine URL wie http://localhost:8080.',
    topic: 'Das Thema hat 1–64 Buchstaben, Ziffern, - oder _.',
    serverFirst: 'Gib zuerst den ntfy-Server ein.',
    unreachable: (url) => `ntfy unter ${url} ist nicht erreichbar.`,
    notAllowed: 'An diesen ntfy-Server darf dieser Server nicht senden: Bitte den Admin, ihn in NTFY_SERVERS aufzunehmen.',
  },

  setup: {
    noSuchTemplate: 'Diesen Startplan gibt es nicht.',
    planNotEmpty: 'Der heutige Plan hat schon Einträge. Ein Startplan kommt nur in einen leeren Plan.',
  },

  training: {
    noSuchExercise: 'Diese Übung gibt es nicht.',
    noSuchPlan: 'Diesen Plan gibt es nicht.',
    noSuchMilestone: 'Diesen Meilenstein gibt es nicht.',
    copyName: 'Gib der Kopie einen Namen.',
    timer: 'Der Timer hat Sekunden zum Hängen (oder keine: hochzählen), Wiederholungen und Pausen in Sekunden.',
    setting: 'Die Einstellung hat einen Namen (bis 40 Zeichen), eine Einheit (bis 12) und „schwerer“: weniger oder mehr.',
    settingValue: 'Die Einstellung ist eine Zahl.',
    planStart: 'Ein Plan braucht das Datum, an dem er beginnt.',
    planAfterLast: (date) => `Ein neuer Plan beginnt nach dem letzten (${date}).`,
    planBetween: 'Ein Plan beginnt nach dem vorigen und vor dem nächsten.',
    onlyLastPlan: 'Nur der letzte Plan lässt sich löschen, und nicht der einzige.',
    order: 'Die Reihenfolge braucht jeden Eintrag des Tages genau einmal.',
    planMinutes: 'Minuten sind eine Zahl über 0 und bis 1.440, oder keine.',
    reps: (unit) => `Wiederholungen sind ganze Zahlen, ${unit} eine Zahl.`,
    rpe: 'Die RPE ist eine ganze Zahl von 1 bis 10.',
    milestone: 'Wähle eine Übung oder schreib, was du erreicht hast.',
    levelUp: (setting, value, before) => `Schwerer: ${setting} ${value} (vorher ${before})`,
  },

  diary: {
    quickAdd: 'Schnelleintrag',
    meals: { breakfast: 'Frühstück', lunch: 'Mittagessen', dinner: 'Abendessen', snacks: 'Snacks' },
    chooseMeal: 'Wähle eine Mahlzeit.',
    noSuchFood: 'Dieses Lebensmittel gibt es nicht.',
    noSuchEntry: 'Diesen Eintrag gibt es nicht.',
    noSuchRecipe: 'Dieses Rezept gibt es nicht.',
    noSuchCombo: 'Diese Kombi gibt es nicht.',
    thisFoodNotFound: 'Dieses Lebensmittel wurde nicht gefunden.',
    aFoodNotFound: 'Ein Lebensmittel wurde nicht gefunden.',
    portions: 'Gib ein, wie viele Portionen.',
    noPortion: (portion) => `Das Lebensmittel hat keine Portion „${portion}“.`,
    amount: 'Gib die Menge ein.',
    amountOf: (food) => `Gib die Menge von ${food} ein.`,
    kcalOrMacros: 'Gib die kcal oder die Makros ein.',
    enterName: 'Gib einen Namen ein.',
    unit: 'Die Einheit ist g oder ml.',
    kcalPer100: 'Gib die kcal pro 100 ein.',
    portionName: 'Jede Portion braucht einen Namen.',
    portionAmount: (portion) => `Gib die Menge von „${portion}“ ein.`,
    samePortionNames: 'Zwei Portionen haben denselben Namen.',
    notABarcode: (code) => `„${code}“ ist kein Barcode (4 bis 14 Ziffern).`,
    barcodeTaken: (code, food) => `Der Barcode ${code} gehört schon zu ${food}.`,
    recipeInItself: 'Ein Rezept kann sich nicht selbst enthalten.',
    cookedWeight: 'Das gekochte Gewicht muss über 0 g liegen.',
    servings: 'Die Zahl der Portionen muss über 0 liegen.',
    addIngredient: 'Füge mindestens eine Zutat hinzu.',
    addFood: 'Füge mindestens ein Lebensmittel hinzu.',
    recipeAsIngredient: (food) => `${food} ist ein Rezept; ein Rezept kann keine Zutat sein.`,
    comboNoFoods: 'Diese Mahlzeit hat keine Lebensmittel zum Speichern (Schnelleinträge können nicht Teil einer Kombi sein).',
    chooseFood: 'Wähle mindestens ein Lebensmittel.',
    comboFoodNotFound: 'Ein Lebensmittel dieser Kombi wurde nicht gefunden.',
  },

  foods: {
    barcode: 'Ein Barcode hat 4 bis 14 Ziffern.',
    noProduct: 'Kein Produkt mit diesem Barcode.',
  },

  foodImport: {
    off: 'Der Lebensmittel-Import ist in der App ausgeschaltet (FOOD_IMPORT=off); er läuft auf dem Server.',
    running: 'Ein Lebensmittel-Import läuft schon.',
    interrupted: 'Unterbrochen: Der Server wurde während des Imports beendet.',
    notStarted: (reason) => `Der Import konnte nicht gestartet werden: ${reason}`,
    timedOut: (minutes) => `Abgebrochen: kein Ergebnis nach ${minutes} Minuten.`,
    stopped: (signal, outOfMemory) => `Der Import wurde abgebrochen (${signal}${outOfMemory ? ', vielleicht zu wenig Speicher' : ''}).`,
    exitCode: (code) => `Der Import endete mit dem Exit-Code ${code}.`,
    failedTitle: 'Lebensmittel-Import fehlgeschlagen',
    failedText: (error) => `${error} Er wird morgen Nacht noch einmal versucht.`,
  },

  ont: {
    sendZip: 'Sende die Export-Zip-Datei.',
    tooLarge: (mb) => `Die Datei ist größer als ${mb} MB.`,
    notZip: 'Das ist keine Zip-Datei.',
    tooBig: (mb) => `Der Export ist zu groß, um ihn hier zu importieren (mehr als ${mb} MB Daten).`,
    notUnpacked: (file) => `${file} ließ sich nicht entpacken, oder der Export ist zu groß, um ihn hier zu importieren.`,
    notADate: (text) => `Kein Datum: ${text}`,
    intakeLacks: 'Einem Tagebucheintrag fehlt die Menge, die Mahlzeit oder das Datum.',
    activityLacks: 'Einer Aktivität fehlt das Datum, die Dauer oder die kcal.',
    missingFile: (file) => `Im Export fehlt ${file}. Exportiere in ONT unter Settings → Export / Import App Data.`,
    notJson: (file) => `${file} ist kein gültiges JSON.`,
    notAList: (file) => `${file} ist keine Liste.`,
    notOnt: 'Diese Zip-Datei ist kein OpenNutriTracker-Export (keine user_intake.json oder user_intake.csv).',
    dayBoundary: 'Die Tagesgrenze liegt außerhalb von 0–1439 Minuten.',
    quickAdd: 'Schnelleintrag',
    unnamedFood: 'Unbenanntes Lebensmittel',
  },
}
