---
name: run-app
description: Run Pumpernickel on a throwaway instance with made-up data, sign in, screenshot a page phone-sized and read its console. Use to look at a screen or a flow in the real app, to check a UI change in a browser, or to review one.
---

# Run the app and look at it

A throwaway instance is the built app (`server/main.ts`, as in production) on 127.0.0.1 only, on a free port, with a
fresh temporary data folder and a made-up admin. It sees none of the shell's settings, so never `data/` or anyone's
real data. Several can run at once, from one checkout too: each builds the app into its own folder. Run every command
from the repository's root.

The start removes the folders of instances whose pids have all ended, so it assumes one pid namespace: in a sandbox
with a pid namespace of its own that shares `/tmp` with others, run the script with a `TMPDIR` of its own (`--keep` is
not enough: it spares your folder, not others' from your start).

## 1. Start it

Start it with Bash's `run_in_background`:

```sh
node scripts/dev-instance.ts --seed
```

- `--seed`: the first run done and six weeks of made-up data (weigh-ins, the Full body plan's sets, meals, supplements;
  its last training day up to today under way). Leave it out to see the first run itself.
- `--no-build`: serve the checkout's `dist/` instead of a build of its own (quicker; `npm run build`, `npm run e2e`
  and `npm run screenshots` replace that `dist/`, also while it is served).
- `--port N`: that port instead of a free one. `--keep`: the data folder stays after the stop. `--help`: the usage.

Wait until its output file has a line starting `Ready:` or `Failed:`, at most 100 s a time:

```sh
timeout 100 bash -c 'until grep -qE "^(Ready|Failed):" <output file>; do sleep 2; done'; grep -E "^(Ready|Failed):" <output file>
```

No line yet: run the same wait again. With `--seed` it takes about 45 s on an idle machine, minutes on a busy one: the
build, the server, then the seeding in a headless Chromium. `Failed: <why>` means it stopped and left nothing behind; the lines before it show the build's or
the server's errors. After `Ready: <url>` come the sign-in, the data folder (with the server's `server.log`), a
screenshot command and the two pids.

## 2. Look at a page

The `Look:` line gives the command for the training day under way, writing to the system's temporary folder. Any page
goes, with the PNG in your scratchpad:

```sh
node scripts/shot.ts '<url>/training?date=<YYYY-MM-DD>' <scratchpad>/training.png
```

It signs in as the made-up admin, opens the page in a phone-sized Chromium (Pixel 7, English (UK), Europe/Berlin),
waits until the network is quiet and writes the screen. `--full-page` takes the whole page; `--signed-out` the sign-in
page. It prints, also when the page fails to load:

- `At:` the address the page ended up at. Another one than asked means the app moved on: `/welcome` is the first run
  (an instance without `--seed`).
- `Console:` every console message, uncaught error and failed request, or `nothing.`

Open the PNG with the Read tool. Done when you have looked at the image and the console lines and can say what the
page shows. The pages and their `?date=` are listed at the top of `client/app/router.ts`.

The `Sign in:` line's one-time link signs a browser in once, within 15 minutes: for a person, or a browser tool.

## 3. Ask the API

Sign in with a cookie jar, then send what the client sends: `Content-Type: application/json` on every write (a write
without it gets 403 from the CSRF guard).

```sh
curl -s -c <scratchpad>/jar -H 'Content-Type: application/json' -d '{"username":"anna","password":"rye bread every morning"}' <url>/api/auth/login
curl -s -b <scratchpad>/jar <url>/api/days/<YYYY-MM-DD>
curl -s -b <scratchpad>/jar -X PUT -H 'Content-Type: application/json' -d '{"setsDone":3}' <url>/api/days/<YYYY-MM-DD>/exercises/<exerciseId>
```

The routes and their bodies are in the spec, `docs/reference/` (its index: `docs/reference.md`). The server's errors show in the instance's output too.

## 4. Stop it

```sh
kill <pid>
```

with the first pid of the `Stop:` line: the script's own (the server stops with it). Stop your own instance, by its
pids: other sessions run servers on this machine too. Done when the output ends with `Stopped; the data folder is
gone.` and `ps -p <pid>,<server pid>` lists neither.

## 5. If the script was killed anyway

The server ends with its script however the script ends, `kill -9` too; a build under way runs to its end. The next
start removes the folder of an instance that is gone. To clean up at once, list the instances' records (the pids of
their script, their server, and their build's process group while it builds):

```sh
for record in "$(node -p 'os.tmpdir()')"/pumpernickel-instance-*/instance.json; do echo "$record $(cat "$record")"; done
```

For your own instance (its folder from the `Folder:` line): `kill <server pid>` if `ps -p <server pid>` still lists
it, `kill -- -<build pid>` if its record has a build and `pgrep -g <build pid>` lists any, then `rm -rf <folder>`. Done
when neither lists anything, `ss -ltnp | grep :<port>` shows nothing and the folder is gone.
