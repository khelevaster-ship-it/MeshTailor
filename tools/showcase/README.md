# The villager showcase page: how it was made

Working scripts behind the page of 48 villagers at rest (22 Dec 2026), kept so the work is not lost. The page of the tool does not
load them and no check runs them. They expect their working folders in `/tmp/ppl`, `/tmp/shoe` and `/tmp/fs`.

For one person, in order: `jobp.js` (the outfit, made by the tool), `one_rest.sh` (`posedrape.js` hangs it again in the pose with the
held prop solid; `us.js` and `unspike.js` ease sharp cloak folds on elders; `tuck.js` tucks what shows through from the page's
camera), `dress48.js` (shoes, leg wraps, the stole laid again), `paint.js`, `render.py`, `page_rest.py`.

`armcheck.py` measures every posed arm against its own elbow (off the hinge, or the hand rolled too far); run it before hanging
clothes. `backs.sh` draws people from another side, `spike.js` lists stretched cloth.

Owed: the pose hanging, the cloak rule, the fold easing, the stole and the tucking become rules of the tool, each with a check; the
tucking must then work from every side. Fur brushed outward round a hood, and pressed flat under a cloak, are in `render.py` only.
