# The game skeleton

MeshTailor carries one ready-made skeleton for human bodies, the **game skeleton**. Any body built on MakeHuman's
13,380 skin points (a MakeHuman or MPFB body, or one made with **New body**) gets it fitted automatically when it is
opened, with its weights, so the dressed figure exports ready to pose. This page is the whole skeleton and its rules,
so you (or your AI helper) can use it in any engine.

Everything here is free to use (MIT, like the rest of MeshTailor).

| File | What it is |
|---|---|
| `skeleton_rules.json` | Every bone (name, parent, kind, rest matrix) and the rules for the shoulders, the twist and the helper bones |
| `tools/skeleton_rules.py` | The rules as short reference code (Python and numpy only), to read or port |
| `game_skeleton.js` | What the page loads: the same bones, their weights on the 13,380 points, the body they were made on |
| `test/skeleton_rules_check.py` | The check that guards the reference code (see "Checks") |

## The bones

125 bones in three kinds. Only the **main** bones are animated. The other two kinds are worked out from them every
frame, so an animation never keys them.

| Kind | Count | Names | What they do |
|---|---|---|---|
| Main | 58 | `Root`, `pelvis`, `spine_01` to `spine_04`, `neck_01`, `head`; each side (`_l`, `_r`): `clavicle`, `upperarm`, `lowerarm`, `hand`, three bones for each finger (`thumb_01` to `_03`, `index`, `middle`, `ring`, `pinky`), `ring_metacarpal`, `pinky_metacarpal` (the palm, see "Palm bones"), `thigh`, `calf`, `foot`, `ball` | The skeleton you pose and animate. Names follow the common game convention (the Unreal mannequin's), so most retargeting tools know them. |
| Twist | 16 | `upperarm_twist_01_l`, `upperarm_twist_02_l`, and the same for `lowerarm`, `thigh`, `calf`, each side | Spread a limb's roll along its length, so a turned forearm or thigh twists smoothly instead of pinching at one joint. |
| Helper | 51 | Start with `h_`: `h_deltoid_l`, `h_pec_l`, `h_elbow_l`, `h_knee_l`, `h_glute_l`, `h_belly`, `h_neckback` and so on | Small corrective bones that bulge, slide or hold the skin where it would otherwise collapse: shoulders, armpits, elbows, hips, knees, belly, neck. |

Every point of the body has **eight** bone weights (the four strongest are not enough near the shoulder and hip, where
helpers share the skin). In an exported `.glb` the first four are in `JOINTS_0`/`WEIGHTS_0` and the next four in
`JOINTS_1`/`WEIGHTS_1`; the eight add up to 1. Some engines read only the first four: they still look right in most
poses, but read all eight where you can.

## Frames

`skeleton_rules.json` and `tools/skeleton_rules.py` use one frame: **metres, front +x, left +y, up +z**. Each bone's
rest matrix is its world matrix in the standing rest pose, and its 3x3 part carries a **0.01 scale** (the bones were made
in centimetres, the usual game unit). Keep that scale: the rules only ever use a bone's turn away from its rest
(`G @ rest⁻¹`), so the scale cancels, as long as your matrices carry it too.

A glTF file is Y up (x left, y up, z front). With

```
C  = [[0,1,0],[0,0,1],[1,0,0]]          C4 = C as a 4x4, with 1 in the corner
```

a world matrix in the rules' frame `Mr` becomes glTF's `Mg = C4 @ Mr`, and back: `Mr = C4.T @ Mg`. (Only the left side
changes: each bone keeps its own axes.)

MeshTailor's export writes the bones at scale 1, in metres, as glTF expects (a scaled bone makes other tools show the
body a hundred times too big at rest). To use a bone from the file with the rules, put the 0.01 back:
`Mr = C4.T @ Mg @ S`, with `S = diag(0.01, 0.01, 0.01, 1)`.

## Finger knuckles

Each finger's first bone (`index_01` to `pinky_01`) starts at the knuckle. The skeleton as made had the knuckles 16 to
19 mm out toward the fingertips, where the fingers part rather than where they bend, so a bent finger folded from
inside itself and its tip never reached the middle of the palm. MeshTailor now moves each knuckle to where measured
hands have it, every time it fits the skeleton and whenever a body comes with this skeleton of its own:

- **Where:** along the line from the wrist (`hand`) through the finger's joints to its tip, at the share of the way
  that 50 people's hands have it in ContactPose (Brahmbhatt et al., ECCV 2020; the median of one hand a person): index
  0.506, middle 0.467, ring 0.469, little 0.529. The bone keeps its turn, re-aimed at the finger's next joint; nothing
  else moves. The next two joints were already where measured hands have them (within 2 mm).
- **The skin:** the weights already passed from the hand to the finger round the real knuckle, so they now match it;
  near the knuckles they are evened out over the skin's neighbours. Along the finger, the weights passed to the next
  bone about 1 cm before each joint (skin in front of the joint turned with the bone past it and folded into the
  crease); they now pass evenly across the joint.
- **Depth:** the skeleton also ran the finger joints along the back of the fingers or up to 6 mm outside them, so a
  finger bent about a pivot outside itself and its pad swung out into the other fingers. Each finger's three joints
  now sit inside it, 40% of the way from the back skin to the pad (the bones lie nearer the back; MakeHuman's own rig
  puts them at 44 to 55%), read where the line through the joint toward the palm meets the skin. The thumb's joints
  are fixed on their own (see "Thumbs").
- A knuckle within 3 mm of its place, or a joint within 1 mm of its depth, is left alone, so a file fixed once stays
  as it is.

`BodyCore.fixKnuckles` in `body_core.js` does this; `tools/fix_knuckles.js <in.glb> <out.glb>` does the same to a file
exported before it (only the finger bones, their inverse bind matrices in every skin, and the body's weights change;
the body at rest does not move). In an engine, take the bone places from an export made now.

## Thumbs

The skeleton as made had the thumb's base pivot (`thumb_01`) about 13 mm too far from the wrist, level with the back of
the hand instead of inside the ball of the thumb, its knuckle (`thumb_02`) too near the base, and the skin passing from
the middle bone to the end bone 6 to 8 mm before the end joint; a bent thumb folded where no joint is and looked as if
it had an extra joint. MeshTailor now puts them where measured thumbs have them every time it fits the skeleton:

- **Where:** the base pivot at the median of 2,597 measured hands in ContactPose (MIT), in a frame on the hand (from
  the wrist: 0.255 toward the middle knuckle, 0.210 across toward the index, 0.250 toward the palm, in units of the
  wrist-to-middle-knuckle length); the knuckle and end joint at 0.389 and 0.729 of the way from the base to the tip,
  along the thumb's own middle line and centred in it.
- **The skin:** the ball of the thumb follows `thumb_01`; from bone to bone the skin passes evenly across the knuckle
  and the end joint.

`BodyCore.fixThumbs` does this; `tools/fix_knuckles.js` also does it to an older file.

## Palm bones

A real palm cups: the ring and little fingers' palm bones (metacarpals) tip toward the thumb, so the thumb can meet the
little fingertip. With only one bone for the whole palm the thumb's pad stopped about 23 mm short of it. Each hand has
two palm bones for this, `ring_metacarpal` and `pinky_metacarpal`:

- **Bones:** main bones (you pose them), children of `hand`, each placed 0.2 of the way from the wrist to its finger's
  knuckle and turned like that finger's first bone. `ring_01` and `pinky_01` are their children. They come **last** in
  the bone list (bones 121 to 124: left ring, left little, right ring, right little), so every other bone keeps its
  number. A natural cup is about 25 degrees for the little finger's bone and 12 for the ring finger's, toward the palm.
- **The skin:** part of the hand's weight across the palm: the little finger's bone from its line out to the palm's edge,
  shared with the ring finger's bone toward the ring line, fading out by the middle finger's line, starting near the
  wrist; evened out over the skin's neighbours. In that cup no palm skin edge stretches more than 1.6 times.
- They have no twist or helper rule; `skeleton_rules.json` lists the 121 bones the rules work on, and these four are
  added to them when the skeleton is fitted (`BodyCore.addPalmBones`). A file exported before them has 121 bones.

## Shoulders

A real arm gets about a third of its lift from the collarbone and shoulder blade: the shoulder joint rides up and back
as the arm rises, and slides forward round the ribs when the arm reaches across the chest. Animations often move the
arm alone, which folds the shoulder. So before the twist and helper bones, each **clavicle** is turned from its arm
(`girdle_rule` in `skeleton_rules.json`, `fill_girdle()` in the reference code):

1. **Read the arm** in the chest's frame (`spine_04`'s turn from rest): its elevation from hanging, and its plane
   (0 out to the side, 90 forward, over 90 across the chest, under 0 behind).
2. **Where the shoulder joint goes**, as shares of the rest length from the clavicle's start to the joint:
   - up, in and back from `path_fit`: the joint's path measured on 12 people with motion capture (Sensors 2020,
     20(13):3713, Eq. 12, arm 0 to 150 degrees; straight on past 150);
   - the back swing is full out to the side and half straight forward (`plane_back`; Ludewig et al. 2009);
     reaching across, the joint slides forward (`across_fwd`, 0.25 at 45 degrees past forward); reaching behind, a little
     more back (`behind_back`). These three are design values: the studies give no millimetres for them.
   - The same is worked out for the body's **own rest arm** and taken off, so the rest pose (T or A) never moves.
3. **Turn the clavicle** about its start (the shortest turn) to carry the joint there, within `limits_deg`
   (up -10 to 35, forward -25 to 30, from rest). A clip's own clavicle turn past the rule's, the same way, is kept as a
   small shrug (`voluntary_deg`).
4. **The arm keeps its world turn.** The upper arm and every bone below it only move with the joint, so the arm still
   points exactly where the clip says.

### Where the shoulder joints sit

When MeshTailor fits the skeleton (and `tools/fix_knuckles.js` on an older file), two joints a side are moved, nothing else
(`BodyCore.fixShoulders`; weights and bone turns are kept):

- the shoulder joint (`upperarm_<s>`, with `upperarm_twist_01_<s>` on it) moves **forward only**, to the front-back
  centre of the shoulder's round cap (a sphere fitted to the skin round the joint). The joint really lies 0 to 8 mm in
  front of the AC joint; the skeleton had it 9 to 13 mm behind the cap's centre on most bodies. With the rule above,
  this loses 11 to 22% less volume over seven arm poses. A cap centre more than 30 mm ahead (scaled to the body) is
  taken for a body unlike ours and left alone; young girls need up to 24 mm, so the limit was raised from 20 mm
  (16 Dec 2026, when it skipped one generated child in five);
- the collarbone's start (`clavicle_<s>`) moves back until it is at least 8 mm inside the front skin.

Moving the joint inward or up and down, and reweighting the skin round it, was measured too and did worse, so it is not
done. Lengths scale with the body (pelvis to neck 0.52 m is the reference). A second run changes nothing.

## Twist bones

Each of the eight limb bones (upper arm, forearm, thigh, calf on each side) has two twist bones on it. Their rule:

1. **Measure the limb's roll**, the turn about its own length, against the bone next to it:
   - upper arm and thigh (kind `root`): the limb against its parent (clavicle, pelvis);
   - forearm (kind `wrist`): the hand against the forearm;
   - calf (kind `ankle`): the foot against the calf, measured about the heel's axis.

   The roll is an angle read from the two bones' turns (`roll()` in the reference code; `A` and `B` in the rule are
   fixed frames that line each pair up). The rest pose's roll `a0` is taken off, so the rest pose gives 0.
2. **Steady it.** When the roll can hardly be read (the hand or hip turned a right angle off its frame), the angle is
   taken from the nearest frames in time where it can (`steady()`). For a single pose, use 0 there.
3. **Share it out.** Twist bone 1 and 2 take the shares in `shares`:
   - upper arm and thigh `[1.0, 0.5]`: these turn **against** the roll, so the bone at the shoulder or hip does not
     roll at all and the middle one rolls half;
   - forearm and calf `[0.4, 0.8]`: these turn **with** the hand's or foot's roll, 40% and 80% of the way down.

   Each twist bone turns about its own rest point by that share of the roll, about the limb's axis, riding the limb bone.

In formula form, with `D` a bone's world turn from rest, `f` the share and `da` the steadied roll:

```
R_twist = D_limb @ Bl @ rotx(±f·da) @ Blᵀ           (minus for upper arm and thigh)
p_twist = M_limb · c - R_twist · c                   (c = the twist bone's rest point)
G_twist = [R_twist | p_twist] @ rest_twist
```

## Helper bones

Each helper rides its parent bone and adds a small turn and shift of its own, read from how one or two **driver**
bones are turned against their **reference** bones (the elbow helper, for one, reads the forearm against the upper arm).

1. For each driver pair, take the driver's turn against its reference, `Rr = D_refᵀ @ D_driver`, and keep its first two
   columns minus the rest values: six numbers, `x`. Add their squares: twelve numbers a pair, up to two pairs.
2. Multiply by the helper's table `A` (6 rows): the first three numbers are a turn (a rotation vector), the last three a
   shift in metres, times `tscale`.
3. Place the helper: its parent's turn, then the helper's own turn about its rest point `c`, then the shift.

```
o = A @ [x₁, x₁², x₂, x₂²]          R = rotation(o[0:3])          t = o[3:6] · tscale
R_helper = D_parent @ R
p_helper = D_parent · (c + t - R · c) + p_parent
G_helper = [R_helper | p_helper] @ rest_helper
```

The shoulder helpers' shift rows (`h_deltoid`, `h_deltfront`, `h_deltrear`, `h_armtop`, `h_armpit`, `h_pec`, `h_lat`,
`h_scap`, `h_trap`, both sides) were taught again on 16 Dec 2026 with the shoulder rule running (villager shoulder plan,
stage 4): for 192 arm poses the skin was aimed at a blend of plain and dual-quaternion skinning that keeps the body's
volume, without stretching skin edges past 1.8 times, and each helper's table fitted to the shifts that do it. On the
reference body this cuts the volume lost over nine arm poses from 5.2 to 2.1 litres (overhead 1.27 to 0.37).

`tscale` is for the body's size. The shifts were measured on a reference body 1.7267 m tall; for a body of height `h`
metres use `tscale = 0.99862 × h / 1.7267` (`tscale_for()` in the reference code).

### The thumb pad's helpers

As the thumb comes across the palm, the ball of the thumb (the thenar) bulges and a fold forms between it and the palm.
Two helpers a hand do this, by the same rule, after the swing and hair slots (bones 173 to 176, below):
`h_thenar_l`, `h_thenar_r` (the pad, out of the palm) and `h_thumbweb_l`, `h_thumbweb_r` (the fold line, into the palm).
Each is under its `hand`, turned like it, with one driver pair, `thumb_01` against `hand`; they only shift, never turn.
Their tables are in `skeleton_rules.json` under `"hand_helpers"` (not `"helpers"`: these bones are not among the file's
121, so each entry also carries its `rest` matrix). They were taught by `tools/teach_thumb_helpers.js` on the skeleton's
own body, over 350 turns of the thumb's base, to shift by 14 mm (pad) and 4 mm (fold) times how far the thumb's knuckle
has moved toward the palm, over 25 mm, for a hand 89 mm from wrist to middle knuckle. On a man: at rest nothing; thumb
60 degrees across the palm, pad 16 mm out and fold 5 mm in; spread flat 30 degrees, pad 2 mm; pulled back 20 degrees,
pad 2 mm in. Run them with the other helpers (after the twist bones).

## Swing and hair slots

For loose cloth and hair the game swings extra bones with one shared spring (`spring_core.js`). These bones go after the
125 above, at fixed numbers, then the thumb pad's four helpers, so every body, garment and hair file uses the same 177-bone
list. A file uses only the slots it needs. The list is in `handoff_core.js` (`SLOTS`, `HAND_HELPERS`). That file is shared:
MeshBarber copies it and pins it.

| Bones | Slots | Under | Who fills them |
|---|---|---|---|
| 125 to 148 | `sw_skirt_<dir>_01` to `_03` for `f`, `fl`, `l`, `bl`, `b`, `br`, `r`, `fr` (8 chains of 3, in that order) | `pelvis` | MeshTailor, on every new body; a skirt's free cloth hangs on them |
| 149 to 154 | `sw_sleeve_up_01_l`, `sw_sleeve_lo_01_l`, `sw_sleeve_lo_02_l`, then the same for `_r` | `upperarm`, `lowerarm` | Kept as slots; wrist-length sleeves stay on the arm |
| 155 to 172 | `hair_root`; `hair_back_l_01` to `_04`, `hair_back_r_01` to `_04`; `hair_side_l_01` to `_03`, `hair_side_r_01` to `_03`; `hair_beard_01` to `_03` | `head` (the chains under `hair_root`) | MeshBarber. A tail or single braid uses a back chain, two braids use the side chains, a beard uses the beard chain |
| 173 to 176 | `h_thenar_l`, `h_thenar_r`, `h_thumbweb_l`, `h_thumbweb_r` (helpers, not swing slots; see "The thumb pad's helpers") | `hand_l`, `hand_r` | MeshTailor, on every new body, with their skin |

The two hair-tool threads agreed the hair slots on 18 Dec 2026. A body file from MeshTailor carries all 177 bones: the 18
hair slots as bones under `head` resting at the head, with no skin weight, so a hair file reuses them by name.

Each file says how its chains swing in its **swing hand-off** (version 2). The hand-off goes in the glTF file's top-level
`extras.swing` and also beside the file as `<file>.swing.json`. It holds:

- each chain's bones and group (`skirt`, `sleeve`, `hair`, `beard`), its spring settings (stiffness, damping, gravity
  share, wind share, cone), and each joint's radius and clearances;
- the capsules the chains keep out of;
- for hair only: each bone's rest place in the head bone's frame (`rest`, `tip`), the chain's `sort` (`fall`, `tail`,
  `braid`, `beard`), and each capsule's two ends (`a`, `b`).

`handoff_core.js` `checkHandoff` is the importer's data check, the same in both tools and the game.

A dressed figure and its hair are two files. Neither tool merges them: the importer reads both. `checkPair` checks that
the two can sit together: no chain, bone or capsule name is in both, and both are for the same figure (body unit within 1%).

## Using it

```python
import numpy as np, skeleton_rules as sr      # tools/skeleton_rules.py
rules = sr.load("skeleton_rules.json")
G = ...                                        # (frames, bones, 4, 4) world matrices, rules' frame; main bones set
G = sr.fill_girdle(G, rules)                   # the shoulders first
G = sr.fill_twist(G, rules)
G = sr.fill_helpers(G, rules, tscale=sr.tscale_for(rules, body_height_m))
```

Work the shoulders out first, then the twist bones, then the helpers. Bones are numbered in the order of `skeleton_rules.json`. That order
does **not** always list a parent first (`spine_04` is last, after the clavicles and neck that hang from it), so when
you build world matrices down the chain, go by the `parent` names, not the list order.

**On a body fitted by MeshTailor** (another height or build), set `rules["rest"]` to that body's own rest matrices
before you call the rules: from the exported file, `rest = C4.T @ inverse(inverseBindMatrix) @ S` for each bone. The
helpers' tables were learned on the reference body, so on a body far from it (a small child, a very heavy body) they
are a close guess, not exact.

## In MeshTailor

- Open a body on MakeHuman's points, or press **New body**, and the skeleton is fitted to it: the whole skeleton is
  scaled and turned onto the body, each joint is moved with the skin around it, and each bone is re-aimed down its own
  length. The weights belong to the points, so they carry over unchanged.
- Garments get their weights copied from the body as with any skeleton (see the guide, "Bones and pose check").
- The **pose check** turns the main bones and runs the shoulder rule (the clavicle follows the arm, on any skeleton
  whose upper arm hangs from a collarbone bone). The twist and helper bones ride along with their parents there, so the
  preview is a little stiffer at the hips and wrists than your engine will be with the rules running.

## Checks

`python3 -I test/skeleton_rules_check.py` checks that the rest pose leaves every clavicle, twist and helper bone exactly
at rest, and that twenty seeded random poses give the pinned results (`test/skeleton_rules_pins.txt`). For the
shoulders it also checks that an arm raised 150 degrees lifts the joint as the measured path says (within a fifth), that
the arm keeps its world turn, that reaching across slides the joint forward, and that 2000 wild clips never turn a
clavicle past its limits. The shoulder rule in the reference code matches the game bodies' own tool to 1e-15. The rules were
first checked against the code they were written in (twist bones within 0.000002, helpers within 0.000005). Each check
is proven by breaking the code on purpose: `BREAK=restmove`, `BREAK=shares`, `BREAK=helperoff`, `BREAK=girdleoff`, `BREAK=girdlerest` and
`BREAK=girdlelimit` each make it fail.
