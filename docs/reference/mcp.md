# MCP adapter

- `mcp/` — the MCP adapter: a local MCP server for Claude Code (README.md, "Use it with Claude"), run by Node from a
  checkout (`node mcp/server.ts`; type-checked with `mcp/tsconfig.json`, the server's settings; not in the image). It
  reaches one person's data through the API only, as any program with an API token does (see [API tokens](api-tokens.md)), so each rule stays where the routes check it; it imports only `mcp/`, `shared/` and packages
  (`@modelcontextprotocol/sdk`, `zod`; `scripts/architecture.test.ts` checks it). `server.ts` the start (stdio; what
  stops it goes to stderr, exit 1), `adapter.ts` the configuration and the tools a token gets, `api.ts` the requests
  (JSON, `Authorization: Bearer`, `X-Pumpernickel: 1` on a change; an answer that isn't 2xx throws with its status and
  the server's `{ error }`; a redirect is not followed, as fetch would make a POST a GET without its body and leave the
  token out on another origin: it throws, naming where to and that `PUMPERNICKEL_URL` should be that address; one not
  answered within 30 s throws, saying so), `tools.ts` the list of the tools, from `food-tools.ts` (foods, recipes, the
  diary), `training-tools.ts` (training, plans, holidays), `setup-tools.ts` (what training is set up with, below) and
  `skill-tools.ts` (the skills, below), and `tool.ts` what a tool is made of. From the environment: `PUMPERNICKEL_URL` (needed:
  http or https) and `PUMPERNICKEL_TOKEN` (optional: without it, a server with `AUTH=none`). With a token the start
  asks `GET /api/me/token`: a `read` token gets only the reading tools; 401 (wrong, revoked or expired), 404 (a server
  that takes no tokens) or no answer stops the start with what to do; the token is never shown. Without one it asks
  `GET /api/me`: 401 (a server that wants a token) stops the start, saying to make one with `api-token`; no answer
  stops it too. The tools, each one route of the token's list (`tokenRoutes`): `whoami` (`GET /api/me`),
  `search_foods`, `get_food`, `list_recipes`, `get_recipe`, `get_day` (reading); `create_food`, `update_food` (only
  the fields given; of the nutrients only those given: it reads the food first, as the route takes them whole),
  `archive_food` (`DELETE /api/your-foods/:id`: archived, or deleted if never used), `create_recipe`, `update_recipe`,
  `log_food`, `update_entry`, `delete_entry`. Training: `get_training_day` (`GET /api/days/:date`), `list_exercises`,
  `list_muscle_groups`, `list_bands`, `list_gyms`, `get_sessions` (an exercise's), `get_records`, `get_week` (`GET
  /api/weeks/:date`), `list_plans`, `get_plan` (by its id, a holiday's too), `list_holidays` (reading);
  `create_exercise` (`POST /api/exercises`, `groupIds` left out: none, `equipment` left out: not said) and
  `copy_exercise` (`POST
  /api/exercises/:id/copy`); `log_sets` (the sets done, `PUT /api/days/:date/exercises/:exerciseId`, then each set
  given, `PUT …/sets/:setNumber`, whole: a field left out is none; then the day read back, answering the exercise's
  entry), `log_climbs` (the boulders of a session, each colour given whole, `PUT …/climbs/:colourId`: a count left out is 0;
  answers the same entry), `skip_exercise`, `unskip_exercise`, `set_effort` (`rpe` null: `DELETE`; without `exerciseId` the day's
  effort of the rest, `0`; an exercise without `ownEffort` is refused, nothing sent), `set_day_note`, `remove_extra` (`DELETE /api/days/:date/exercises/:exerciseId`),
  `swap_exercise` and `undo_swap` (`PUT` and `DELETE …/exercises/:exerciseId/instead/:insteadId`; the first answers the entry of the one swapped in),
  `add_plan_entry`, `update_plan_entry` and `delete_plan_entry` (each names its plan, `planId`, needed: the usual one
  and a holiday's are told apart; the change and the delete read the plan first and refuse an entry not in it, nothing
  sent; the change sends the whole entry with only the fields given changed), `order_plan_day`, `create_holiday`,
  `update_holiday` (only the fields given: it reads the holidays first; an unknown one refused, nothing sent; no tool
  swaps: `update_plan_entry` takes another `exerciseId`, and what you usually have is a setting, which no token reads),
  `delete_holiday` and `keep_apart` (`apart` true: `PUT /api/holidays/:id/apart/:exerciseId`, false: `DELETE`). A
  change that answers nothing (204) answers what it did (`{ skipped: true }`, `{ rpe }`, `{ deleted: true }`, …).
  Their input schemas (zod) are those of the routes (names, types, a real date (`isDate`), the meal keys, no unknown
  field), and refuse what a route would take as something other than asked: `foodId` with `refId` (the route takes
  `refId`), `amount` with `portionName` (the diary takes the portion, a recipe the amount), `portionCount` without
  `portionName` (ignored: `update_entry` with only it would change nothing), a colour given twice to
  `log_climbs`, a set of `log_sets` that isn't one of the sets done (`setNumber` 1 to `setsDone`, once each: the route drops a detail of a set not done); the values the
  server checks, and a refusal is a tool error with its message. Only `log_sets` and
  `log_climbs`, which send a request per set or colour, check each one's values first, with the shared rules
  (`setLimits`, `bandLimits`, `maxClimbs`: reps 0–9,999, kg −500–1,000, up to 3 bands, 0–99 boulders), so a value the server would refuse leaves nothing half written; one refused anyway (a band that isn't
  yours, the server unreachable) is a tool error saying how many sets are done now, which sets were noted and which
  not, and to correct that set and call it again with all the sets (repeating sets the same values, adding nothing); so
  with the colours of `log_climbs`.
  Retrying: every change but an adding one sets what it says (sets done, a set whole, a skip, an entry or holiday
  whole), so the same call again changes no more; the adding ones (`log_food`, `create_food`, `create_recipe`,
  `add_plan_entry`; `create_holiday` again is refused as overlapping, `create_exercise` and `copy_exercise` as a name
  taken) add again, and their descriptions say to look first after an error without an answer. Each description says
  the rules the model needs (per 100 g or ml, a recipe's nutrients from its ingredients and its "Portion", snapshots,
  archiving, dates in the server's time zone; kg always, also when the app shows lb, and as added to the body for
  `bodyweight` exercises; a holiday's plan on its dates and keeping apart; editing the plan of today or later, a
  holiday's while on holiday); annotations: `readOnlyHint` on the readers; `destructiveHint` on every
  change but the adding ones (`add_library_exercises` and `create_gym` too) and `skip_exercise`, as MCP means it (what
  takes something away or replaces it:
  `update_food` the portions and barcodes, `update_recipe` the ingredients, `update_entry` the amount; `log_sets` drops
  a set's details with a lower sets done and replaces those given, `log_climbs` a colour's row; a note, an effort, a plan entry, a day's order, a
  holiday's dates replaced; a food archived, a skip, an entry, a holiday, a switch taken away); `idempotentHint` on
  every change but the adding ones. Tests:
  `adapter.test.ts` (a fake `fetch`, through the SDK's client in memory: each tool's request, answers and refusals,
  the scopes, the start, a redirect, `log_sets` and `log_climbs` failing part way; `createApi` with a fake signal for the 30 s),
  `server.test.ts` (`node mcp/server.ts` over stdio against a `testApp` on a free port with a real token: a recipe
  made, read, logged and its ingredient archived; a holiday made with dips kept apart and changed in its week only,
  its dips logged (3 × 15 and 13 at body weight), "Last time" on holiday and back home; the start without
  `PUMPERNICKEL_URL`), and training set up (exercises of the library, one changed and linked, a gym, the equipment, a
  swap on holiday, the check-in), and a skill followed whose step is planned, reached and moved on from.
  Setting training up (`setup-tools.ts`): `list_library`, `get_library_exercise` (with its how-to and its easier and
  harder variation) and `suggest_swaps` (`swapsFor`, as Training's Swap: with the holiday's equipment on its dates, else
  the usual; `equipment` given comes before both) read the library in `shared/training/`, not a route, and ask the
  server for what is the person's: `GET /api/exercises`, `/api/settings` (the language of its names; automatic:
  English), and for a swap `/api/groups` and the day. `add_library_exercises` (`POST /api/setup/starter` with
  `exercises`; it answers yours, and those not added as one of that name is linked to nothing), `update_exercise`
  (`PUT /api/exercises/:id`: it reads the exercise first for what the route needs every time, and sends only the
  fields given besides; helping groups that are none of its groups, or all of them, are refused, as the route would put
  them right by itself), `link_exercise` (`PUT /api/exercises/:id/library`), `create_gym`, `update_gym` (it reads the gym first; a
  colour missing in `colours` is refused, nothing sent), `get_training_settings` and `update_training_settings`
  (`/api/settings`, of which they show and take only `equipment`, `restTimer` and `secondarySets`) and `get_check_in`
  (`GET /api/check-in/:date`).
  The skills (`skill-tools.ts`): `list_skills` (`GET /api/skills`), `get_skill` (`GET /api/skills/:id`, without the
  line the app draws), both with the skill's `group`, `buildsOn` and `opens` from `shared/`, `follow_skill` (`follow` false: `DELETE`) and `move_step` (`POST /api/skills/:id/step`, with
  `from` or `weekdays`, not both). The server names steps and needs by their library ids; the answers here add the names
  in the language of the settings, which is read first, and what a target counts (`measure`, `perSide`).
