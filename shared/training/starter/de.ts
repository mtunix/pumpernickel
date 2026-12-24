// The starter content in German (localized.ts), by the English text. Names as German gym-goers use them, English
// loanwords where those are what people say (Hip Thrust, Face Pull, Dead Bug, Farmer's Walk, Max Hangs). Glossary: see
// client/i18n/de/index.ts. The reps ("8–12", "30–45 s") stay as they are, except the one with a word in it.
import type { StarterTranslation } from './localized.ts'

export const de: StarterTranslation = {
  groups: {
    Chest: 'Brust',
    Shoulders: 'Schultern',
    Triceps: 'Trizeps',
    'Back & lats': 'Rücken & Latissimus',
    Biceps: 'Bizeps',
    Quads: 'Quadrizeps',
    Glutes: 'Gesäß',
    Hamstrings: 'Beinbeuger',
    Calves: 'Waden',
    Core: 'Rumpf',
    'Fingers & forearms': 'Finger & Unterarme',
    'Rotator cuff': 'Rotatorenmanschette',
  },

  exercises: {
    // Legs
    'Back squat': 'Kniebeuge',
    'Goblet squat': 'Goblet Squat',
    'Leg press': 'Beinpresse',
    'Bulgarian split squat': 'Bulgarische Kniebeuge',
    'Walking lunge': 'Ausfallschritte im Gehen',
    'Leg extension': 'Beinstrecken',
    Deadlift: 'Kreuzheben',
    'Romanian deadlift': 'Rumänisches Kreuzheben',
    'Leg curl': 'Beinbeugen',
    'Hip thrust': 'Hip Thrust',
    'Standing calf raise': 'Wadenheben stehend',
    'Bodyweight squat': 'Kniebeuge ohne Gewicht',
    'Reverse lunge': 'Ausfallschritte rückwärts',
    'Split squat': 'Split Squat',
    'Glute bridge': 'Beckenheben',
    'Single-leg calf raise': 'Wadenheben einbeinig',
    // Push
    'Bench press': 'Bankdrücken',
    'Dumbbell bench press': 'Kurzhantel-Bankdrücken',
    'Incline dumbbell press': 'Schrägbankdrücken mit Kurzhanteln',
    'Overhead press': 'Überkopfdrücken',
    'Dumbbell shoulder press': 'Kurzhantel-Schulterdrücken',
    'Lateral raise': 'Seitheben',
    'Triceps pushdown': 'Trizepsdrücken am Kabel',
    'Overhead triceps extension': 'Trizepsstrecken über Kopf',
    Dip: 'Dips',
    'Push-up': 'Liegestütz',
    'Pike push-up': 'Pike-Push-up',
    // Pull
    'Barbell row': 'Langhantelrudern',
    'One-arm dumbbell row': 'Einarmiges Kurzhantelrudern',
    'Lat pulldown': 'Latzug',
    'Seated cable row': 'Rudern am Kabel',
    'Face pull': 'Face Pull',
    'Biceps curl': 'Bizepscurl',
    'Hammer curl': 'Hammercurl',
    'Pull-up': 'Klimmzug',
    'Chin-up': 'Klimmzug im Untergriff',
    'Band external rotation': 'Außenrotation mit Band',
    // Core
    Plank: 'Unterarmstütz',
    'Side plank': 'Seitstütz',
    'Dead bug': 'Dead Bug',
    'Hanging knee raise': 'Knieheben im Hang',
    // Grip and climbing
    'Dead hang': 'Hängen',
    'Max hangs': 'Max Hangs',
    "Farmer's carry": "Farmer's Walk",
    'Reverse wrist curl': 'Handgelenkcurl im Obergriff',
    Bouldering: 'Bouldern',
  },

  aliases: {
    // Legs
    'back-squat': ['Kniebeugen', 'Langhantel-Kniebeuge', 'Kniebeuge mit Langhantel'],
    'goblet-squat': ['Goblet-Kniebeuge'],
    'bulgarian-split-squat': ['Bulgarische Split Squats', 'Bulgarische Kniebeugen'],
    'dumbbell-walking-lunge': ['Gehende Ausfallschritte'],
    'leg-extension': ['Beinstrecker'],
    deadlift: ['Kreuzheben mit Langhantel', 'Langhantel-Kreuzheben'],
    'romanian-deadlift': ['Rumänisches Kreuzheben mit Langhantel'],
    'leg-curl': ['Beinbeuger', 'Beincurl'],
    'hip-thrust': ['Hüftstoß', 'Hüftschub', 'Hüftstoßen', 'Hüftheben mit Langhantel'],
    'standing-calf-raise': ['Wadenheben an der Maschine'],
    'bodyweight-squat': ['Kniebeugen ohne Gewicht', 'Kniebeuge mit Körpergewicht'],
    'reverse-lunge': ['Ausfallschritt rückwärts'],
    'glute-bridge': ['Hüftheben', 'Brücke'],
    'single-leg-calf-raise': ['Einbeiniges Wadenheben'],
    // Push
    'bench-press': ['Flachbankdrücken', 'Bankdrücken mit Langhantel', 'Langhantel-Bankdrücken'],
    'dumbbell-bench-press': ['Bankdrücken mit Kurzhanteln'],
    'incline-dumbbell-press': ['Kurzhantel-Schrägbankdrücken'],
    'overhead-press': ['Schulterdrücken mit Langhantel', 'Langhantel-Schulterdrücken', 'Militärdrücken'],
    'dumbbell-shoulder-press': ['Schulterdrücken mit Kurzhanteln'],
    'lateral-raise': ['Seitheben mit Kurzhanteln', 'Kurzhantel-Seitheben'],
    'triceps-pushdown': ['Trizepsdrücken'],
    'overhead-triceps-extension': ['Trizepsdrücken über Kopf', 'Trizepsstrecken über Kopf mit Kurzhantel'],
    dip: ['Dips am Barren', 'Barrenstütz', 'Barrendips'],
    'push-up': ['Liegestütze', 'Liegestützen'],
    'pike-push-up': ['Pike-Liegestütz', 'Pike-Liegestütze'],
    // Pull
    'barbell-row': ['Rudern mit Langhantel', 'Vorgebeugtes Rudern', 'Rudern vorgebeugt'],
    'one-arm-dumbbell-row': ['Kurzhantelrudern', 'Kurzhantelrudern einarmig'],
    'lat-pulldown': ['Latziehen', 'Lat-Zug'],
    'seated-cable-row': ['Kabelrudern', 'Rudern am Kabelzug', 'Rudern sitzend am Kabel'],
    'biceps-curl': ['Kurzhantelcurl', 'Bizepscurls mit Kurzhanteln'],
    'pull-up': ['Klimmzüge', 'Klimmzug im Obergriff', 'Klimmzüge im Obergriff'],
    'chin-up': ['Klimmzüge im Untergriff'],
    'band-external-rotation': ['Außenrotation mit dem Band', 'Außenrotation mit Theraband'],
    // Core
    plank: ['Planke'],
    'side-plank': ['Seitliche Planke', 'Seitlicher Unterarmstütz'],
    'hanging-knee-raise': ['Hängendes Knieheben'],
    // Grip and climbing
    'dead-hang': ['Aushängen', 'Hängen an der Stange'],
    'reverse-wrist-curl': ['Handgelenkstrecken'],
    bouldering: ['Boulder-Einheit'],
  },

  easier: {
    'Knee push-ups': 'Knieliegestütze',
    'Push-ups': 'Liegestütze',
    'Negative pull-ups': 'Negative Klimmzüge',
    'Negative chin-ups': 'Negative Klimmzüge im Untergriff',
  },

  texts: {
    // Full body
    'Full body': 'Ganzkörper',
    '3 days a week in a gym. A good start: every group twice or three times a week.':
      '3 Tage pro Woche im Studio. Ein guter Start: jede Muskelgruppe zwei- bis dreimal pro Woche.',
    'Full body A': 'Ganzkörper A',
    'Full body B': 'Ganzkörper B',
    'Full body C': 'Ganzkörper C',
    // Upper / lower
    'Upper / lower': 'Oberkörper / Unterkörper',
    '4 days a week in a gym: upper body and legs on their own days, each twice a week.':
      '4 Tage pro Woche im Studio: Oberkörper und Beine an eigenen Tagen, beide zweimal pro Woche.',
    'Upper A': 'Oberkörper A',
    'Lower A': 'Unterkörper A',
    'Upper B': 'Oberkörper B',
    'Lower B': 'Unterkörper B',
    // Bodyweight at home
    'Bodyweight at home': 'Körpergewicht zu Hause',
    '3 days a week, only a pull-up bar. Too hard? Finish each set with the easier variation.':
      '3 Tage pro Woche, nur eine Klimmzugstange. Zu schwer? Beende jeden Satz mit der leichteren Variante.',
    'Home A': 'Zu Hause A',
    'Home B': 'Zu Hause B',
    'Home C': 'Zu Hause C',
    // Climber
    Climber: 'Klettern',
    'Bouldering twice a week, finger strength once, and the muscles climbing leaves out.':
      'Zweimal pro Woche Bouldern, einmal Fingerkraft und die Muskeln, die beim Klettern zu kurz kommen.',
    Bouldering: 'Bouldern',
    'Fingers & push': 'Finger & Drücken',
    'Legs, push & core': 'Beine, Drücken & Rumpf',
    // Build my own
    'Build my own': 'Selbst zusammenstellen',
    'Only the muscle groups: you add your exercises and days yourself.': 'Nur die Muskelgruppen: Übungen und Tage fügst du selbst hinzu.',
    // Notes of entries
    'Per leg': 'Pro Bein',
    'Per side': 'Pro Seite',
    'Warm up on easy problems first': 'Erst an leichten Bouldern aufwärmen',
    'After a warm-up, on an edge you could hold for about 13 s. Skip it in your first year of climbing.':
      'Nach dem Aufwärmen, an einer Leiste, an der du etwa 13 s hängen könntest. Lass es im ersten Kletterjahr weg.',
  },

  reps: {
    '10 s, 3 min rest': '10 s, 3 min Pause',
  },
}
