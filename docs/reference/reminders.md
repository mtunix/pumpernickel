# Reminders

Optional, off by default (More → Settings → Reminders). Push messages via [ntfy](https://ntfy.sh): subscribe
to the topic (default `training`) in the ntfy app.

- Settings (`reminder_settings`, one row per person): on/off, ntfy server (empty = `NTFY_URL` of the server), topic, "No weigh-in
  by" (default 10:00) and "Nothing logged by" (default 20:00); an empty time switches that reminder off. "Send test
  message" posts one right away, by what is saved (so it waits for Save).
- **Which ntfy servers**: `NTFY_URL`'s, and those the admin lists in `NTFY_SERVERS` (their addresses, comma-separated;
  compared by origin: scheme, host and port), such as the household's own on the LAN. Another is refused when saved
  (400 "This server may not send to that ntfy server: ask the admin to add it to NTFY_SERVERS."), and a server saved
  while listed and listed no more gets nothing (no reminder, the test message 400 as well); the reminders can
  still be switched off with it, not on. Else anyone signed in
  could make the server POST to any address of its network (a router's page, …) and learn what came back. A failed
  test message says only that ntfy could not be reached (502 "Could not reach ntfy at <server>."), never what the
  server answered or why; the log has that. A typo in `NTFY_URL` or `NTFY_SERVERS` (no http(s) address) stops the start.
- The messages are in the stored language (More → Settings; `auto` → English). A title that isn't plain ASCII
  ("Ernährungstagebuch", a time of day named "Frühstück") is sent RFC 2047 encoded, which ntfy decodes.
- The server process checks once a minute (`server/reminders/reminders.ts`): from that time on, if today (local time, `TZ`) has no
  weigh-in, or no diary entry and isn't marked complete, it posts to `<server>/<topic>` (title, text, tag; `Click` =
  `APP_URL` if set, `Authorization: Bearer NTFY_TOKEN` if set and the server is `NTFY_URL`'s: the same origin; a
  server someone typed in never gets the instance's token). Each reminder goes out at most once a day
  (`reminders_sent`). ntfy not reachable: logged once per reminder and day, tried again the next minute, never a crash.
- API: `GET/PUT /api/reminders` (PUT takes the fields to change), `POST /api/reminders/test`.
