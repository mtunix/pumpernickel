# Exercise figure

Each library exercise shows an anatomical figure doing it, in its info (`client/training/exercises/ExerciseInfo.tsx`): a
body of named muscles and tendons that do what they do in the exercise, the ones it trains lit, with its equipment. No
pictures or films are stored: the figure is worked out and drawn on the device, so it can be turned and works offline.

This file is what the figure keeps to, and how to add or change a movement. The code is in `client/training/figure/`.

## In the app

- It stands above the how-to text, in the app's light or dark colours, and starts to play once every other of its poses
  is there, while the rest is still worked out; until then it stands in the first one. **Pause** and **Play** are on it. A device set to less motion shows it standing
  until Play.
- Dragging sideways (or the arrow keys) turns it; a tap on a muscle lights that one alone and names it, in the app's
  language, and a tap beside it lights the trained ones again.
- The muscles the exercise trains most are red, those that help orange. In a per-side exercise only the working side's
  (`one`); of the obliques the side that holds the trunk up (`flank`: the lower one in a side plank, the one away from a
  weight in one hand).
- A worker (`poses.worker.ts`, two of them) works the poses out, so the page stays quick; it holds all movements and is
  cached on install, like the other chunks. The page draws them with WebGL 2, its edges smoothed, only while the figure
  is in sight and only when the picture changes, with fewer pixels when the chip can't keep up. Closing the info frees both.
- Without WebGL 2 or workers, when the chip gives up, or for an exercise this version has no figure for, there is no
  figure, and the text stays.

## What a movement keeps to

- It does what the how-to text says (`shared/training/library/how-to.en.ts`), with good form, the way a careful coach would
  show it, and never shows the mistake the text warns of.
- It could be done for real. `node scripts/figure.ts check <id>` finds what couldn't: something that must touch hovers;
  body, equipment and floor go through each other; a joint bends farther than it does; the weight isn't over what the
  figure stands on; a cable changes its length; a band is slack, or runs through the body; a bone flips; a
  joint jerks as it is played (its speed changes by more than 0.8 m/s from one fiftieth of a second to the next). All of
  them are errors.
- The equipment is what the exercise needs (`needs`), at its real size, held the way it is held, resting on something or
  held by someone. A band is tight all the time. A cable runs over its wheels to plates that rise by as much as it is
  pulled out. A machine's handles, pads and levers turn about its pivots and move the weight.
- The muscles lit are the ones the library names: `main` for its primary groups, `help` for its secondary ones, narrowed to
  the parts that do the work (the rear deltoid for a reverse fly).
- The view shows the movement at a glance, and the muscles that work: from the side or half ahead for most, from behind for
  most of the back; equipment doesn't hide the movement. A movement of the hands or the shoulders alone fills the picture
  (`frame`), and a muscle that lies deep shows through what is in front of it (`through`: the subscapularis, which turns the
  arm inwards).
- Where the how-to asks for a pause ("hold briefly"), the figure rests at the turning point (`rest`, about 1 s; else 0.25 s).

## Room and units

Metres and degrees. x is ahead of the figure, y up, z to its right; the floor is y = 0. Sides: `s` is 1 for its right, -1
for its left. The figure is 1.80 m tall: thigh 0.43, shin 0.43, upper arm 0.30, forearm 0.25, wrist to a fist's middle
0.075; hip joints 0.088 and shoulder joints about 0.17 from the middle; the shoulders 0.49 above the hip joints along the
spine.

`yaw` is where it is looked at from: 90 ahead of it, 0 from its right, 180 from its left, -90 from behind; 30 to 40 is its
right side, half ahead. `pitch` is how far from above.

## Movement

`Move` (`types.ts`) says each field. Its `pose(t)` gives the body at t = 0…1:

- `rep`: 0 is the start, 1 the turning point, and back the same way. The way out is slow and the way back quicker (a squat
  goes down, then up).
- `lift`: the same, but the way out is the work: quick out, slow back (a row, a curl, a pull-up, a raise).
- `hold`: a position held; use `breath: t`, move nothing else (or a few millimetres).
- `loop`: goes round, t = 1 is t = 0 again: walking, legs that change sides. Walking stays on the spot: the foot on the
  floor slides back evenly while the figure goes on. Where the way back isn't the exercise
  (a negative: lowered slowly, then stepped up again), it is a loop too, most of its round the slow way down.
- `path`: there and back over a long way with stations in between (a get-up): 0 to 1 is the way there.

How fast t runs is not up to `pose`: the player spreads a movement over its time by how far the body really goes
(`pace.ts`), with a soft start and end, so no stretch of it is rushed through and nothing needs easing again. Only a loop
keeps its own time: there t runs evenly. Let quantities change smoothly: `mix(a, b, t)` for what goes evenly, `smooth(t)`
for what starts and ends softly; no jumps, no `t > 0.5 ?`, and no `Math.max(0, …)` where it cuts a way off at once. A leg
or an arm that comes straight snaps the last bit: let the hips follow the foot, keep the knee a little bent, and take
`within` (`stance.ts`) for a hand at arm's length.

The drawing blends between `keys` poses (24; a path 40), spread by the same way, so a bone may turn at most about 25 degrees
from one to the next: give a long movement or a quick loop more.

`rest` is how long it stays at the turning point, where the how-to asks for a pause.

Equipment must have the same pieces, in the same order, with as many points, at every t.

## Pose

- `pel` is the middle between the hip joints, `p` the trunk's lean (0 upright, 90 face down, -90 on the back). `bend`
  curls the spine ahead, `twist` turns the chest to its right against the hips, `side` bends it to its right. `turn` and
  `roll` turn the whole body: `roll: 90` lies on its right side. `k.R(v)` turns a direction of the body's own plane (x
  ahead, y towards the head, z right) into the room, for rolled bodies.
- `head` is the head's own lean like `p`. Keep the neck in line with the trunk unless the text says otherwise: near `p`
  lying or in a plank, 0.3 to 0.8 of `p` when leaning ahead.
- Arms: either `hand` (where the hand is) and `elbow` (which way the elbow points), or `arm`: the directions of upper arm
  and forearm. `hand` is best when something holds the hand's place (a bar, a floor), `arm` for curls and raises.
  `k.sh(s)` is the shoulder joint, `k.B(x, y, z)` a point of the trunk (x ahead of the spine, y above the hip joints).
- Legs: either `foot` (`plant(s, [x, 0, z])` in `stance.ts`: on the ground under the ankle; `heel` lifts the heel over the
  ball; `onBall` for an edge) and `knee`, or `leg`: the directions of thigh and shin, with `flex` (0: foot square to the
  shin, 40 to 60: toes pointed).
- `palm` is which way the palm faces, needed always. `point` turns the hand against the forearm (a bent wrist, a flat hand
  on the floor: the way its fingers point). `axis` is the way the bar runs through the fist.
- Grips: `bar` (default): a fist round something, `hand` is the bar's middle in it. `flat`: an open hand, `hand` is the
  wrist, 0.022 above what the palm lies on. `tips`: `hand` is where the fingertips' pads are, for edges and pinches, with
  `fingers` (the bend of the three joints), `thumb: 1` across from them and `rad` half of what is between.
- Shoulder blades: `blade` + apart, - together (rows end near -17, pushes at 0 to +3), `drop` metres down (shrug: -0.03).
  They already follow the arm.
- A turned forearm: keep `forearm turn` and `upper arm turn` (`check --notes`) within what an arm does; most oddly twisted
  arms come from an `elbow` that points the wrong way. Overhead, `upper arm turn` is where the elbow points: 0 out, 90
  ahead, -90 back, and straight up it goes no farther back than -75.

### Heights of the hip joints (`pel` y) over what the body rests on

Checked to the millimetre by `check`, so start from these and correct:

| Position | Height | Lean and rest |
| --- | --- | --- |
| Standing | 0.927 (knees just soft) | ankles at 0.073 |
| On the back, legs long | 0.148 | `p: -93, head: -91, nod: -0.003` |
| On the back, knees up | 0.143 | the same |
| Face down | 0.108 | `p: 87.5` |
| Sitting upright, thighs level | 0.105 | leaning back 20 degrees: 0.134 |
| On its right side | 0.184 | `roll: 90`; the shoulder needs 0.249 |
| Kneeling | knee joint at 0.059 | toes pointed or `onBall` |
| On the forearms | elbow joint at about 0.036 | upper arm straight down |

## Equipment

`gear.ts` has the barbell, dumbbell, kettlebell, benches, step, wall, table, chair, pull-up bar, plate, rings, cable
station with handle, bar and rope, weight stack, band and anchor; `box`, `rod`, `disc` and `line` make the rest (machines). Give
pieces that move as one the same `part`; parts that touch on purpose, like a lever in its pivot, name each other in `joins`.
Use `dumbbell(k.hands[i], k.hold[s].axis)` so a thing sits in the hand that holds it. What the figure holds up has `kg`, for
its balance. Only what stands on the floor, and what is joined to that, holds the figure up: hands on a barbell don't. When a
cable, a band, a strap, a wall, a bar it hangs from or a machine's pad holds the figure, say so in `held`.

`touch` names, by part of the body, what it rests on or holds on to all through (or `[['floor', 0, 0.4]]`: from t to t).
Name all of it: feet, hips, back, head, knees, forearms, a hand on the hip (`'thigh R'`, `'hips'`).

A step (a lunge, walking) is a controlled fall: say when in `steps`, and only then may the weight be anywhere between both
feet instead of over the one on the floor. So is a foot coming down out of a handstand, and the kick up into one once the
last foot has pushed off: the weight is then between the hands and the foot in the air. A roll off the back onto an elbow or the seat is carried by its own swing: say
when in `swing`, and for that moment the weight may be up to 10 cm beside what the figure lies on. So is the last bit of
bending back from standing until the fingers land: the hands catch it. The way down to there is slow and over the feet.

By itself an arm goes 62 degrees behind the chest (`armBehind`). Where the body hangs from arms behind it and its weight
stretches the shoulders farther (a German hang), say so with `stretched`: then it may be 80.

## Working on one

```sh
node scripts/figure.ts check <id> [--steps 12] [--notes]
node scripts/figure.ts shot <out.png> <id> <id>@0.5 <id>@1 <id>@1,90 <id>@1,-60,10,3,0.6,0.3 [--dark]
```

`npm run figures:check` checks them all, in several processes (CI does too); it is too long for `npm test`, which only sees
that every library exercise has a figure whose lit muscles are the library's (`moves.test.ts`). `check --notes` lists every
joint's range too. Always look at the picture as well: the check can't see that a pose is stiff, a forearm isn't under its
load, a band hangs on nothing, a machine makes no sense or the view hides the work. Look at the start, the middle and the end, from the exercise's own
view and from two others, and zoomed in on hands, feet and every place where body and equipment meet.
