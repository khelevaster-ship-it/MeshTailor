# The villager showcase page: how it was made

Working scripts behind the page of 48 villagers at rest (22 Dec 2026), kept so the work is not lost. The page of the tool does not
load them and no check runs them. They expect their working folders in `/tmp/ppl`, `/tmp/shoe` and `/tmp/fs`.

For one person, in order: `jobp.js` (the outfit, made by the tool), `one_rest.sh` (the tool hangs it in the pose:
`tools/hang_in_pose.js`, with the held prop solid, folds eased and no layer showing through), `dress48.js` (shoes, leg wraps, the
stole), `paint.js`, `render.py`, `page_rest.py`. The first scripts that hung the clothes (`posedrape.js`, `tuck.js`, `unspike.js`)
became `pose_core.js` on 25 Dec 2026 and are gone from here.

`armcheck.py` measures every posed arm against its own elbow (off the hinge, or the hand rolled too far); run it before hanging
clothes. `backs.sh` draws people from another side, `spike.js` lists stretched cloth, `crookx.js` counts cloth cut by a prop.

Still in `render.py` only: fur brushed outward round a hood, and pressed flat under a cloak.
