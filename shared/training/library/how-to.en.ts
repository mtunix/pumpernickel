// How each library exercise is done, in English: how to set up, the movement, the usual mistake. Our own words, taken
// from nowhere. An exercise counted per side says so, and one that can go wrong how to begin with it. Loaded only when a
// person opens an exercise's info (client/training/exercises/how-to.ts) or asks Claude for it (mcp/setup-tools.ts):
// import it nowhere else, and never statically, or its texts land in a page's chunk. how-to.de.ts says the same in German.
import type { StarterExerciseId } from '../starter/exercises.ts'

export type HowTo = Record<StarterExerciseId, string>

export const howTo: HowTo = {
  // Legs
  'back-squat':
    "Rest the bar on your upper back, feet about shoulder width, and brace your trunk. Sit down until your thighs are about level, then push up through the whole foot. Don't let your heels lift or your knees fall inwards, and set the rack's safety bars just below your lowest point.",
  'goblet-squat':
    'Hold one dumbbell upright against your chest with both hands, feet about shoulder width. Squat down between your knees with your chest up, then stand up again. Keep the weight close: if it drifts forward, your back rounds.',
  'leg-press':
    'Sit with your back and hips flat against the pad, feet shoulder width on the plate. Lower the weight until your knees are bent to about 90 degrees, then press without locking them hard. Going so deep that your hips roll off the pad loads the lower back.',
  'bulgarian-split-squat':
    'Hold the dumbbells at your sides and put the back foot on a bench or chair, the front foot a big step ahead. Lower straight down until the front thigh is about level, then push up through the front foot. Learn it without weight; standing too close to the bench pushes the front heel up. Reps count per leg.',
  'dumbbell-walking-lunge':
    'Hold the dumbbells at your sides and take a long step forward. Lower until the back knee is just above the floor, then push off the front foot straight into the next step. Steps on one line make you wobble: keep the feet hip width apart. Reps count per leg.',
  'leg-extension':
    "Set the seat so your knees line up with the machine's pivot and the pad sits just above your feet. Straighten your legs, hold for a moment, and lower slowly. Swinging the weight up with your hips off the seat takes the work from the thighs.",
  deadlift:
    'Stand with the bar over the middle of your feet, grip it just outside your legs and straighten your back. Push the floor away and keep the bar close to your legs until you stand tall, then lower it the same way. If your back rounds as the bar leaves the floor, it is too heavy.',
  'romanian-deadlift':
    'Stand tall with the bar in front of your thighs, knees slightly bent. Push your hips back and slide the bar down your legs until you feel a stretch behind the thighs, then bring the hips forward again. Reaching for the floor with a round back is the usual mistake: stop where your back stays straight.',
  'leg-curl':
    "Set the machine so your knees line up with its pivot and the pad sits just above your heels. Bend your knees as far as they go, then let the weight back slowly. Don't lift your hips or let the weight drop.",
  'hip-thrust':
    "Sit with your upper back against the long side of a bench and roll the padded bar over your hips, feet flat. Push your hips up until your body is level from shoulders to knees, hold briefly, and lower. Finish by squeezing your glutes, not by arching your lower back, and make sure the bench can't slide.",
  'standing-calf-raise':
    'Stand with the balls of your feet on the edge of the step, shoulders under the pads. Let your heels sink below the step, then rise as high as you can and pause. Short, bouncy reps are the usual mistake.',
  'bodyweight-squat':
    'Stand with your feet about shoulder width, toes slightly out, arms in front for balance. Sit back and down as far as you can with your heels on the floor, then stand up. Push your knees out over your toes instead of letting them fall inwards.',
  'reverse-lunge':
    'Stand tall with your feet hip width apart. Step back and lower until the back knee is just above the floor, then push through the front foot to stand up again. Pushing off the back foot takes the work from the front leg. Reps count per leg.',
  'split-squat':
    "Stand in a long stride with the back heel up; the feet stay there for the whole set. Lower straight down until the back knee is just above the floor, then push up through the front foot. Don't lean onto the back leg. Reps count per leg.",
  'glute-bridge':
    'Lie on your back with your knees bent and your feet flat, close to your hips. Push your hips up until shoulders, hips and knees are in line, squeeze your glutes, and lower slowly. Going higher by arching the lower back adds nothing.',
  'single-leg-calf-raise':
    "Stand on one foot with the ball of it on a step, a hand on the wall for balance. Let the heel sink below the step, rise as high as you can, pause, and lower slowly. Don't pull yourself up with the hand. Reps count per leg.",
  'front-squat':
    'Rest the bar on the front of your shoulders with your elbows high, feet about shoulder width. Squat down with your upper body as upright as you can, then push up. If the elbows drop, the bar rolls forward; practise with the empty bar and set the safety bars.',
  'hack-squat':
    'Stand with your back flat against the pad and your shoulders under the rests, feet a little in front of you. Release the lock, lower until your knees are well bent, then press up without locking them hard. Keep your heels down and your lower back on the pad.',
  'band-squat':
    "Stand on the band with your feet about shoulder width and bring its ends up to your shoulders. Squat down, then stand up against the pull. Check that the band sits under the middle of both feet, so it can't slip off and snap back.",
  'pistol-squat':
    'Stand on one leg with the other stretched out in front, arms forward for balance. Lower slowly as far as your heel stays down, then stand up without swinging. To begin, sit down to a box or hold on to a door frame rather than dropping into the bottom. Reps count per leg.',
  'box-pistol':
    'Stand on one leg in front of a box or chair, the other leg stretched out ahead. Sit down slowly, touch the box lightly and stand up on the same leg. Falling onto the box for the last bit is the usual mistake: take a higher one instead. Reps count per leg.',
  'assisted-pistol-squat':
    'Stand on one leg, the other stretched out in front, and hold on to a post or a door frame ahead of you at chest height. Lower slowly until you sit deep over your heel, then stand up on the same leg. Your hands help only as much as they must: pulling yourself up by the arms is the usual mistake. Reps count per leg.',
  'beginner-shrimp-squat':
    'Stand on one leg, the other knee bent so that its foot is behind you, arms stretched out in front. Lean forward a little and lower until the back knee and toes touch the floor lightly at the same time, then stand up on the front leg. Pushing off with the back toes is the usual mistake. Reps count per leg.',
  'intermediate-shrimp-squat':
    'Stand on one leg, the other knee bent and its foot in the air behind you, arms stretched out in front. Lean forward a little and lower until only the back knee touches the floor lightly, toes still in the air, then stand up. Dropping the last bit onto the knee is the usual mistake: put a folded mat there. Reps count per leg.',
  'shrimp-squat':
    'Stand on one leg and hold the other foot behind you with the hand of the same side, the free arm stretched out in front. Lean forward and lower until the back knee touches the floor softly, then stand up, the front heel always down. Start once you can do it without holding the foot, and stop if your knee hurts. Reps count per leg.',
  'assisted-dragon-squat':
    'Stand on one leg, holding on to a post or a door frame in front of you, the other foot behind. Squat down as the free leg passes behind the standing calf and stretches out on its other side, off the floor, then come back the same way. Turn from the hips, not the knee, let your hands help less over time, and stop if it hurts. Reps count per leg.',
  'elevated-dragon-squat':
    'Stand on one leg on a sturdy box, the other foot behind you. Squat down as the free leg passes behind the standing calf and stretches out on its other side; it may hang below the top of the box, which makes this easier than on the floor. Begin with one or two reps, knee in line with the toes, and stop if it hurts. Reps count per leg.',
  'dragon-squat':
    'Stand on one leg, the other foot behind you, arms wide. Squat down as the free leg passes behind the standing calf and stretches out on its other side, sideways and a little ahead, never touching the floor; then come back the same way. The turn comes from the hips: keep the knee in line with the toes, and stop if it hurts. Reps count per leg.',
  'sissy-squat':
    'Hold on to something steady and rise onto the balls of your feet. Let your knees travel forward and lean back, body in one line from knees to shoulders, then pull yourself up with your thighs. It loads the knees a lot: start with a small range and stop if they hurt.',
  'wall-sit':
    'Lean your back flat against a wall and walk your feet forward. Slide down until your thighs are about level and your knees are above your ankles, then hold and keep breathing. Propping your hands on your thighs is the usual cheat.',
  'forward-lunge':
    'Stand tall with your feet hip width apart. Take a long step forward, lower until the back knee is just above the floor, then push back to the start. A step that is too short lifts the front heel. Reps count per leg.',
  'barbell-lunge':
    'Rest the bar on your upper back as for a squat, feet hip width apart. Step forward, lower until the back knee is just above the floor, then push back up. Learn it with an empty bar, and keep your upper body tall: leaning forward costs you your balance. Reps count per leg.',
  'dumbbell-lunge':
    "Hold the dumbbells at your sides, feet hip width apart. Take a long step forward, lower until the back knee is just above the floor, then push back to the start. Don't let the weights pull your shoulders forward. Reps count per leg.",
  'band-split-squat':
    "Stand in a long stride with the band under the front foot and its ends at your shoulders. Lower until the back knee is just above the floor, then push up through the front foot. Set the band under the middle of the foot, so it can't slip. Reps count per leg.",
  'lateral-lunge':
    'Stand with your feet together. Take a wide step to the side, push your hips back and bend that knee while the other leg stays straight, then push back to the start. Keep the heel of the bent leg down and its knee over the toes. Reps count per leg.',
  'dumbbell-step-up':
    'Hold the dumbbells at your sides and put one whole foot on a box about knee high or lower. Push through that foot until you stand on the box, then lower slowly on the same leg. Bouncing off the lower foot is the usual cheat. Reps count per leg.',
  'sumo-deadlift':
    'Stand wide with your toes turned out and grip the bar between your legs, arms straight down. Push your knees out and the floor away until you stand tall, then lower the bar along the same path. If your hips shoot up first, start with them a little higher and the bar lighter.',
  'trap-bar-deadlift':
    "Stand in the middle of the bar, bend your hips and knees and take the handles with straight arms. Push the floor away until you stand tall, then lower with control. Don't start with a round back or jerk the bar up.",
  'dumbbell-romanian-deadlift':
    'Stand tall with the dumbbells in front of your thighs, knees slightly bent. Push your hips back and let the weights slide close along your legs until the back of your thighs is stretched, then stand up. It is a hip movement: bending the knees more turns it into a squat.',
  'single-leg-romanian-deadlift':
    'Stand on one leg, knee slightly bent, a dumbbell in one hand or both. Tip forward from the hip while the free leg goes back in line with your body, then stand up again. Keep both hip bones facing the floor, and touch a wall if balance is the limit. Reps count per leg.',
  'band-romanian-deadlift':
    'Stand on the middle of the band and hold its ends, knees slightly bent. Push your hips back until the back of your thighs is stretched, then stand up against the pull. Keep your back straight; the arms only hold on.',
  'good-morning':
    "Rest the bar on your upper back as for a squat, knees slightly bent. Push your hips back and lean forward with a straight back until the back of your thighs is stretched, then stand up. Start with the empty bar, set the rack's safety bars, and go only as low as your back stays straight.",
  'kettlebell-swing':
    'Stand with your feet shoulder width, the kettlebell a little ahead of you, and hike it back between your legs with a straight back. Snap your hips forward so that it floats up to chest height, and let it swing back. The arms only guide it: lifting with them, or squatting instead of folding at the hips, is the usual mistake.',
  'single-leg-glute-bridge':
    "Lie on your back, one foot flat close to your hips, the other leg in the air. Push your hips up until shoulders, hips and knee are in line, then lower slowly. Don't let the free side of the hips sink. Reps count per leg.",
  'hip-abduction-machine':
    'Sit upright with your back against the pad and the cushions at the outside of your knees. Press your legs apart, hold for a moment, and let them come back slowly. Rocking the upper body to move more weight takes it off the glutes.',
  'back-extension':
    'Set the pad just below your hip bones so that you can fold forward freely. Lower your upper body with a straight back, then come up until you are in one line. Stop there: throwing yourself up into an arch is the usual mistake.',
  superman:
    'Lie face down with your arms stretched out ahead. Lift arms, chest and legs a little off the floor, hold for a moment, and lower. Look at the floor instead of throwing your head back; small and slow is enough.',
  // Legs: bridges
  'straight-bridge':
    'Sit with your legs stretched out, hands flat on the floor beside your hips, arms straight. Push your hips up until your body is one line from shoulders to heels, chest open, pause for a second, and lower slowly. Hips that sag are the usual mistake: squeeze your glutes, or bend your knees a little at first.',
  'incline-bridge':
    'Sit in front of a sturdy bench or sofa, feet flat, and lean back until your head and palms rest on it, fingers towards you. Push your hips up and press until your head is clear and your back is one even arch, then lower slowly. Bend the whole back, not only its lower part: take something higher if it pinches.',
  bridge:
    'Lie on your back, feet flat and close to your hips, hands flat beside your head, fingers towards your feet. Push up with arms and legs until your arms are straight and your body is one even arch, then lower slowly, chin to your chest. Your neck never carries weight; skip it if your back or neck hurts.',
  'wall-walk-bridge':
    "Stand an arm's length in front of a wall, your back to it, feet shoulder width. Push your hips forward, bend back and walk your hands down the wall in small steps until they reach the floor in a bridge, then walk back up. Keep breathing and don't rush: start once full bridges with straight arms are easy, and never in socks.",
  'stand-to-stand-bridge':
    'Stand with your feet shoulder width, arms overhead, and push your hips forward. Bend back slowly until your hands meet the floor softly, arms straight, in a bridge; then shift your weight over your feet and come up, hips first, head last. Never fall the last part: walk down a wall until that is easy, and begin on a mat.',
  'nordic-curl':
    'Kneel on something soft with your heels held down by a partner or a heavy object. Lower your straight body as slowly as you can, hands ready to catch you, then pull yourself up again with the back of your thighs. Start with the lowering only, 2 or 3 sets of 3 to 5: too much too soon can strain a muscle.',
  'negative-nordic-curl':
    'Kneel on something soft with your heels held down firmly. Lower your body in one line from knees to head as slowly as you can, catch yourself with your hands, and push back up with them. Bending at the hips makes it easier than it should be; start with 2 or 3 sets of 3 to 5.',
  'sliding-leg-curl':
    "Lie on your back on a smooth floor, heels on a towel, hips up as in a bridge. Slide your heels away until your legs are almost straight, then pull them back in. Don't let your hips sink on the way; if they do, slide out only and set them down.",
  'single-leg-sliding-leg-curl':
    "Lie on your back on a smooth floor, one heel on a towel, the other knee bent above your hips, and lift your hips as in a bridge. Slide the heel away until the leg is almost straight, then pull it back in. Keep your hips up and level; if you can't get back, slide out on one leg and pull in with both. Reps count per leg.",
  'band-leg-curl':
    'Fix the band low, lie face down and loop it around both ankles so that it is already tight. Pull your heels towards your hips, then let them back slowly. Keep your hips on the floor, and check that the anchor holds.',
  'dumbbell-leg-curl':
    'Lie face down on a bench with your knees at its edge and a dumbbell held between your feet. Curl your heels towards your hips and lower slowly, without straightening the knees fully. Start light and have it handed to you if you can: a dumbbell that slips lands on you.',
  'seated-calf-raise':
    'Sit with the balls of your feet on the step and the pad just above your knees. Let your heels sink, then push up as high as you can and pause. Bouncing at the bottom shortens the work: take a second for the stretch.',
  'leg-press-calf-raise':
    'Sit in the leg press with only the balls of your feet on the lower edge of the plate, legs almost straight. Let your toes come towards you, then push the plate away with your feet. Leave the safety catches in: the feet can slip off.',
  'dumbbell-calf-raise':
    "Hold the dumbbells at your sides and stand with the balls of your feet on a step or a thick plate. Let your heels sink, rise as high as you can, pause, and lower slowly. Don't help by bending your knees.",
  'bodyweight-calf-raise':
    'Stand on both feet with the balls of them on a step, a hand on the wall. Let your heels sink below the step, rise as high as you can, pause, and lower slowly. Rolling onto the outside of your feet is the usual mistake: push up over the big toes.',
  'bent-knee-calf-raise':
    'Stand near a wall and bend your knees a little, as if about to sit. Keep them bent at that angle and rise onto the balls of your feet, pause, and lower slowly. If the knees straighten on the way up, the deeper calf muscle has less to do.',
  'band-calf-press':
    "Sit with your legs stretched out and the band around the balls of both feet, its ends in your hands. Point your toes against the pull, pause, and let them come back slowly. Keep the band under the middle of the balls of your feet, so it can't fly off towards you.",
  // Push
  'bench-press':
    "Lie with your eyes under the bar, feet flat, shoulder blades pulled together. Lower the bar to your lower chest with your elbows at about 45 degrees, then press it up. Don't bounce it off your chest; train heavy sets with safety bars or somebody beside you.",
  'dumbbell-bench-press':
    'Lie on the bench with the dumbbells above your chest, shoulder blades pulled together. Lower them beside your chest until your elbows are just below the bench, then press up. Elbows straight out to the sides strain the shoulders: keep them at about 45 degrees.',
  'incline-dumbbell-press':
    'Set the bench to about 30 degrees and hold the dumbbells above your upper chest. Lower them to the sides of your chest, then press up. A steeper bench turns it into a shoulder press.',
  'overhead-press':
    'Stand with the bar on the front of your shoulders, hands just outside them, glutes and stomach tight. Press it straight up past your face until your arms are locked, head through at the top, then lower it. Leaning back to get it up is the usual mistake: take less weight.',
  'dumbbell-shoulder-press':
    'Sit or stand with the dumbbells at shoulder height, palms forward. Press them up until your arms are almost straight, then lower them back to your ears. Keep your ribs down instead of arching your back.',
  'lateral-raise':
    'Stand with light dumbbells at your sides, elbows slightly bent. Raise your arms out to the sides up to shoulder height, then lower slowly. Swinging and shrugging mean it is too heavy.',
  'triceps-pushdown':
    'Stand at the high pulley with your elbows at your sides. Push the handle down until your arms are straight, then let it come up to chest height. Only the forearms move: elbows that wander forward bring the shoulders in.',
  'overhead-triceps-extension':
    "Hold one dumbbell overhead with both hands, elbows pointing forward. Lower it behind your head until you feel a stretch, then straighten your arms. Don't flare the elbows wide or arch your back.",
  dip: 'Support yourself on the bars with straight arms, shoulders down, and lean forward slightly. Lower until your upper arms are about level, then press up. Dropping deeper than your shoulders allow strains them; add weight only once 8 to 12 clean ones go.',
  'push-up':
    'Hands a little wider than your shoulders, body in one line from head to heels. Lower until your chest is just above the floor, elbows at about 45 degrees, then push up. Sagging hips are the usual mistake: tighten stomach and glutes.',
  'pike-push-up':
    'Start in a push-up position and walk your feet in until your hips are high, like an upside-down V. Lower your head towards the floor a little in front of your hands, then push back up. Keep the hips high, or it turns into a push-up.',
  'incline-bench-press':
    'Set the bench to about 30 degrees and lie with your shoulder blades pulled together, feet flat. Lower the bar to your upper chest, then press it up over your shoulders. Lifting your hips off the bench cheats the angle; use safety bars for heavy sets.',
  'close-grip-bench-press':
    'Lie as for the bench press and grip the bar about shoulder width. Lower it to your lower chest with your elbows close to your body, then press up. A grip much narrower than that only strains the wrists; use safety bars for heavy sets.',
  'machine-chest-press':
    "Set the seat so the handles are level with the middle of your chest, back against the pad. Press until your arms are almost straight, then let the handles back slowly. Don't let your shoulders roll forward at the end.",
  'dumbbell-floor-press':
    'Lie on the floor with your knees bent and the dumbbells above your chest. Lower until your upper arms touch the floor gently, pause, and press up. Letting the elbows crash onto the floor is the usual mistake.',
  'dumbbell-fly':
    "Lie on a bench with the dumbbells above your chest, elbows slightly bent. Open your arms in a wide arc until you feel a stretch across the chest, then bring them together the same way. Start light, and don't go lower than your shoulders are comfortable with.",
  'cable-fly':
    'Stand between two high pulleys, one foot ahead, arms open and elbows slightly bent. Bring your hands together in front of your chest in a wide arc, then open slowly. If the elbows bend and straighten, it has become a press.',
  'machine-fly':
    'Set the seat so your hands are at chest height and keep your back against the pad. Bring the handles together in front of your chest, hold briefly, and open slowly. Stop opening where your shoulders are still comfortable.',
  'incline-push-up':
    'Put your hands on a table or a bench, body in one line. Lower your chest to the edge, then push up. The higher your hands, the easier it is; whatever you lean on must not slide away.',
  'knee-push-up':
    'Kneel with your hands a little wider than your shoulders, body in one line from head to knees. Lower your chest to just above the floor, then push up. Leaving the hips behind in the air is the usual mistake.',
  'wall-push-up':
    "Stand at arm's length from a wall and put your hands on it at chest height, a little wider than your shoulders, body in one line. Bend your elbows until your face is just in front of the wall, then push back to straight arms. Hips that sag forward are the usual mistake; the farther away your feet, the harder it gets.",
  'decline-push-up':
    'Put your feet on a chair or a step and your hands on the floor, body in one line. Lower until your face is just above the floor, then push up. With the feet higher the lower back sags easily: keep your stomach tight.',
  'narrow-push-up':
    "Take a push-up position with your hands under your chest, closer than your shoulders. Lower with your elbows along your body, then push up. If your wrists don't like the hands touching, set them a little wider.",
  'archer-push-up':
    'Take a push-up position with your hands far apart, fingers turned out. Lower towards one hand while the other arm goes straight, then push back to the middle. The straight arm should only help a little; keep your hips level. Reps count per side.',
  'incline-one-arm-push-up':
    'Put one hand on a sturdy table or bench under your chest, the other behind your back, feet wide apart, body in one line. Lower your chest to the edge with your elbow close to your body, then push up. If your hips turn away, take something higher and go lower over the weeks; it must not slide. Reps count per arm.',
  'one-arm-push-up':
    'Take a push-up position with your feet wide, one hand under your chest and the other behind your back. Lower with your elbow close to your body, then push up. Your body turns away if it is too hard: begin with the hand on a table. Reps count per arm.',
  'band-push-up':
    'Lay the band across your upper back and hold its ends under your palms. Lower as in a push-up, then push up against the pull. Check that both ends are firmly under your hands before the first rep.',
  'ring-push-up':
    "Hang the rings just above the floor and take a push-up position on them, arms straight, body in one line. Lower until your hands are beside your chest, the rings close to your body, then push up. Rings that drift outwards are the usual mistake: hang them higher if you can't keep them in, that makes it easier.",
  'rto-push-up':
    'Take a push-up position on low rings and turn them out until your palms face ahead, arms straight. Lower until your hands are beside your chest, then push up and turn the rings out fully again at the top. Bent elbows up there are the usual mistake: lock them, start with a few reps, and stop if your elbows hurt.',
  'pseudo-planche-push-up':
    'Take a push-up position with your hands beside your waist, fingers turned out a little, and lean forward until your shoulders are well ahead of your hands. Lower your chest to just above the floor without losing that lean, then push up. Drifting back on the way up is the usual mistake; warm up your wrists, and stop if they hurt.',
  'ring-dip':
    'Support yourself on the rings with straight arms, rings close to your body, and get steady first. Lower until your upper arms are about level, then press up and turn the rings out a little. Start once bar dips are easy, with the rings low enough to put your feet down.',
  'negative-dip':
    'Step or jump up to straight arms on the bars, shoulders down. Lower yourself as slowly as you can, 3 seconds at first and later about 7, then step up again. Stop when your upper arms are about level: going deeper strains the shoulders.',
  'straight-bar-dip':
    'Jump up onto a bar, preferably a low one, and support yourself on straight arms, the bar at your hips, hands a little wider than your shoulders. Lean forward and lower, elbows pointing back, until the bar touches your lower chest, then push up. Keep the bar close to you all the way; if you tip over it, let your legs hang slightly in front.',
  'support-hold':
    "Step or jump up onto the bars and hold yourself on straight arms, hands beside your hips, legs hanging down. Push your shoulders away from your ears, lock your elbows and keep breathing. Sinking down between your shoulders is the usual mistake: step off when you can't stay tall.",
  'ring-support-hold':
    'Hang the rings a little above hip height, step up and hold yourself on straight arms, the rings close beside your hips, palms facing each other. Push your shoulders down, lock your elbows and keep the rings still. If they drift outwards or shake, put your toes on the floor: start with a few seconds.',
  'rto-support-hold':
    'Go into a support hold on the rings, arms straight, shoulders down. Turn the rings out until your palms face forward, keep them close to your hips but off your body, and hold. Bending the elbows to turn further is the usual mistake: turn less, start once you hold the plain one for 30 seconds, and stop if your elbows hurt.',
  'bench-dip':
    'Put your hands on the edge of a bench or chair behind you, feet on the floor ahead. Bend your elbows straight back and lower until they are at about 90 degrees, then press up. Going deeper strains the front of the shoulders; keep your back close to the bench.',
  'arnold-press':
    'Sit with the dumbbells in front of your shoulders, palms towards you. Press up while you turn your palms forward, then turn them back on the way down. Turning everything at the very start misses the point: spread it over the whole way.',
  'machine-shoulder-press':
    "Set the seat so the handles are level with your shoulders, back against the pad. Press up until your arms are almost straight, then lower slowly. Don't slide down in the seat to press with your chest.",
  'band-overhead-press':
    'Stand on the band and hold its ends at your shoulders, palms forward. Press up until your arms are straight, then lower slowly against the pull. Keep your stomach tight instead of leaning back.',
  'elevated-pike-push-up':
    'Put your feet on a chair or box, hands on the floor, hips high above your shoulders. Lower your head towards the floor slowly, then push up. Whatever your feet stand on must not slide, and a cushion under your head is a good idea at first.',
  'negative-handstand-push-up':
    "Kick up into a handstand against a wall, hands a little wider than your shoulders, a firm cushion under your head. Lower yourself for about 5 seconds until it touches lightly, then bring your feet down instead of pressing up. Never drop onto your head: start once you can hold a handstand at the wall for 30 seconds, and stop when you can't slow the way down.",
  'handstand-push-up':
    'Kick up into a handstand against a wall, hands a little wider than your shoulders, stomach tight. Lower slowly until your head touches lightly, then press up. Never drop onto your head: start once elevated pike push-ups are easy and you can hold the handstand for 30 seconds, and put a firm cushion there.',
  'deep-handstand-push-up':
    "Put your hands on two sturdy boxes or blocks, shoulder width, and walk your feet up a wall until your chest faces it, body straight. Lower slowly, elbows pointing to the wall, head between the blocks, until your shoulders are at hand height, then press up. Start once you can do 5 on the floor, with low blocks that can't tip, as deep as your head allows.",
  'freestanding-handstand-push-up':
    'Hold a free handstand, hands shoulder width. Lower slowly, shoulders moving forward, until your head touches lightly in front of your hands, the three making a triangle, then press back up to a steady handstand. Start once you hold one for 30 seconds and can do 5 at the wall; turn out sideways rather than drop onto your head.',
  'wall-walk':
    "Start in a push-up position with the soles of your feet at a wall. Walk your feet up it and your hands towards it in small steps until your chest is near the wall, then walk back down just as slowly. Keep your stomach tight so that your back doesn't sag, and head back while you still have the strength for the way down.",
  'chest-to-wall-handstand':
    "Walk up a wall as in a wall walk, until your hands are about a hand's length from it and only your toes touch it. Push the floor away, shoulders up to your ears, body in one line, and keep breathing. Don't let your back arch; hold for only a few seconds at first, and walk down before your arms get tired.",
  'handstand-kick-up':
    'Put your hands on the floor 15 to 30 cm from a wall, shoulder width, arms straight, one foot ahead of the other. Swing the back leg up and push off with the front one, so softly that your heels only tap the wall, pause, and come down one leg at a time. First learn the way out: take one hand off and land sideways, as in a cartwheel.',
  'handstand-toe-pull':
    "Walk up a wall into a chest-to-wall handstand, hands about 20 cm from it, shoulders up to your ears, only your toes touching. Shift your weight towards your fingers until both feet come off, balance for 2 to 3 seconds, fingers pressing into the floor, then let the toes touch again. Don't push off with them; know how to turn out sideways.",
  'freestanding-handstand':
    'With space all around, kick up softly into a handstand, hands shoulder width, fingers spread, arms straight. Push the floor away, body in one line, and balance with your hands: fingers press when you tip towards your back, the heels of your hands when you tip the other way. Be able to turn out sideways first, as in a cartwheel.',
  'dumbbell-front-raise':
    'Stand with light dumbbells in front of your thighs. Raise your arms straight ahead up to shoulder height, then lower slowly. Leaning back to swing them up is the usual mistake.',
  'cable-lateral-raise':
    "Stand sideways to a low pulley and hold the handle in the far hand. Raise your arm out to the side up to shoulder height, then lower slowly. Don't lean away or shrug to help. Reps count per arm.",
  'band-lateral-raise':
    'Stand on the band and hold its ends at your sides, elbows slightly bent. Raise your arms out to the sides up to shoulder height, then lower slowly. The pull is strongest at the top, so take a light band instead of stopping halfway.',
  'rear-delt-fly':
    'Hold light dumbbells and lean forward with a straight back until your upper body is almost level. Raise your arms out to the sides, then lower slowly. Pulling the elbows back turns it into a row: keep the arms wide.',
  'machine-reverse-fly':
    'Sit facing the pad with the handles at shoulder height. Open your arms out to the sides and back, hold briefly, and return slowly. Keep your shoulders away from your ears.',
  'band-pull-apart':
    'Hold the band in front of you at shoulder height, arms straight, hands about shoulder width. Pull it apart until it touches your chest, then let it back slowly. Arching your back and shrugging do the work for you: stay still.',
  'prone-y-raise':
    'Lie face down with your arms stretched out ahead like a Y, thumbs up. Lift your arms by pulling your shoulder blades down and back, hold briefly, and lower. Keep your forehead near the floor instead of lifting your chest.',
  'band-face-pull':
    'Fix the band at about face height and hold it with both hands, arms straight. Pull it towards your face with your elbows high and your hands ending beside your ears, then let it back slowly. Leaning back or low elbows make it a row; check the anchor first, as the band points at your face.',
  'barbell-upright-row':
    'Stand with the bar in front of your thighs, hands about shoulder width. Pull it up along your body, elbows first, to the height of your lower chest, then lower. Higher and narrower pinches many shoulders: stop before it does.',
  'dumbbell-shrug':
    'Stand with heavy dumbbells at your sides, arms straight. Lift your shoulders straight up towards your ears, hold for a moment, and lower all the way. Rolling the shoulders adds nothing.',
  'skull-crusher':
    'Lie on a bench with the bar above your chest, hands about shoulder width. Bend only your elbows and lower the bar slowly to just behind your forehead, then straighten your arms. Start light, keep your thumbs around the bar, and have somebody beside you for heavy sets.',
  'triceps-kickback':
    'Lean forward with a straight back, upper arms along your body, elbows bent. Straighten your arms behind you, hold briefly, and bend them again. If the upper arms swing along, the weight is too heavy.',
  'cable-overhead-triceps-extension':
    'Stand with your back to the pulley, hands on the rope behind your head, elbows forward. Straighten your arms, then let them bend until you feel a stretch. Take a small step ahead and keep your stomach tight, or the cable pulls you into an arch.',
  'band-triceps-pushdown':
    'Fix the band above head height and hold it with your elbows at your sides. Push down until your arms are straight, then let it come up slowly. Keep the elbows where they are, and check the anchor first.',
  'bodyweight-triceps-extension':
    "Put your hands on the edge of a table or a sturdy counter, step back, body in one line. Bend only your elbows and bring your forehead towards your hands, then straighten your arms. The lower the edge, the harder: start high, and make sure it can't tip.",
  // Push: planches
  'planche-lean':
    'Take a push-up position with straight arms, fingers pointing ahead or slightly out. Lean forward until your shoulders are well ahead of your hands, push the floor away so that your upper back rounds, and hold. Bent elbows and sagging hips are the usual mistakes: lean less; warm up your wrists, and stop if a wrist or an elbow hurts.',
  'frog-stand':
    'Squat down, put your hands flat on the floor shoulder width, and rest your knees against the outside of your bent upper arms, just above the elbows. Lean forward until your feet lift off, and balance with your fingers. Look at the floor a little ahead of your hands, and put a cushion there: if you tip over, it is onto your face.',
  'tuck-planche':
    'Squat with your hands on the floor or on two sturdy supports, shoulder width, arms straight. Lean forward until your feet lift off, knees drawn to your chest but not resting on your arms, hips as high as your shoulders, and hold. Bent elbows are the usual mistake: start with a few seconds, and stop if a wrist or an elbow hurts.',
  'advanced-tuck-planche':
    'From the tuck planche, flatten your back and move your knees away from your chest until your thighs point straight down, shins folded back. Hold with straight arms, hips level with your shoulders, and lean further forward to stay in balance. If your hips drop or your back rounds, go back to the tuck; stop if a wrist or an elbow hurts.',
  'straddle-planche':
    'From the advanced tuck planche, lean further forward and stretch both legs out behind you, level and as wide apart as you can. Hold with straight arms, body level from shoulders to toes. Hips that sag or bend are the usual mistake: the wider your legs, the easier it is; start with 1 or 2 seconds, and stop if a wrist or an elbow hurts.',
  planche:
    "Lean forward on straight arms until your whole body floats, one level line from shoulders to toes, legs together. Push the floor away, stomach and glutes tight, and keep breathing. Don't bend your arms or your hips: close a straddle planche bit by bit over months, start with 1 or 2 seconds, and stop if a wrist, an elbow or a shoulder hurts.",
  // Pull
  'barbell-row':
    'Hold the bar just outside your legs and lean forward with a straight back and slightly bent knees. Pull it to your stomach, then lower it with control. Standing up a little more with every rep is the usual mistake: hold the angle.',
  'one-arm-dumbbell-row':
    "Lean one hand on a bench or a sturdy chair, back straight and almost level, the dumbbell in the other hand. Pull it towards your hip, elbow close to your body, then let it hang down. Don't turn your upper body to get it up. Reps count per arm.",
  'lat-pulldown':
    'Fix your thighs under the pad and grip the bar a little wider than your shoulders. Pull it to your upper chest by bringing your elbows down, then let it up until your arms are long. Leaning far back turns it into a row; never pull it behind your neck with force.',
  'seated-cable-row':
    'Sit with your feet against the plate, knees slightly bent, back upright. Pull the handle to your stomach and your shoulder blades together, then let your arms go long. Rocking back and forth moves the weight without your back doing the work.',
  'face-pull':
    'Set the pulley to about face height and hold the rope with both hands. Pull it towards your face with your elbows high until your hands are beside your ears, then let it back slowly. Too much weight turns it into a row: stay light.',
  'biceps-curl':
    'Stand with the dumbbells at your sides, palms forward. Bend your elbows and bring the weights to your shoulders, then lower until your arms are straight. Swinging from the hips or moving the elbows forward does the work for you.',
  'hammer-curl':
    'Stand with the dumbbells at your sides, palms facing each other. Bend your elbows without turning your hands, then lower slowly. Keep the elbows at your sides and the wrists straight.',
  'pull-up':
    'Hang from the bar with palms facing away, hands a little wider than your shoulders. Pull your shoulders down first, then your chest towards the bar until your chin is over it, and lower to long arms. Kicking and half reps are the usual mistakes.',
  'chin-up':
    "Hang from the bar with palms facing you, hands about shoulder width. Pull until your chin is over the bar, then lower to long arms. Don't stop short at the bottom, and keep your legs still.",
  'band-external-rotation':
    'Fix the band at elbow height, stand sideways to it and hold it in the far hand, elbow bent at your side. Turn your forearm outwards, then let it back slowly. A rolled towel between elbow and body keeps the elbow in place. Reps count per arm.',
  'dumbbell-bent-over-row':
    'Hold two dumbbells and lean forward with a straight back and slightly bent knees. Pull both towards your hips, then lower until your arms are long. Shoulders creeping up to the ears is the usual mistake.',
  'chest-supported-row':
    'Set the bench to about 30 to 45 degrees and lie on it face down, dumbbells hanging. Pull them towards your hips and your shoulder blades together, then lower. Keep your chest on the pad: that is what it is for.',
  't-bar-row':
    "Stand over the bar with one end fixed in a corner or a holder, back straight, knees slightly bent. Pull the loaded end to your chest, then lower until your arms are long. Don't stand up a little with each rep.",
  'machine-row':
    'Set the seat so the handles are level with your lower chest, chest against the pad. Pull your elbows back and your shoulder blades together, then let the handles go forward slowly. Pushing away from the pad only helps the weight, not your back.',
  'band-row':
    "Sit with your legs out and the band around your feet, or fix it at stomach height. Pull its ends to your stomach, hold for a moment, and let your arms go long slowly. Set the band at the middle of your feet, best with shoes on, so it can't slip off.",
  'inverted-row':
    'Set a bar in a rack at about hip height and hang under it, body in one line, heels on the floor. Pull your chest to the bar, then lower to long arms. Sagging hips are the usual mistake; a higher bar makes it easier.',
  'elevated-row':
    'Set a bar in a rack a little above hip height, hang under it on straight arms and put your heels on a chair or box, so that your body is one level line. Pull your chest to the bar, then lower to long arms. Sagging hips are the usual mistake: tighten your glutes, or put your feet lower.',
  'archer-row':
    'Hang under a bar at about hip height, hands far apart, body in one line, heels on the floor. Pull your chest to one hand, that elbow close to your body, while the other arm stays straight and slides out along the bar, then lower to the middle. Bending the straight arm turns it into a wide row. Reps count per side.',
  'one-arm-row':
    'Hang under a bar at about hip height with one hand above your chest, feet flat and wide apart, body in one line, the free hand on your stomach. Pull your shoulder blade back, then your elbow past your ribs until your chest is near your hand, and lower slowly. Stay as square as you can, though a small turn is fine; a higher bar is easier. Reps count per arm.',
  'table-row':
    "Lie under a heavy, sturdy table and hold its edge, body in one line, heels on the floor. Pull your chest to the edge, then lower slowly. Test first that the table can't tip over; bent knees make it easier.",
  'ring-row':
    "Hold the rings, lean back with straight arms and walk your feet forward, body in one line. Pull the rings to the sides of your chest, then lower to long arms. The flatter you hang, the harder it gets; don't lead with your hips.",
  'negative-pull-up':
    'Step or jump up until your chin is over the bar, palms facing away. Lower yourself as slowly as you can down to long arms, 3 seconds at first and later about 7, then step up again. Dropping through the last part is the usual mistake: control it to the end.',
  'band-assisted-pull-up':
    "Loop the band around the bar and put a foot or knee in it. Pull until your chin is over the bar, then lower to long arms. Step out carefully with a hand on the bar, as the band snaps up; don't bounce in it at the bottom.",
  'neutral-grip-pull-up':
    'Hang from two parallel handles, palms facing each other. Pull your elbows down to your sides until your chin is over your hands, then lower to long arms. Keep your shoulders away from your ears at the bottom.',
  'weighted-pull-up':
    'Hang the weight on a belt or wear a vest, and start from long arms. Pull until your chin is over the bar, then lower with control. Begin once 8 to 10 clean ones go without weight, and add in small steps; half reps with more weight are no progress.',
  'chest-to-bar-pull-up':
    'Hang from the bar with palms facing away, hands a little wider than your shoulders. Pull hard, elbows down and back, and lean back slightly until the bar touches your chest, then lower to long arms with control. Kicking or craning your neck to get there is the usual mistake: end the set when your chest no longer reaches it.',
  'false-grip-pull-up':
    'Hold the rings in a false grip: wrists bent over them, so that each ring lies across the heel of your hand. Hang with long arms, palms facing each other, pull until the rings are at your chest, then lower without losing the grip. End the set when a wrist slips off; begin with short hangs, and stop if a wrist or an elbow hurts.',
  'archer-pull-up':
    "Hang with your hands far apart. Pull up towards one hand while the other arm goes straight, then lower and stay in control. Learn it with the other arm helping as much as it needs, and don't twist to get over the bar. Reps count per side.",
  'assisted-one-arm-pull-up':
    'Hang a towel over the bar; hold the bar with one hand, palm towards you, and the towel lower down with the other. Pull until your chin is over the bar, the towel hand helping as little as it can, then lower to a long arm. The lower you hold the towel, the less it helps; do few reps, and stop if an elbow hurts. Reps count per arm.',
  'negative-one-arm-pull-up':
    'Step up until your chin is over the bar, hold it with one hand, palm towards you, and take the other hand off. Lower yourself for about 7 seconds down to a long arm, then step up again. Where you would drop, let the other hand help; few reps with long rests are enough, and stop if your elbow hurts. Reps count per arm.',
  'one-arm-pull-up':
    'Hang from the bar by one hand, palm towards you, the free arm beside your body. Pull your shoulder down first, then pull until your chin is over the bar, and lower with control. Your body turns a little: keep your stomach tight rather than swing, start once slow negatives are clean, and stop if your elbow hurts. Reps count per arm.',
  'scapular-pull-up':
    'Hang from the bar with straight arms. Pull only your shoulder blades down, so that your body rises a little, hold briefly, and let yourself sink again. Bending the elbows is the usual mistake: the arms stay long.',
  'tuck-front-lever':
    'Hang with straight arms, hands about shoulder width, and pull your shoulders down. Draw your knees to your chest, lean back until your hips are as high as your shoulders, and hold. Bent elbows are the usual mistake: keep your arms straight, start with holds of about 5 seconds, and stop if your elbows hurt.',
  'advanced-tuck-front-lever':
    'From the tuck front lever, flatten your back and move your knees away until your thighs point straight up. Hold with straight arms, shoulders pulled down and hips level with them. If your back rounds or your hips sink, go back to the tuck: start once you can hold that for 15 seconds, and stop if your elbows hurt.',
  'one-leg-front-lever':
    'From the advanced tuck front lever, stretch one leg out in line with your body and pull the other knee to your chest. Hold with straight arms, shoulders pulled down and hips level with them. If your hips sink or tip to one side, end the set; start with a few seconds, and stop if your elbows hurt. Seconds count per leg.',
  'straddle-front-lever':
    'From the advanced tuck front lever, stretch both legs out level, as wide apart as you can. Hold with straight arms, shoulders pulled down; the usual mistake is letting your hips sink below them. The wider your legs, the easier it is: start wide with a few seconds, close them a little over the weeks, and stop if your elbows hurt.',
  'front-lever':
    "Hang with straight arms, pull your shoulders down and raise your body until it is one level line from shoulders to toes, legs together. Tighten your stomach and glutes, hold and keep breathing. Don't let your hips sink or your elbows bend: start with 1 or 2 seconds once you hold a straddle or one-leg lever for 10, and stop if your elbows hurt.",
  // Pull: back levers
  'german-hang':
    'Hang from a low bar, draw your knees in and roll backwards between your arms until your feet point to the floor behind you. Let your hips sink slowly, arms straight, as far as your shoulders allow, and hold. A stretch is fine, pain is not: keep your toes on the floor at first, and put your feet down to get out.',
  'skin-the-cat':
    'Hang with straight arms, hands about shoulder width. Draw your knees to your chest and roll slowly backwards between your arms, past the upside-down hang, into a German hang; then pull yourself back the same way to the start. Go no lower than you can come back from, without swinging: start once you hold a German hang for 30 seconds without pain.',
  'tuck-back-lever':
    'Hang, draw your knees to your chest and roll backwards between your arms, past the upside-down hang, until your back is level and you face the floor. Hold there, arms straight behind you, knees tucked, hips as high as your shoulders. Do it only with a pain-free German hang: start with about 5 seconds, and stop if an elbow or a shoulder hurts.',
  'advanced-tuck-back-lever':
    'From the tuck back lever, flatten your back and move your knees away from your chest until your thighs point straight down. Hold, face to the floor, arms straight behind you, hips as high as your shoulders. If your hips sink or your back rounds, go back to the tuck; stop if an elbow or a shoulder hurts.',
  'straddle-back-lever':
    'From the advanced tuck back lever, stretch both legs out behind you, level and as wide apart as you can. Hold, face to the floor, arms straight behind you, glutes tight. Legs that hang down from the hips are the usual mistake: start wide with a few seconds, close them a little over the weeks, and stop if an elbow or a shoulder hurts.',
  'back-lever':
    "Hang upside down with a straight body, then lower it slowly backwards until it is one level line from shoulders to toes, face to the floor, arms straight behind you. Tighten stomach and glutes, legs together, hold and breathe. Don't drop into it: start with 1 or 2 seconds once you hold the straddle for 8, and stop if an elbow or a shoulder hurts.",
  'lock-off-hold':
    'Pull up, or step up, until your elbows are at about 90 degrees or your chin is over the bar. Hold that position still, shoulders down, and keep breathing. End the hold when you begin to sink, and step down rather than dropping into long arms.',
  'straight-arm-pulldown':
    'Stand facing the high pulley, a step back, leaning forward slightly, arms almost straight. Bring the bar down in an arc to your thighs, then let it up slowly. Bending the elbows makes it a triceps exercise.',
  'band-lat-pulldown':
    "Fix the band high and sit or kneel under it, an end in each hand, arms long. Pull your elbows down to your sides, then let the band up slowly. Check the anchor first, and don't lean back.",
  'dumbbell-pullover':
    "Lie on a bench and hold one dumbbell above your chest with both hands, elbows slightly bent. Lower it in an arc behind your head until you feel a stretch, then bring it back. Hold it securely and start light; don't arch your lower back to get further.",
  'sliding-floor-pulldown':
    'Lie face down on a smooth floor, arms stretched out ahead, a towel under your body. Press your hands or forearms into the floor and pull your body forward to them, then push back slowly. If your shoulders creep up to your ears, pull them down first.',
  // Pull: muscle-ups
  'negative-muscle-up':
    'Step up to a support on the bar: arms straight, the bar at your hips. Lower to the bottom of a dip, then, bar close to your chest, bring your elbows below it and lower on to long arms, about 5 seconds in all. You drop where the elbows turn under: brake there, at first on a low bar with your feet on the floor, and stop if a shoulder or an elbow hurts.',
  'bar-muscle-up':
    'Hang from the bar with palms facing away, hands a little wider than your shoulders. Pull fast until the bar is at your lower chest, lean over it as both elbows turn above it, then press up to straight arms. One elbow going first strains the shoulder: begin once you can do 10 clean pull-ups, 10 dips and slow negatives.',
  'ring-muscle-up':
    'Hang from the rings in a false grip, wrists bent over them. Pull the rings to your chest, keep them close and lean your shoulders forward over them as your elbows go up behind you, then press up to straight arms. Rings that drift away are the usual mistake; begin once false-grip pull-ups, ring dips and slow negatives are clean.',
  'barbell-curl':
    'Stand with the bar in front of your thighs, palms forward, hands about shoulder width. Bend your elbows and bring it to your shoulders, then lower until your arms are straight. Leaning back to get it moving is the usual mistake.',
  'cable-curl':
    'Stand at the low pulley with your elbows at your sides, palms forward. Bend your elbows up to your shoulders, then lower slowly against the pull. Keep the elbows still and take a step back, so the weight never rests.',
  'incline-dumbbell-curl':
    'Lie back on a bench at about 45 to 60 degrees and let your arms hang straight down. Curl the dumbbells without moving your upper arms, then lower all the way. It needs less weight than standing curls; elbows drifting forward take the stretch away.',
  'concentration-curl':
    "Sit with your legs apart and lean your elbow against the inside of your thigh, the dumbbell hanging. Curl it to your shoulder, pause, and lower until the arm is straight. Don't rock with your upper body. Reps count per arm.",
  'preacher-curl':
    'Lay your upper arms flat on the pad, armpits at its upper edge. Curl the bar, then lower it slowly until your arms are almost straight. Dropping it into straight elbows is what goes wrong here: start light and stay slow.',
  'band-curl':
    'Stand on the band and hold its ends, palms forward, elbows at your sides. Bend your elbows up to your shoulders, then lower slowly. Letting the band snap back wastes half of it.',
  'reverse-curl':
    'Hold the bar with palms facing down, hands about shoulder width. Bend your elbows and bring it up, wrists straight, then lower slowly. If your wrists bend, take less weight than for normal curls.',
  'cable-external-rotation':
    'Set the pulley to elbow height, stand sideways and hold the handle in the far hand, elbow bent at your side. Turn your forearm outwards, then let it back slowly. Stay light: turning the whole body means it is too heavy. Reps count per arm.',
  'side-lying-external-rotation':
    'Lie on your side with the upper elbow bent and resting on your body, a light dumbbell in that hand. Turn your forearm up, then lower it slowly. Keep the elbow on your body; a very light weight is plenty at first. Reps count per arm.',
  'band-external-rotation-90':
    'Fix the band in front of you at about stomach height and raise your elbow to shoulder height at the side, forearm forward. Turn your forearm up without moving the elbow, then let it back slowly. Learn the version with the elbow at your side first, and take a light band. Reps count per arm.',
  'band-internal-rotation':
    "Fix the band at elbow height, stand sideways to it and hold it in the near hand, elbow bent at your side. Turn your forearm across your stomach, then let it back slowly. Don't roll the shoulder forward. Reps count per arm.",
  'cable-internal-rotation':
    'Set the pulley to elbow height, stand sideways and hold the handle in the near hand, elbow bent at your side. Turn your forearm across your stomach, then let it back slowly. The elbow stays at your side; turning the trunk is cheating. Reps count per arm.',
  'cuban-press':
    'Stand with very light dumbbells and lift your elbows out to shoulder height, forearms hanging. Turn your forearms up, then press overhead, and go back the same way. Do it slowly: if you have to swing through the turn, it is too heavy.',
  'scaption-raise':
    'Stand with light dumbbells, thumbs up. Raise your arms halfway between front and side, up to shoulder height, then lower slowly. Keep your shoulders down instead of shrugging.',
  'prone-w-raise':
    'Lie face down with your elbows bent beside your ribs, so that your arms form a W. Lift arms and hands off the floor and pull your shoulder blades down and together, hold briefly, and lower. The chest stays down; throwing the head back is the usual mistake.',
  // Core
  plank:
    'Rest on your forearms, elbows under your shoulders, body in one line from head to heels. Tighten stomach and glutes, hold, and keep breathing. End the set when your hips sag or rise.',
  'side-plank':
    "Lie on your side and rest on your forearm, elbow under your shoulder, feet on top of each other. Lift your hips until your body is in one line and hold. Don't let the hips sink or turn forward. Seconds count per side.",
  'dead-bug':
    'Lie on your back, arms up, hips and knees bent to 90 degrees. Lower one arm and the opposite leg towards the floor, come back, then do the other two. Keep your lower back pressed to the floor: if it lifts, go less low. Reps count per side.',
  'hanging-knee-raise':
    'Hang from the bar with your shoulders pulled down. Bring your knees up to your chest and roll your hips up at the end, then lower slowly. Swinging is the usual mistake: wait until you hang still.',
  'hollow-hold':
    'Lie on your back, press your lower back into the floor and lift your shoulders and straight legs a little. Stretch your arms overhead and hold, breathing calmly. If your back comes off the floor, raise your legs or bend your knees.',
  'bird-dog':
    "Kneel on all fours, hands under your shoulders, knees under your hips. Stretch out one arm and the opposite leg until they are level, hold briefly, then the other two. Don't arch your back or tip your hips to the side. Reps count per side.",
  'ab-wheel-rollout':
    'Kneel on something soft with the wheel under your shoulders, stomach tight and hips tucked. Roll forward as far as your back stays straight, then pull back. A sagging lower back is what goes wrong: start with a short way, for example up to a wall.',
  'standing-ab-wheel-rollout':
    'Stand with your feet hip width, bend down and set the wheel on the floor in front of them, arms straight, stomach and glutes tight, hips tucked. Roll out until your body is one long line just above the floor, then pull the wheel back to your feet, hips up. A sagging lower back is what goes wrong: at first roll towards a wall that stops you.',
  'plank-pull-through':
    'Take a push-up position with your feet wide, a dumbbell beside one hand. Reach under your body with the other hand and pull it across, then change hands; each pull is one rep. The hips should hardly move: widen your feet or take less weight.',
  'band-pallof-press':
    "Fix the band at chest height, stand sideways to it and hold it at your chest with both hands. Press it straight ahead, hold for a moment without letting it turn you, and bring it back. Step further away to make it harder, but don't lean. Reps count per side.",
  'cable-pallof-press':
    'Set the pulley to chest height, stand sideways to it and hold the handle at your chest with both hands. Press it straight ahead, hold for a moment without turning, and bring it back. If your hips shift, take less weight. Reps count per side.',
  'turkish-get-up':
    'Lie on your back, one arm holding the kettlebell straight up, the knee on that side bent. Come up over the elbow and hand of your free arm, then over one knee, to standing, eyes on the weight, then go back step by step. Learn the steps without a weight first, or with a shoe balanced on your fist. Reps count per side.',
  crunch:
    'Lie on your back with your knees bent, hands at your temples or on your chest. Roll your shoulders off the floor, breathe out, and lower slowly. Pulling on your head with your hands is the usual mistake.',
  'reverse-crunch':
    'Lie on your back with your hips and knees bent, hands beside you. Roll your hips off the floor and bring your knees towards your chest, then lower slowly. Swinging the legs does the work for you.',
  'mountain-climber':
    'Take a push-up position with your hands under your shoulders. Bring one knee to your chest, change legs, and find a steady pace. Keep your hips level with your shoulders: the faster you go, the more they rise.',
  'sit-up':
    'Lie on your back with your knees bent and your feet flat. Roll up one part of your back at a time until you sit, then roll down slowly. Jerking up with your arms or neck is the usual mistake.',
  'weighted-sit-up':
    'Lie on your back with your knees bent and hold the dumbbell against your chest. Roll up until you sit, then roll down slowly. Add weight only once 15 to 20 without it go without a jerk.',
  'cable-crunch':
    'Kneel under the high pulley and hold the rope beside your head. Curl your ribs towards your hips, then come up slowly. The hips stay where they are: sitting back on your heels only moves the weight.',
  'lying-leg-raise':
    'Lie on your back, legs together, hands beside you or under your hips. Raise your legs until they point up, then lower them slowly as far as your lower back stays on the floor. If it arches, bend your knees or stop higher.',
  'hanging-leg-raise':
    'Hang from the bar with your shoulders pulled down, legs together. Raise your almost straight legs to hip height or higher, then lower slowly. If you need a swing, go back to knee raises.',
  'toes-to-bar':
    'Hang from the bar with your shoulders pulled down, legs together. Raise your almost straight legs and roll your hips up until your toes touch the bar between your hands, then lower slowly. Swinging is the usual mistake: wait until you hang still, and bend your knees a little if the back of your thighs is too tight.',
  'foot-supported-l-sit':
    'Sit with your legs stretched out in front, hands on the floor beside your hips or on two sturdy supports, elbows locked. Press your shoulders down until your hips lift off, only your heels stay on the floor, and hold. Keep as little weight on the heels as you can; hunched shoulders are the usual mistake.',
  'tuck-l-sit':
    'Sit with your hands on the floor beside your hips, or on two sturdy supports. Press your shoulders down, lift your hips with your knees drawn to your chest, and hold. Bent elbows are the usual mistake: lock them.',
  'one-leg-l-sit':
    'Put your hands on the floor beside your hips, or on two sturdy supports, elbows locked and shoulders pressed down. Lift your hips, stretch one leg out level in front of you, draw the other knee to your chest, and hold with both feet in the air. If the straight leg drops, end the set rather than lean back. Seconds count per leg.',
  'l-sit':
    'Put your hands on the floor beside your hips, or on two sturdy supports, elbows locked and shoulders pressed down. Lift your hips and hold your straight legs level in front of you. If they drop, pull one knee in; warm up your wrists first.',
  'straddle-l-sit':
    'Sit with straight legs wide apart, hands flat on the floor in front of you, between your thighs and close to your body. Lock your elbows, lean forward a little and press down until hips and both legs float, and hold with the knees straight. If your feet stay down, practise lifting only the legs; warm up your wrists first.',
  'v-sit':
    'Go into an L-sit, hands beside your hips on the floor or on two sturdy supports, elbows locked, shoulders pressed down. Lean back a little, push your hips forward and raise your straight legs together until they point up at 45 degrees or more, and hold. Bent knees are the usual mistake: it takes supple hamstrings as much as strength, so stretch them too.',
  // Core: dragon flags
  'tuck-dragon-flag':
    'Lie on a sturdy bench and hold its edge behind your head. Draw your knees to your chest and roll up until only your shoulders and upper back rest on it, then lower slowly with a straight back, knees tucked, until your hips almost touch. Your weight stays on your shoulders, never on your neck; if your back arches, lower less far.',
  'one-leg-dragon-flag':
    'Lie on a sturdy bench, hold its edge behind your head and raise your body until only shoulders and upper back rest on it, one leg straight in line, the other knee at your chest. Lower in one piece until your hips almost touch, then raise it again. Bending at the hips is the usual mistake; never roll onto your neck. Reps count per leg.',
  'negative-dragon-flag':
    'Lie on a sturdy bench, hold its edge behind your head, roll up with bent knees and stretch until your body points up in one line, resting on shoulders and upper back. Lower it in one piece for about 5 seconds until it lies on the bench, then roll up again. If your hips bend or your back arches, go back to one leg; keep off your neck.',
  'dragon-flag':
    'Lie on a sturdy bench, hold its edge behind your head and raise your straight body until only shoulders and upper back rest on it. Lower it in one line from shoulders to toes until it hovers just above the bench, then raise it again without a swing. If your hips bend or your lower back arches, end the set; never roll onto your neck.',
  'side-plank-hip-dip':
    "Take a side plank on your forearm, elbow under your shoulder. Lower your hips until they almost touch the floor, then lift them a little above the line. Don't turn your upper body forward. Reps count per side.",
  'copenhagen-plank':
    'Lie on your side and put your upper leg on a bench or chair, forearm on the floor under your shoulder. Lift your hips and the lower leg and hold your body in one line. Start with the knee on the bench and a few seconds: with only the foot on it, it pulls hard on the groin. Seconds count per side.',
  'russian-twist':
    'Sit with your knees bent and lean back with a straight back until your stomach tightens. Turn your shoulders to one side, then to the other; each turn is one rep. Moving only the arms is the usual mistake: the ribs turn with them.',
  'suitcase-carry':
    "Pick up one heavy dumbbell with a straight back and hold it at your side. Walk with short, calm steps and stay as upright as if both hands were full. Don't lean to the other side. Seconds count per side.",
  'dumbbell-side-bend':
    "Stand tall with a dumbbell in one hand, the other hand on your hip. Bend straight to the side of the weight, then come up again. Don't lean forward, and don't take a second dumbbell: it only balances the first. Reps count per side.",
  'cable-wood-chop':
    'Set the pulley high and stand sideways to it, both hands on the handle, arms almost straight. Pull it down across your body to the other hip, turning with your hips and trunk, then return slowly. Pulling with the arms alone is the usual mistake. Reps count per side.',
  'band-wood-chop':
    "Fix the band high, stand sideways to it and hold it with both hands. Pull it down across your body to the other hip, turning with your trunk, then return slowly. Let the back foot turn along, so that the knee doesn't twist. Reps count per side.",
  // Core: human flags
  'vertical-flag':
    'Stand side-on to a fixed upright pole or wall bars, the far hand above your head, the near one below it at hip height, arms straight. Pull with the upper arm, push hard with the lower one and kick up until you are upside down beside the pole, hips above your shoulders, feet touching nothing, and hold. Come down before the lower arm gives way. Seconds count per side.',
  'tuck-flag':
    "From the vertical flag, draw both knees to your chest and lower your hips slowly to the side until your trunk is level, chest facing sideways. Hold with straight arms, the upper one pulling, the lower one pushing. Don't jump into the level position; start with a few seconds, and stop if a shoulder or an elbow hurts. Seconds count per side.",
  'one-leg-flag':
    'From the vertical flag, lower your trunk to level, one leg straight in line with it, the other knee drawn to your chest. Hold with straight arms, the upper one pulling, the lower one pushing, chest facing sideways. If your hips sag or turn, tuck both knees again; stop if a shoulder or an elbow hurts. Seconds count per side.',
  'straddle-flag':
    'From the vertical flag, spread your straight legs wide, one towards the ceiling, one towards the floor, and lower until your trunk is level. Hold with straight arms, the upper one pulling, the lower one pushing. The wider your legs, the easier it is: start with a few seconds, and stop if a shoulder or an elbow hurts. Seconds count per side.',
  'human-flag':
    'From the vertical flag, lower your straight body slowly, legs together, until shoulders, hips and feet are one level line, chest facing sideways. The upper arm pulls, the lower one pushes, both straight; keep breathing. Sagging hips are the usual mistake: start with 1 or 2 seconds, train both sides, and stop if a shoulder or an elbow hurts. Seconds count per side.',
  // Grip and climbing
  'dead-hang':
    'Hang from the bar with straight arms, hands about shoulder width, thumbs around it. Hold and breathe calmly, shoulders a little active instead of right up at your ears. Step down when your grip goes rather than falling off.',
  'max-hang':
    'For climbers with a year or two of regular training, and only well warmed up. Hang from an edge of about 20 mm for some 10 seconds, shoulders active, fingers half bent, thumb not over them, and let go before you slip. Start with your feet on a chair, add weight in small steps, rest about 3 minutes between hangs, and stop at any pain in a finger.',
  'farmers-carry':
    'Pick up two heavy dumbbells with a straight back and stand tall. Walk with short, quick steps, shoulders back, for the planned time. Set them down with bent knees instead of letting them pull you over.',
  'reverse-wrist-curl':
    'Rest your forearms on your thighs or a bench, palms down, hands over the edge. Lift the backs of your hands as far as they go, then lower slowly. It takes less weight than you think: the forearms stay down.',
  bouldering:
    'Warm up for 10 to 15 minutes with easy boulders. Then climb what you came for, with a few minutes of rest between hard tries, and end while you still climb cleanly; note each boulder once, not every try. Check that the mat is clear, climb down where you can, and land on both feet with soft knees.',
  'light-hang':
    'Put your hands on a big, comfortable edge and leave your feet on the floor. Shift weight onto your fingers until you feel a light pull, hold, and let go. It should feel easy and never hurt: with more than about half your weight it is another exercise.',
  'hangboard-repeater':
    'For climbers with a year or two of regular training, and only well warmed up. Hang for 7 seconds from an edge you can hold with good form, rest for 3, and repeat that 6 times for one set (log its 42 seconds of hanging), then take a few minutes off. Start with your feet on a chair, and end the set when your fingers open or anything hurts.',
  'pinch-block-lift':
    'Hang the weight on the block and hold it between your thumb and fingers, wrist straight. Lift it a little off the floor with a straight back and hold. Warm up with light lifts, and set it down before it slips. Seconds count per hand.',
  'plate-pinch':
    'In each hand, take one or two plates between your thumb and fingers, smooth sides out, at your sides. Hold them with straight fingers for the planned time. Keep your feet out from under them, and set them down before they slip.',
  'wrist-curl':
    'Rest your forearms on your thighs or a bench, palms up, hands over the edge. Let the dumbbells roll down to your fingertips, then curl your fingers and wrists up. Lifting the forearms is the usual mistake.',
  'wrist-pronation-supination':
    'Rest your forearm on your thigh or a table and hold a light dumbbell at one end, like a hammer. Turn it slowly to the inside, back up, and to the outside. Only the forearm turns; hold it nearer to the weight to make it easier. Reps count per hand.',
  'wrist-push-up':
    'Kneel with your palms on the floor under your shoulders, arms straight. Push the heels of your hands up until you rest on the fingers and their base, then lower slowly. Start with little weight on your hands, and stop if a wrist hurts.',
  'finger-extension':
    'Put a rubber band around all five fingertips, hand relaxed. Open your fingers as wide as you can, hold for a moment, and close them slowly. Letting the band pull them shut is the usual mistake. Reps count per hand.',
}
