# Screens

A bottom bar (one-handed, respects the phone's safe areas): **Today** (one card with kcal left, macros and the week,
its chevron opens the base and the nutrient limits, an exceeded limit is named while folded; then supplements, weight,
meals, activities, link to the training; on Mondays the weekly check-in; all below the date shows at once, when each part
has its data or can't have it, so that none pushes a button away from a finger), **Training** (the sets of the day, see How it counts),
**History** (nutrition, weight and waist charts, training), **More**, in groups: Training (Plan, Skills,
Exercises), Food & body (Foods with recipes and combos, Profile & targets, Supplements) and App (Data, Settings, About,
for an admin Users). The app is installable (PWA, see [Client code](code-client.md)) and works offline
(see Offline).

**Units** (More → Settings, also asked in the setup): metric (default) or imperial, the `units` key of the person's settings
(`GET/PUT /api/settings`, `{ units: 'metric' | 'imperial' }`). Everything is stored metric (database, API, exports, ONT
import); only what is shown and typed converts. Imperial: body weight, goal weight, creatine water and changes per week
in lb (1 decimal), loads on sets in lb (the − / + step of How it counts, the next-step hint, last time, records, History, the hang
timer), height in feet and inches (two fields; shown as 5′ 11″), waist and neck in inches (1 decimal), macros in g per lb
(2 g/kg = 0.91 g/lb), and food amounts in oz (fl oz for foods in ml, US fluid ounce; 2 decimals): typed in oz in the
amount step and the entry sheet (g/ml can still be picked; a portion stays by name, with its weight in oz unless the
name has one: "1 cup, chopped (5.64 oz)", "1 portion (40 g)"), and shown in oz in the meals,
the one-tap buttons (the steady amount converted, e.g. "+ 8 fl oz"), the usual card, combo items, recipe ingredients,
cooked weight and portion weight. Nutrients stay per 100 g, and the own-food form takes g/ml. kcal stay kcal. A typed value is stored as its exact metric value (185 lb = 83.91458845 kg, 5′ 11″ = 180.34 cm, 3 oz =
85.05 g), so it shows as typed again; a converted profile field, recipe or combo amount, a weigh-in, a waist or neck, or the load of a set, a milestone or a band's range left as shown keeps its stored
value. The server's
messages with weights or lengths follow the setting too (limits rounded inwards: "between 44.1 and 881.8 lb"). The
client keeps the setting in localStorage (the person's own on that device, see Accounts and sign-in, "The app"), so a
start (also offline) uses the last value known, and asks the server once per start. Conversions, unit labels, the load step and number + unit formatting are all in `shared/units.ts` (shared
with the server), the setting app-wide in `client/common/units.ts` (`useUnits`, `getUnits`). Things the user names stay as
typed: a setting's unit ("55 cm"), supplement doses (g, mg, ml), and the plan's free-text targets.

**Language & format** (More → Settings, above Units; the first question of the setup): Automatic (browser), English
(UK), English (US) or Deutsch, the `language` key of the person's settings (`GET/PUT /api/settings`, `{ language: 'auto' |
'en-GB' | 'en-US' | 'de-DE' }`, default `auto`). It decides both the texts (English for en-GB and en-US, German for
de-DE; en-US says vacation where en-GB says holiday, `client/i18n/en/us.ts`, not in the server's messages) and how
numbers, dates and times are written (Intl with that locale): en-GB "80.5 kg", "Wed 16 Dec", "20:00";
en-US "Wed, Dec 16", "8:00 PM"; de-DE "80,5 kg", "Mi., 16. Dez.", "20:00", kcal grouped "2.450" (English groups
only kcal and counts, "2,450"). Automatic takes the first of the browser's languages (`navigator.languages`) the app
has: any German → de-DE, en-US → en-US, other English → en-GB, none → en-GB. A typed number takes a decimal point or
comma in every language but no thousands separator ("1.234,5" is refused, "1.234" is 1.234), and fields are filled
without grouping. The week starts on Monday in every language. Like the units, the client keeps the setting in
localStorage (the first start offline is already in the right language) and asks the server once per start; a change
shows at once (German the first time once its texts have loaded, a moment: only the language shown is loaded), like
every choice on More → Settings; one the server didn't take goes back to what it has, with the error. The server writes its messages (errors the app shows, reminders, default meal names, a quick add's
name, starter content) in the stored language, or with `auto` in the request's `Accept-Language` (the client always
sends the locale it shows), else en-GB; reminders, which have no request, use the stored language (`auto` → en-GB).
Starter content is added in the language of that moment and is ordinary data afterwards (never translated again);
so are meal names once changed. Food country names are shown through `Intl.DisplayNames` outside English (the
server sends English names). Not translated: food names from the databases, Compendium activity descriptions,
anything typed in, the app's name, exports (CSV headers, JSON keys) and log lines.

**Theme** (More → Settings, below Units): the app's colours, **Pumpernickel** (default; the logo's colours: paper and
cream surfaces, rye-brown text, the plate brown as the accent in light mode and kraft in dark mode, on a warm
near-black) or **Rye Field** (the same surfaces with a muted rye-field green as the accent, so done and progress stay
green). Light or dark follows the phone in both. The `theme` key of the person's settings (`GET/PUT /api/settings`,
`{ theme: string }`, a theme id: lower-case words joined by `-`, default `pumpernickel`). The server keeps any
well-formed id, as the themes live in the client only; the client shows the default for an id it has no theme for (a
theme from another build) and keeps the id. Like the units, the client keeps the setting in localStorage and asks the
server once per start; a change shows at once. Each choice shows the theme's background, accent and History ramp in
the mode the phone is in. Whatever means done, complete or success is green in every theme (the theme's `success`
colour): ticks, done exercises and sets and how much of them is done (the day's progress segments, an exercise's
ring, a supplement's ring, the weekly done bars), Just done, All taken, in the zone, new bests and records, the
day-complete switch when on, "✓ weighed in", the protein-hit tick, and Saved messages. The accent is for actions and
choices (buttons, the selected tab or option, Up next and the next set, links, macro bars, charts); the History
grid and kcal bars use the theme's ramp. Warnings stay amber (the offline banner has an amber border so it reads as a
warning on the warm backgrounds), errors red.

**Exercises** (More) has four tabs: Exercises (your exercises, the muscle groups, the archive), Bands, Gyms and Equipment (what
you usually have), so none is below the list of all exercises. Each exercise is a line: its name, its muscles and what a set logs
("Chest, helped by Triceps · reps + kg"), and for one linked to the library the i that opens how it is done. A tap opens its
settings under it, another closes them; several can be open. One just added by name or copied is open already.

**Skills** (More): the skills one can follow (How it counts, "Skills"), those followed first, each with the step one is on and its
way as segments. Below, every skill in its group (Legs, Push, Pull, Core) as a line: its name, and a tick once its goal is
reached, else the step one is on once it is followed or past the first ("Step 2 of 4"), else how many steps it has. It stands
under the skill of its group it builds on, set in and joined by a line; one that is followed keeps its place there, marked, as
others may stand under it. A tap opens one (`/more/skills/<id>`): what it is, following it, and **the way there** from top to
bottom, first what usually comes before it, then a stop per step with a marker (a tick: reached or behind you; a filled number:
where you are; an outlined number: open; a flag, then a cup: the goal), each state in words too. The step one is on is a card with
its target, the best session's sets against it and its days in the plan; two steps to choose from stand side by side ("One of
these is enough"). A goal that something else than its own sets without kg reached says by what, under "Goal reached" (or on top of
the way, while one is on an easier step): "By Dip with added weight, 5, 5, 5 on 12 Dec", "By Ring dip, 6, 5 on 12 Dec", "By the
skill Bar muscle-up". An exercise that logs no amount per set says that the page can't tell when its target is reached. Following a
skill held with straight arms shows the caution about elbows and shoulders first. Following needs a connection; the page itself
shows what was loaded last.
What usually comes first opens how it is done, or, where it is the goal of another skill, that skill. Its button is called as it reads ("Chest-to-wall
handstand 3 × 30 s"), then whether it is done, and that skill's name where it is another one. While one of those is open and no
step is behind you, that is said on top of the way: "Pull-up first. You can start anyway."; nothing is held back. The skills that **build on
this** one are at the end of its page, and once its goal is reached above the way, as what is next, until they are reached too. From one
skill to another, Back goes to the one before; back on the list, it is where it was left.
While a skill is followed, the card of the step one is on has "Next step" and "Back a step" (or "Put it in my plan" while it isn't planned),
and a tap on another step opens the same **step sheet** (before that, a tap says how the step is done). The sheet shows the
target, or two steps to choose from with none picked, the needs still open (one can start anyway), for one further
ahead which steps that skips, with their needs, and what the plan gets, as the
server works it out (`GET /api/skills/:id/step`): the days on which the step takes the place of the old one with their sets and reps,
those of a later plan under its date, or seven weekdays to pick from when there is none to take the place of (those that have the
step already are marked). It also says from when: today, tomorrow (the old step is done, skipped or swapped out today), after the holiday, or
with the later plan. "Put it in my plan" does it, and the sheet says so. Refused, it reads all of that again, and so does the page
behind it; when something is different now, moved on another device, it says that the plan has changed and shows it as it is. Never
read on this phone, it shows the target and that the rest needs a connection.
Below the way, **your way so far** has every session of the steps as one line, a row per step from the bottom up, as high
in its row as the session came near the step's target, and the same as a table. The info of an exercise that is a step has a button to its skill ("Part of: Front lever").

**Rest timer** (More → Settings, below Theme): Off, Silent (default) or With sound, see How it counts, "Rest timer".

Below it, Settings has the **meal names** (see Diary) and the **reminders** (see Reminders; off, only their switch
shows). What is chosen with a tap on Settings is saved at once; these two are typed and have a Save each, which waits
for a change.

**Fields that save themselves** (an exercise's name, a plan's sets, the day's note; `client/common/use-draft.ts`) save when they are
left, and when the page is left, closed or put in the background with something typed. What is typed stays while the page
reads again, a field nobody typed in shows what is saved, and one left as it was sends nothing. A refused text goes back to
what is saved, the reason above.

The open page is in the URL, so a reload, a bookmark or the phone's back button keeps it (`client/app/router.ts`, no library):
`/` Today, `/training`, `/history`, `/more`, `/more/<plan|skills|exercises|foods|profile|supplements|data|settings|about>`,
`/more/skills/<id>` (one skill), `/more/foods/<recipes|combos>`, `/more/exercises/<bands|gyms|equipment>` (`gyms?add=1`: with the form for a first gym open), `/welcome` (the first-run setup, see First run); another day than today on Today and Training is `?date=YYYY-MM-DD`. Opening a page is a
new history entry; another day or another tab of Foods or Exercises replaces it (back leaves the page instead of stepping through days). "Back"
in the header steps back to More when you came from there, and from a skill to the skill you came from. The server (`server/platform/client.ts`) and the service worker answer
every such address with `index.html`; `/api/*` and missing files (e.g. an old `/assets/*.js`) stay 404.

**Today after midnight** (`client/app/today.ts`): which day is today is worked out when the app starts and whenever it comes back to
the front, as a phone keeps it open for days. Back on another day than it was left, Today and Training without a date in
the address show the new day; after less than an hour away, or with something typed and not saved yet (a weigh-in, a food in the add
sheet), they stay on the day they showed, now with its date in the address, so it is named as any other day and the Today link leads to the new one. That date isn't one the person chose: back after another hour or longer away, they
show the new day (a reload in between forgets this). A page on a date the person opened stays there. While the app is in front nothing changes at midnight: what is logged goes on to the day being logged. Left in front
(a window on a computer over night), it goes to the new day by the same rules once nobody has touched it or typed for
an hour. A device that slept may get its first tap or key before that: then the tap only brings the new day and does
nothing else, so that nothing is logged to the wrong day; where the page stays on its day, the tap counts as always.
