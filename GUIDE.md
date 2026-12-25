# MeshTailor guide

Every feature in detail. The short version is in `README.md`.

Fit clothes onto a 3D body yourself, in the browser, with your hands: pick a garment up, carry it, drape it, pin it, tighten it, and export the dressed model. No Blender, no rigging, nothing to install.

It is made to follow [MeshShears](https://github.com/khelevaster-ship-it/Meshshears): cut a figure's clothes into separate pieces, export them, then open the pieces here with a body and fit them.

## Start

Open `index.html` in Chrome, Edge or Firefox (straight from the folder works). Press **Add models** and choose your files at once: the body and the pieces (`.glb`, `.gltf`, `.obj`, `.fbx`, `.stl`, `.ply`, or a `.zip` of them).

The tool finds the body (from its name, or as a piece much taller than all the others; a piece named as clothing, such as a tunic, is never taken for the body). If it finds none it says so: add the body's file, or set a piece to **Body** in the list. One layer and the brushes work without a body; to fit, cloth needs a body to rest on, or it falls. Every other piece comes in as **Solid**, so it holds its shape while you move, turn and size it onto the body. Then set each garment to **Cloth** in the Pieces list (it bends and drapes from where you put it). Knives, boots and buckles stay Solid and never bend. The tool measures the body (a second or two) so clothes can rest on it.

## Fitting

- **Click** a garment to pick it up. It sticks to the mouse. **Click again** to put it down, or drag and let go.
- Over the body, the held spot **slides on the skin**, so you can carry a sash over a shoulder. Hold **Alt** to lift it off.
- **Tab**, just after picking up, takes the layer behind instead (the belt under the tunic).
- **Gravity keys:** 1 down, 2 onto the body, 3 off the body, 4 and 5 left and right, 6 and 7 toward and away from you, 8 up, 0 off. **X** pauses.
- **N** pins a spot where it is. **Alt-click** with Pin pins it **tight**: the cloth under the whole hand is pressed onto the skin and pinned there. Pin a cloth spot that touches a solid and it is **stitched** to that solid instead: it follows the solid when you move or turn it. **T** tightens the cloth under the hand (Shift loosens). **M** moves a whole piece. **P** (Patch) brushes across a gap: the open edges under the hand are joined with cloth textured like the cloth beside them. **[ ]** change the hand size.
- **Q / E** turn a held solid, Shift tips it. Hold **Shift** and move the mouse while holding a solid to turn it any way; it stays on the spot while Shift is down.
- **Ctrl+Z / Ctrl+Y** undo and redo anything.

Each piece's card has a **Fabric** choice (silk, cotton, wool, leather, thick fur) and the sliders behind it, plus:
- **Layer** order, counted out from the skin. A piece rests on everything under it and ignores what is over it, so a strap can never be caught between the two sides of a tunic. Use **Closer to the body** and **Farther out** if a guess is wrong.
- **Out of the body** brings anything that pokes into the body (or into the layers under it) back out. Resting cloth is also checked against the body's own surface, so small sharp shapes (a nipple, a knuckle) never show through, either at the cloth's points or between them (where one stands up in the middle of a face, the cloth round it is lifted over it). Each spot goes straight out through the cloth's own surface, so a garment from a smaller figure comes out whole instead of folding into a ball, and the cloth keeps the size it now has. The card counts the spots that poke in, and the red marks show where they are.
- **Skin tight** wraps the piece round the body like a tube: every spot goes onto the skin (plus the gap) straight out from the body's middle at its own height, whether it was too loose or inside. Across the gap between the legs it goes straight from leg to leg, so a skirt is never pulled in between them; hands hanging beside the hips are ignored. Then the creases are ironed out, and small holes the pull opens up (under 8 cm round) close by themselves. Place the piece roughly centred on the body first (front over front, back over back). Ctrl+Z undoes it.

**The usual path:** the piece arrives Solid. Move, turn and size it onto the body, set it to **Cloth** (it stays where you put it) and press **Out of the body** or **Skin tight**. Picking up a piece that sits inside the body also brings it out first.

**Cloth stays out of the body.** The cloth in your hand is kept out of the body like the rest, so pulling never drags a piece inside the body, where it could crumple. (Drawing cloth through the body, such as a sleeve end through an arm, is switched off for now.)

**Hems spring back.** The cloth near every open edge remembers its fitted shape: fold, roll or crumple a hem with the hand and it eases back out flat when you let go. When a fit is set (Skin tight, Out of the body, or a fit that becomes its own shape) the hems remember that new shape.

**Layers for solids too.** Solids have a layer like cloth (Closer to the body / Farther out on the piece card). A solid you put down rests on the pieces in the layers under it: it is lifted, one way only, just out of them, so a strap laid over a fur collar sits on the fur. Pieces in layers over it are left alone. Set the fur under the strap once, then place the strap.

**Thick garments** (made with an inside and an outside skin, as Meshy often does) are treated as one sheet, so the inside skin does not hang out at the hem as flaps.

## Bags and straps

Cut the bag and its strap as two pieces. Leave the bag **Solid** and set the strap to **Cloth**. Lay the strap's ends on the bag and press **N** (Pin) on each end: the toast says "Stitched". Now when you move or turn the bag, the strap ends go with it and the strap drapes after it. Shift-click a stitch to take it off; **Clear pins** takes them all off. Saving keeps the stitches, and Ctrl+Z undoes them. (Heal holes on a stitched piece takes its stitches off, so stitch after healing.)

Pinning never starts a piece moving: it stays exactly where it lies. A piece still set to **Solid** can be pinned too; its pins and stitches take hold when you set it to Cloth.

**Attaching two solids.** Lay one solid against another (a bag on a belt, a knife in its sheath) and press **N** (Pin) on the spot where they touch: the toast says "Attached". From then on, moving, turning or resizing either one moves both, keeping exactly how they sat. Shift-click with Pin on the piece to let go. Saving keeps it, and Ctrl+Z undoes it. Carrying a heavy solid (a bunch of herbs) no longer lags: what the cloth rests on is rebuilt once, when you put it down. A solid that is not on the body (herbs on the floor, a bag held up) is never something the cloth rests on.

**Pins and fitting.** Skin tight and Out of the body leave pinned spots where they are, and the toast says how many; a pin set early holds the cloth out with it, so press **Clear pins** first if you want everything fitted. The **Loose / tight** slider grows or shrinks the piece from the fit it has now, so a fitted skirt keeps its fit.

**Lighter while it moves.** A big garment (Meshy's run to 100,000 points or more) is redrawn every second or third picture while its cloth moves, if redrawing it every picture would not keep up; the cloth itself still moves every picture, and the garment is drawn in full the moment it rests. When nothing moves and nothing is touched, the view is not redrawn 60 times a second, which leaves your computer free for a screen recorder.

**Pieces arrive beside the body.** When you open a file, every piece except the body waits an arm's length out on either side of it, biggest nearest, so nothing is stacked on anything else. Point at a piece (or pick it in the list) and press **H** to put it on exactly where it was drawn to be worn; or just pick it up and carry it over. Pieces still waiting beside the body are left out of exports, so an export holds the body and what you have put on (handy for taking a base layer to the paint page). Ctrl+Z undoes H.

**Get dressed** (button under the pieces, or **Shift+H**) puts every piece that is waiting beside the body on where it was drawn, all at once. One Ctrl+Z lays them aside again.

**Settle** (a Solid piece: boots, a knife, a buckle) rests it on what is under it, about 2.5 mm clear: first it is lifted straight out of anything it sinks into, then it is moved a little, turned up to 15 degrees and sized up to 3% (never bent) so nothing pokes in and the parts near the skin close in. Put it roughly in place first. A piece smaller than what it goes round (an anklet on a thicker ankle) can't come clear that way: the tool says so and leaves it; size it up or set it to Cloth.

**One layer** (any garment, on the body, laid beside it, or with no body loaded at all) remakes the selected piece as one sheet over the body. With no body under it, the garment makes its own stand-in: the space it wraps round, as a smooth skin a little inside its innermost cloth, and the lines go out from that instead. A tunic, skirt or sleeve comes out about as it does over a real body; a flat strap or scrap wraps round nothing, so it has no layer to make. From every spot on the body a line goes straight out, and the piece's outermost cloth along it is kept: a lining or inner wall, loose flaps and stacked patches go, and where a top hangs out over a skirt the step between them is joined so the sheet stays whole. Cloth worn tight, even a little into the skin, is kept too. The picture is read straight off the garment, painted-on cloth included. Paint over the holes first (Cloth brush), then press One layer, then fit: there is only one surface left to fit, so nothing comes apart. Bits that hang well away from the body (long tassels, a bag) are left out of the sheet, so keep those as their own pieces. Deep folds come out a little flatter. Only the selected piece changes; Ctrl+Z undoes it and saved projects keep it.

**Turning a held solid with Shift.** Hold Shift while holding a solid: a dashed ring is drawn round it, and the piece rolls the way you drag, as if it were a ball under your hand (the spot under the cursor stays under it). Drag near the ring's edge to spin it like a wheel.

## Show holes

Pick a garment and press **Show holes**. The body glows wherever it can be seen through that piece, where the piece was drawn to be worn (even while it still waits beside the body): magenta for a hole closed in all round, blue for a narrow gap that runs into an opening (a strap's slot ending at the neck). It asks the body, not the piece's edges, so it finds holes whose edge is a closed rim or hidden on the inner wall, and a ragged cut's hundreds of little loops become a few spots. The head, hands and feet and whatever joins them (neck, sleeves, hem) are openings and are not listed. The list gives each spot's size and where it is (waist, chest, front, back); click one to look at it. **Hide spots smaller than** keeps the list short. Nothing is changed until you press **Close** on a spot in the list: new cloth is grown over it from the body, at the garment's own distance from the skin, tucked about a centimetre under the cut edge all round (so the cut stays the visible edge and a little slip never opens a gap) and joined into the garment's cloth so it moves with it. Its picture is its own, copied from the cloth just beside the hole; the garment's own picture is never changed. Ctrl+Z undoes it and saved projects keep it.

## Cloth brush (F)

Paint over a hole as you see it, a little past its edge, and let go: cloth grows across it at the depth of the cloth
around it, as seen from where you are looking, and reaches a few millimetres under the cut edge so the edge stays on
top. The body is not used at all, so it works wherever the garment is (on the body or beside it) and however far the
cloth stands from the skin; cloth seen on the far side through the hole is not mistaken for the near side. Its picture
is copied from the cloth seen one brush width beside the hole (the side that shows the most cloth), so even a big
patch carries the garment's own weave rather than one flat colour; Alt-click first to choose the cloth it copies. Shift-drag rubs painted-on cloth away. Each
stroke is one Ctrl+Z. It works on the garment you click, or the one picked in the list. Turn the garment to paint a
hole that wraps round a side.

## Clone brush (K)

For a spot whose picture looks wrong (belt paint left on a coat, a patch that came out the wrong shade). Press **K**, **Alt-click** cloth that looks right, then drag over the bad spot: each spot under the hand takes the picture from the same distance and direction away on the cloth, as a clone brush does in a paint program. It works on the garment's picture and on closed holes. **[ ]** set the size. One stroke is one Ctrl+Z, and saved projects and exports keep the painting.

## Tidy brush (O)

For ragged edges (a sawtooth neckline, a hem full of teeth). Press **O** and drag along the edge: first the teeth under the hand are cut off (a face that sticks out with two of its sides on the edge, up to three faces deep), then each point of the edge moves part of the way toward the middle of its neighbours along the edge, so notches fill out and the cut becomes a smooth line. Points inside the cloth never move, and no point jumps more than a fifth of the hand in one pass. A corner where two flaps meet stays put. One stroke is one Ctrl+Z, and saved projects keep the cut and the smoothing.

## Shape brush (J)

For shards, spikes and flat or dented patches on a finished piece. Press **J** and brush over them: each dab reads the
cloth within two hand widths as it is shown now and fits one smooth curved surface to it, trusting the garment's own
well-made faces and hardly the painted-on patches, thin slivers and spikes. The points under the hand then move part of
the way onto that surface, straight up or down only, so shards sink back, dents rise and patches take the curve of the
cloth round them. Folds wider than the hand stay; brush again to go further. **[ ]** set the size. One stroke is one
Ctrl+Z.

Only the wall under the hand counts: on a narrow piece (a sleeve, the side of a skirt) a wide hand never reads the front and back together, no face is stretched long, and one stroke moves a point at most 0.4 hand widths. On cloth, each point stays where the stroke left it when the cloth moves again.

## Heal holes

Press **Heal holes** on a piece's card. The tool finds every hole and gap and lists them: green are holes it will fill, blue are gaps between two edges it will stitch, grey are real openings (neck, sleeves, hem, anything the body passes through) left open. Tick or untick any of them, then press **Heal ticked**. The patch is new cloth that joins the edge with no double layer and no rough seam, and it takes its colour and texture from the cloth around the hole. A cut that runs into an opening (a strap's slot ending in the armhole) is split from it: the cut is listed to heal and the armhole stays open. A long slot is closed edge to edge, so it lies flat on the curve. A cut that joins two openings (a strap's slot running from the armhole to the neck, straight, slanted or cut in steps) is healed on its own and both openings stay open and apart; a cut running close beside an opening is healed without closing the opening. Ctrl+Z undoes it, and saved projects keep it.

**Patch brush (P)** for what Heal holes cannot see, such as a band cut right round a coat where a belt was: the coat is then two pieces of edge with no hole between them. Pick the garment in the Pieces list and press **P**: its open edges show in orange (only the ones in sight, never the far side through the cloth). Drag the hand across the gap; the edge points it picks light up yellow. The edges under the circle on both sides are joined with cloth textured like the cloth beside them. Small loops along a ragged cut that the hand covers whole are filled too. Where one side has no open edge (Meshy often closes a cut part's top over in a rounded rim, so no orange shows there), brush from the orange edge across onto that rim: the edge is joined to the rim. Set the width with **[ ]** or Hand size. Only two edges that face each other within twice the hand's size are joined, and only edges on the near side (turn the view so you look at the gap, not down into an opening). Ctrl+Z undoes it.

**Sewing lines (Shift-drag with Patch).** Where the brush finds no edge to join, hold Shift and draw a line on the cloth along one side of the gap, then another along the other side: cloth is sewn between the two lines. Esc clears a first line. Ctrl+Z undoes it.

The cloth rests by itself once it stops moving. Touch anything and it carries on.

## New garment from this cut

Pick a garment you cut out in MeshShears (a Meshy tunic or dress) with the body it was cut from open too. On the piece's card:

- **Garment type:** Two shoulders, One shoulder, or Skirt or kilt (cloth from the waist down). It is kept with the cut, so every garment made from it is that type. Left on *Read from the cut*, the type is read once and then kept. (A two-strap dress whose second strap is thin reads as one shoulder, so set it.) A shoulder that is bare in the cut but lies under another wide piece (a pelt, a cape) is read as covered, but not sure; a narrow strap over a bare shoulder decides nothing. A collar standing above the neck no longer stops the read: the shoulder line is kept just above the body's shoulder. **Labels do it for you.** The label you gave a piece while cutting it in MeshShears picks what MeshTailor does with it, with no questions. A cut labelled Tunic, Shirt, Dress, Robe, Gown, Smock, Tabard or Blouse gets two shoulders, and Toga gets one. A label MeshTailor has no pattern for yet, such as Pants or Skirt, says so instead of making the wrong thing. Belt, Footwear (or Boots, Shoes, Sandals, Leg wraps), Strap, Pelt (or Cape, Mantle, Cloak) and Knife (or Pouch, Bag, Sheath, Buckle, Beads) are fitted as that kind.

Only a piece without a label is asked about. For an unlabelled cut, New garment reads it first (a few seconds) and a card asks Two shoulders, One shoulder or Cancel (for cloth that hangs from the waist: A skirt or Cancel), with the reason for its guess. For unlabelled accessories, a card lists each one with its guess already picked (from its shape and where it sits). Nothing is hung before you answer, and every answer is kept with the piece and saved with your work, so you are asked once. You can change any piece's kind in its card under **What it is**. **Fit onto the body** in a piece's card fits that piece onto the body and the garment under it; **Fit all accessories** in the garment's card fits every worn one at once. A soft piece (a pelt, a strap) is seated smoothly as a whole, so it keeps its shape and its wall thickness instead of being pushed point by point; if that would leave it worse than as drawn (points in the body, torn, stretched past 30%), it falls back to a rigid move, or leaves it as drawn, and says why. A fit always starts from where the piece was drawn, so fitting again never drifts, one Ctrl+Z undoes a whole run, and the card shows the numbers (points inside, spots showing through, gap, stretch, walls). Out of the body on a pelt or strap set to Cloth points you to Fit instead.
- **Skirts and kilts:** label the piece Skirt or Kilt in MeshShears, or leave it unlabelled and it is recognised. The new skirt is tied at its waist: its top edge is pinned (the orange points) so it stays up while the cloth is live. **Clear pins** lets it go.
- **Loose as cut ↔ fitted:** how close the new garment is drawn to the body (0% = as loose as the cut).
- **Paint from:** the painted garment whose paint the new garment wears. It starts on **Its own paint** when the cut is painted (your painted tunic); pick another painted piece, or None for one plain colour.
- **Quick:** 2 cm cloth for a first look; leave it off for the finished 1 cm cloth.
- **New garment from this cut:** the cut is measured (length, widths, neck, armholes, where the belt sits) and a brand-new garment is cut from two flat panels to those numbers, sewn at the shoulders and sides, hung on the body with real cloth and its belt drawn in. It takes the cut's place and is set to Cloth. It is made on a core of its own, so the page stays live, even opened from disk: a bar at the bottom shows the step it is on and the time left, and **Stop** ends it with the cut left as it was. Ctrl+Z goes back to the cut.

It then wears your paint (carried from the painted garment, hand prints and bands included), the belts are drawn tight onto its belt band, the boots onto the legs, and the rest of the gear (strap, pelt, knife, bag) is kept outside it. Rigid gear rides what it hangs from: a knife hung from a belt loop moves with the loop, unbent, and rests against the skirt: it may press the cloth up to 3 mm, as a real knife does, and swings at most 15 degrees on its loop (a sheath first, then the knife in it). If it was drawn deeper than that, it is pushed out up to 4 mm and the card says how much it still presses the cloth. Gear touching nothing (a bag beside the hip, clear of the cloth) is left where you drew it.

## Pin notes for your AI helper

The Pin notes card is for small fixes you want an AI coding helper to make. Press **Pin a note** so it shows "on",
then click the model where something is wrong: a numbered pin drops there and a box opens beside its number in the
card. Write what is wrong. Click again for pin 2, and so on, as many as you like. Click a pin's number in the card to
light it up on the view; **Remove** takes one away, **Clear** takes them all.

**Hand off to agent** saves `<model>.pin_notes.zip`: `notes_for_agent.md` (each pin's number, note, piece and point in
the model's own units, with how to read them), `notes.json` (the same as data) and `view.png` (the view with the pins
drawn on). Give the zip to your helper. **Copy notes** puts the text on the clipboard instead.

While Pin a note is on, only a plain left click (or a one-finger tap, dropped when the finger lifts) makes a pin. Right
drag, middle drag, the wheel, two fingers and every key work as always, and pins never catch the mouse. Turn the
button off to go back to the hand tools. Pins are saved with your work and with Save project.

## Bones and pose check

**The export is rigged.** Load a body that comes with a skeleton (a rigged .glb or .fbx) and MeshTailor keeps its bones.
Export (`dressed.glb`, or one file per piece) then carries them, so the next tool opens a figure that is ready to pose:

- The body keeps its own weights.
- Each garment gets the weights of the nearest spot on the body where it lies on the skin (within about 5 cm, facing the
  same way), then smoothed a little across the cloth, so it bends gently where two bones meet (the elbow, the knee)
  instead of tearing. Above the hips, cloth that hangs away from the skin (a wide sleeve's underside, which is nearest the
  chest) is filled in smoothly from the cloth around it, so the sleeve follows its own arm as it rises (weight
  inpainting). Below the hips the weights stay those of the nearest spot: a long skirt between the legs waits for its own
  way of moving.
- A **Solid** piece (boots, a knife, a bracelet) goes whole onto the one bone it sits on, so it never bends. A garment
  still set to Solid (everything comes in Solid) bends with the body like cloth all the same.
- Parts that came rigged with the body and were never moved (eyes, teeth) keep their own weights.
- The figure comes out exactly where it was fitted: the pose it was loaded in becomes its rest pose.
- A body with the game skeleton gets its finger knuckles moved to where real hands bend and its finger joints set
  inside the fingers (see SKELETON.md, "Finger knuckles"), with the skin round them to match, so a fist closes into
  the palm.

Untick **Export with the body's bones** (Display card) for a still model, as before.

**Which bone is which** is read from the bone names of the usual skeletons: MakeHuman, Mixamo (with or without its
`mixamorig:` prefix), the Unreal mannequin, Blender's Rigify, VRM, Character Creator and the 3ds Max biped. The card
says when every limb is found. If the names say nothing, the card offers **Show me the joints** (it is hidden when every limb is already known): press it and click twelve joints once (shoulder,
elbow and wrist, hip, knee and ankle, on each side); they are saved with your work. Esc stops.

**Pose check.** The buttons in the card (Rest, A pose, T pose, Arms up, Crouch, Stride) show a copy of the dressed figure in
that pose. Poses are written as directions (arms out to the side, knees forward), not as bone turns, so they work on any
skeleton and from any rest pose: each bone is turned from where it points now. Cloth that the pose pushes more than
2 mm into the body is marked in red and counted in the card. **Knee rule** (every garment): cloth that hangs free behind a
knee (more than 2 cm off the skin there, as a robe or long skirt does) rules out a pose that folds that knee past 60
degrees; no weights can keep it out of the leg. The Crouch (97 degrees) is then ruled out for that garment, and the card
says why and counts only what goes in above the hips; the Stride (22 degrees) is still checked. The export names the
ruled-out poses in the piece's extras (`ruledOutPoses`). Nothing in the fitting changes: a left drag turns the view,
and any edit, a tool key, Esc or **Rest** brings the fitting back.

**The game skeleton.** A body on MakeHuman's 13,380 skin points (a MakeHuman or MPFB body, with or without clothes in
the same file) needs no skeleton of its own: MeshTailor fits its game skeleton to it as it opens. The whole skeleton is
scaled and turned onto the body, each joint moves with the skin around it, and each bone is re-aimed down its length.
It has 125 bones: 58 main bones to animate (named the common game way: `pelvis`, `spine_01`, `upperarm_l`...), 16 twist
bones that spread a forearm's or thigh's roll along it, and 51 helper bones that hold shoulders, armpits, elbows, hips
and knees in shape. Every point has eight weights; the export writes all eight. The card says "The game skeleton,
fitted to this MakeHuman body". How the twist and helper bones follow the main ones is written out in
[SKELETON.md](SKELETON.md), with reference code to port to any engine. In the pose check here they ride along with
their parents instead.

**New body.** In the Bones and pose check card (it works with nothing loaded, or from **Or start from a new body** on the start card):
pick man, woman, child or elder and press **New body** for a new one each time, or open **Set it yourself** and set
woman to man, age, muscle, weight and height, then **Make this body**. The body is made from MakeHuman's own shapes (CC0) in the page, with
the game skeleton in it, and stands where the last body stood; a second New body replaces the first (the old one is
hidden, not deleted). It is a plain body without face or detail shapes, meant for fitting and posing.

**Hang the clothes in this pose.** The poses above carry the clothes by their bones. With a pose showing, press this and the outfit is
hung again on the posed body, one layer over the other: sleeves hang from a bent arm, a cloak is drawn back from the hand that holds
something, and nothing goes through a held piece (a hard piece named as a thing held: a staff, spear, bucket). It takes a minute or two and the
page stays free. **Save as a still model** gives the figure as it stands, without bones. The fitting itself does not change.

Limits: a body without a skeleton that is not on MakeHuman's points can't be rigged or posed here (add bones in a rigging tool first). The pose check
counts cloth points inside the body; a body part passing between two cloth points is not counted. The weights come from
the skin the cloth lies on: a wide sleeve with the arms down (the Stride) still goes into the hip, because there is no
room between the arm and the side for it to go; a long skirt stretches between the legs in the Stride.

## Saving

Your work is kept in the browser as you go. Reopen the page and press **Continue where you left off**; the cloth stays exactly as it was until you touch it. **File > Save project** writes a `.zip` you can open later or elsewhere. **Export** writes `dressed.glb` (or one file per piece). Each piece keeps its own points, in the same order as they came in, and its textures. Export warns you if any piece still pokes into the body. With a rigged body the export carries its bones (see Bones and pose check).

**Send to** passes the dressed figure on to MeshGrip, which opens in its own tab with it. Nothing is uploaded. Whatever you left lying beside the body that can be held (a sword and its handle, a cup) goes along as its own file, and so does everything that came in from the tools before; the line under Saving says what the file carries. Opened from disk, the button saves a zip for you to drop on the next tool. **File > Export for the next tool** saves the same zip.

## What it does not do yet

- **No one-click "Put on" yet.** You place each piece by hand. Anything left inside the body comes out by itself once the piece moves.
- **Fitting is done standing.** The pose check shows a fitting in a pose, but the cloth is fitted on the rest pose.
- **Tassels and fringes:** One layer keeps a fringe as the garment's own strands (it finds where strands and gaps alternate along an edge) and the strands ride the cloth. The Tidy brush treats a strand's tip as a tooth, so keep it off a fringe.
- **Very loose pieces fall.** A belt that is bigger than the hips slides down, as a real one would. Tighten it first.

## For developers

- `heal_core.js` finds and fills holes and has no libraries.
- `drape_core.js` holds the cloth and has no libraries. It is position-based cloth (XPBD) on a light net welded from each garment; the full mesh rides on the net. The body becomes a distance grid, and the layers under the moving piece are stacked on that grid as a floor.
- `app.js` is the page. three.js r128 is in `vendor/`.
- `body_core.js` makes New bodies (from `body_shapes.js`) and fits the game skeleton (from `game_skeleton.js`); both data files are built by `tools/make_body_data.py`.
- `rig_names.js` tells which bone is which, by name or by clicked joints (shared with MeshPoses).
- `rig_core.js` holds the bones: the weights copied onto each piece, and the poses.
- `garment_core.js` makes new garments from a cut (measure, cut flat panels, sew, hang, belt): `makeGarment` is the whole step, the same in the page, its worker (started from the cores' own text, `DrapeCore.source` + `GarmentCore.source`, so it also runs opened from disk) and the checks.
- Checks: `node test/core_checks.js` runs 53 engine checks, `node test/heal_checks.js` 15 hole checks and `node test/cover_checks.js` 20 Show holes and One layer checks. `MODEL=<a .glb with a body, tunic, belt, strap, underwear, knife and boots> node test/checks.js` runs 127 page checks in Chromium (Playwright). New garments: `node test/garment_checks.js` (13), `node test/cloth_quality_checks.js` (6), `node test/read_checks.js` (12, the man's and the woman's real cuts), `node test/read_cover_checks.js` (4, synthetic: a standing collar, a shoulder under a pelt, a shoulder under a strap), `node test/type_card_checks.js` (8: labels, the type and kinds cards in Chromium), `node test/fit_kind_checks.js` (6: names, guesses on a man and a child, parts), `node test/fit_measure_checks.js` (6: points inside the body, cloth or skin showing through, gap, stretch, wall thickness, rigid error, each found where a defect is planted and nowhere else; it also prints the old fits' numbers as a baseline), `node test/hang_checks.js` (3), `node test/garment_bodies_checks.js` (12 generated bodies, a few minutes) and `node test/garment_page_checks.js` (6, the button in Chromium). Bones and poses: `node test/rig_checks.js` (40: nine skeleton families, the collarbone following the arm, the export, the weights, the pose check, the clicked joints, and that joint clicking and Pin a note never clash). New body and the game skeleton: `node test/body_checks.js` (30, the finger knuckles and joints, the thumbs, the palm bones and the shoulder joints among them). Shoulder, twist and helper rules: `python3 -I test/skeleton_rules_check.py` (9). Every check is proven: `BREAK=<name>` breaks its feature on purpose, and the check must then fail.

## Credits

See `THIRD_PARTY.md`.

## Pieces joined in MeshShears

Tick a pair under Keep joined in MeshShears before you export. When the zip (or the all-pieces .glb) opens here, the
smaller piece is attached to the bigger one and stitched to it at the points they share: while both are Solid they move
as one; once one is Cloth, its stitches hold it to the other while that one stays Solid. A MeshShears zip opens each
piece once (its one-file-a-piece copies are skipped).
