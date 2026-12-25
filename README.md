<p align="center"><img src="docs/img/before_after.jpg" width="800" alt="MeshTailor: an AI-made Meshy model with its clothes fused to the body, the same model cut into pieces in MeshShears, and a generated body wearing a new tunic made by MeshTailor with the boots, belt, strap, shoulder pad and knife fitted to it."></p>

<!-- the video: when the uploaded GitHub video link exists, it replaces the next line -->
<p align="center"><a href="https://khelevaster-ship-it.github.io/MeshTailor/docs/video/meshshears_meshtailor_workflow.mp4"><img src="docs/img/video_poster.jpg" width="800" alt="Video, 80 seconds: from one fused Meshy model to game-ready clothes, recorded from the live MeshShears and MeshTailor sites. Click to watch."></a></p>

<p align="center"><b>If MeshTailor saves you time, a star helps other people find it.</b></p>

<p align="center">A browser tool that turns clothes cut out of a 3D model into clean new garments and fits them,<br>with their belts, boots and gear, onto any body. Then drape, pin and fix by hand, and export the dressed model.</p>

<p align="center"><img src="https://img.shields.io/badge/version-0.9%20beta-39c5cf" alt="Version 0.9, beta"> <img src="https://img.shields.io/badge/checks-proven%20by%20breaking-39c5cf" alt="Every check proven by breaking its feature"> <img src="https://img.shields.io/badge/runs%20in-your%20browser-8b949e" alt="Runs in your browser"> <img src="https://img.shields.io/badge/uploads-none-8b949e" alt="Your model is never uploaded"> <img src="https://img.shields.io/badge/licence-MIT-8b949e" alt="MIT licence"></p>

<p align="center"><a href="#start">Start</a> · <a href="#what-it-does">What it does</a> · <a href="#pin-notes-for-your-ai-helper">Pin notes</a> · <a href="#proof">Proof</a> · <a href="#limits">Limits</a> · <a href="GUIDE.md">Guide</a></p>

> [!NOTE]
> **Beta, and AI-made.** Claude (Anthropic) wrote the code and the checks, with the developer directing and judging
> the results by eye. No outside programmer has reviewed it yet.

## See it at work

<p align="center"><img src="docs/img/demo.jpg" width="800" alt="MeshTailor with a generated body wearing a tunic MeshTailor made from flat panels. Two numbered pin notes sit on the tunic, one at the hem and one on the chest, and the Pin notes card on the right holds what to fix at each."></p>

<p align="center"><sub>A tunic made by New garment from this cut, hung on a generated body, with two pin notes ready to hand to an AI helper.<br>The body is a MakeHuman body (CC0); the colours are plain test colours.</sub></p>

**Part of a pair.** [MeshShears](https://github.com/khelevaster-ship-it/Meshshears) cuts a fused character model
(body, clothes and props all one mesh) into separate pieces by painting on it. MeshTailor makes new garments from those pieces and fits them, with their gear, onto a
body. Pairs you tick in MeshShears' **Keep joined** (a bag and its strap) arrive here already joined where they meet.

## Start

**Try it:** https://khelevaster-ship-it.github.io/MeshTailor/

Or grab a copy (the green **Code** button, then **Download ZIP**), unzip it and double-click `index.html`. That works
offline, and your model never gets uploaded anywhere.

Open a body and the pieces (`.glb`, `.gltf`, `.obj`, `.fbx`, `.stl`, `.ply`, or a `.zip` of them, such as a MeshShears
export), or press **Load the test model** to try it on Tobb, a character from our game, already cut into his pieces. The pieces wait an arm's length beside the body. Press H on one to put it on where it was drawn to be worn,
or carry it over yourself.

## What it does

**Clothe:** open any body, press **Clothe** and pick a tunic, a dress, a long robe or a toga (one shoulder); a figure whose garment is labelled Dress (or Gown, Frock), Robe or Toga in MeshShears is offered that pattern first. MeshTailor makes it on that body from a real garment, never a made-up shape: the tunic is Tobb's (the test model's), the dress is Mara's (a healer from our game, cut in MeshShears), the toga is a one-cloth toga cut in Marvelous Designer from the developer's sketch. It is measured on the body it was made on and graded to yours (lengths by the body's marks, widths by girth), with its paint. No cut needed. The long robe (bell sleeves, floor length) comes from the MeshDrape pattern index instead: a flat sewing pattern drafted for 10 bodies from a 1-year-old to people in their 70s; the size for your figure's wearer nearest it is sized to the body, its sleeves put on along the arms. A cut labelled Robe is made from it too. Each comes out fitted, not as loose as its reference: How close starts at 50 for the tunic, 25 for the toga and the dress and 75 for the robe, the tightest at which the cloth still does not stretch (move the slider and make it again for more or less room). How close moves the whole garment together, the sleeves with the body: the cuff never closes below what the hand needs to pass.

**Send to the next tool:** the **Send to** button passes the dressed figure on to MeshGrip. The next tool opens in its own tab with the work in it. Nothing is uploaded: the file waits in your browser. Opened from disk, **Send to** saves the zip instead, and you drop it on the next tool. The zip holds the figure, every held item left beside it (a sword, a cup) as its own file, everything that came in from the tools before, and `pipeline.json`, which says what is what. **File > Export for the next tool** saves the same zip.

**Garments from sewing patterns:** the Clothe card also has a gallery of garments cut from real sewing patterns at ten body sizes, from a 1-year-old to people in their 70s: T-tunic, shift, Roman tunic, tabard, tank top, one-strap, chiton and toga (one rectangle of cloth, no seams), trousers, leggings, wrap skirt, shoulder cape, hood with cape, fitted hood, cap, sash, long cloak and apron. The size nearest your figure is sized to it, cut from flat panels and hung, over whatever it already wears. **Whole outfits:** six climates (temperate, cold forest, hot and dry, hot and wet, mountain, grassland), one press each, for a man, a woman or a child: every garment in turn from the skin out, then what is sewn or wound on it (fur edges, leg wraps, a cap's band, a sash's end), which bends with its garment in the pose check and the export. **Professions:** pick hunter, farmer, crafter, fisher, healer, keeper or elder above the climates, and the Stone Age (hides, furs and felt, the people's colour painted on the hem) or the Villager Age (cloth dyed through), and the same press puts on that profession's garb for that climate: a crafter's apron on crossed straps, a keeper's stole, an elder's cloak, a hunter's arm guards, sleeves rolled for work. **Cloth:** linen, wool twill, felt, knit, brushed hide, leather and fur in any dye, made from a seed at real size, with woven borders if you like; no pictures are used. Zoom in and each shows its own surface: threads, ribs, loops, nap, pebbles, hair. Pick a finished garment to change its **Texture**: another cloth, finer or coarser, fainter or stronger, with nothing cut again. (The page draws this at a quarter of a millimetre; a saved file carries it as fine as the garment's own picture, about 1.5 mm.) Where each pattern comes from is in [THIRD_PARTY.md](THIRD_PARTY.md).

**New garment from this cut:** pick a garment cut out of a Meshy model (it can stay where it lies beside the body: it is read where it was drawn) and MeshTailor measures it and makes a brand-new one from flat panels, sewn and hung on the body with real cloth, belt drawn in. Skirts and kilts are made too, from a cut that hangs from the waist. Its type (two shoulders, one, or a skirt) and how fitted it is are kept with the cut. It wears the paint of the cut itself (or another painted piece), and the belts and gear are fitted onto it (boots stay as drawn until the boot fit is ready). It is made in the background with a progress bar, so you can keep working.

You can also fit pieces by hand. Set a garment to Cloth and it drapes with real cloth physics; knives, boots and buckles stay Solid and never
bend. Gravity keys pull the cloth down, onto the body, sideways or off it while you work.

Then the fixes, all by hand and all undoable:

- **Show holes** lights up the body wherever it shows through a garment, so you can see every hole and gap a cut
  left, even on ragged or rounded-over edges. **Close** grows matching cloth over one, tucked under its edge.
- **Cloth brush (F):** paint over a hole as you see it and cloth grows there at the depth of the cloth around it (no body needed), the garment's own look, tucked under the edges.
- **One layer:** the selected garment remade as one sheet over the body, its outermost cloth only (linings, flaps and stacked patches gone), picture kept, fringes and tassels kept as they were, light enough to stay quick. No body needed: without one, the garment makes its own stand-in from the space it wraps round.
- **Light enough to record:** a big garment is redrawn every second or third picture while it moves (in full when it rests), and a still view is not redrawn at all, so a screen recorder keeps up.
- **Clone brush (K):** Alt-click good cloth, paint over a bad spot, and the look is copied across.
- **Tidy brush (O):** drag along a ragged edge: teeth are cut off and the edge smoothed into a line. Only the edge changes.
- **Shape brush (J):** brush over shards, spikes and flat patches and they take the shape of the good cloth around them.
- **Pin (N)** holds a spot or stitches cloth to a solid, such as a strap to its bag. **Tighten (T)** pulls cloth snug.
  **Patch (P)** brushes a gap shut.

Export gives you `dressed.glb`, or one file per piece, with every piece's points kept in the order they came in.

**Rigged export and pose check:** load a body with a skeleton and the export carries its bones, with weights copied
onto every garment where it lies on the skin and filled in smoothly where it hangs away (so a wide sleeve follows its
own arm), smoothed where bones meet, and each solid piece on the one bone it sits on, so a posing tool opens
it ready to move. Fitted belts, straps, boots and pelts follow the body's bones under them (a belt or strap only the
trunk's, so it bends at the waist and not down the thighs); a knife or buckle stays on one bone. The **pose check**
shows the dressed figure in an A pose, T pose, arms up, a crouch or a stride, with any cloth or fitted piece pushed into
the body marked in red; a garment hanging free behind the knee rules out the crouch, and says why. It reads MakeHuman, Mixamo, Unreal, Rigify, VRM, Character Creator and
3ds Max skeletons by their bone names; for any other, click its twelve joints once. **Hang the clothes in this pose** then hangs the outfit again on the posed body, layer over layer, clear of what the hands hold, and **Save as a still model** keeps the figure as it stands (GLB, no bones); from files, `node tools/hang_in_pose.js`. Clips made facing +X (as in Unreal with X forward) play one to one with **Export facing +X** on (Display card); off, the file keeps the standard glTF facing.

**The game skeleton and New body:** a body on MakeHuman's points (a MakeHuman or MPFB body) gets a full game skeleton
fitted to it the moment it opens: 125 bones (58 to animate, plus twist and helper bones that keep shoulders, elbows and
hips from collapsing) and eight weights a point. No body? **New body** makes a man, woman, child or elder from
MakeHuman's shapes, with sliders for age, muscle, weight and height, skeleton included. The skeleton and the rules for
its twist and helper bones are written out in [SKELETON.md](SKELETON.md), with reference code, free to use in any
engine. AI helpers are pointed to it by [AGENTS.md](AGENTS.md).

## Pin notes for your AI helper

For the small fixes you would rather hand to an AI coding helper than do by hand. Switch on **Pin a note** (in the
Pin notes card), click the model where something is wrong, and write what it is. Each click drops the next numbered
pin. Add as many as you like, then press **Hand off to agent**: it saves a zip with

- `notes_for_agent.md`: every pin's number, your note, the piece it is on and where it is, in the model's own units;
- `notes.json`: the same, for a program to read;
- `view.png`: the view as you see it, with the numbered pins drawn on.

**Copy notes** puts the same text on the clipboard instead. Pins are kept with your work.

Pin notes change none of the controls. They add no keys; only a plain click (or a one-finger tap) while Pin a note is
on drops a pin. Right drag, the wheel, middle drag, two-finger moves and every key do what they always do, and a drag
that starts on a pin still turns the view. MeshShears has the same pins.

## Getting around

- Click a piece to pick it up and click again to put it down, or drag and let go. Right drag turns the view, the wheel
  zooms, middle drag slides. W A S D and the arrow keys move too, R resets the view. Every key is listed in the
  corner of the screen (click its title to fold it away).
- Holding a solid: Q and E turn it. Hold Shift and drag to roll it like a ball.
- Gravity: 1 down, 2 onto the body, 3 off it, 4 to 7 sideways, 8 up, 0 off. X pauses.
- Ctrl+Z and Ctrl+Y undo and redo everything.
- Your work is kept in the browser. File, then Save project, gives you a file you can open on another computer.

## Proof

Every feature has automatic checks, and each check is proven by breaking its feature on purpose (`BREAK=<name>`) and
watching that check fail. The results are AI-made and checked by their author.

| Checks | Run | Result |
|---|---|---|
| Cloth engine | `node test/core_checks.js` | 53 pass |
| Holes: find and close | `node test/heal_checks.js` | 15 pass |
| Show holes and One layer | `node test/cover_checks.js` | 20 pass |
| New garment: pattern and cloth | `node test/garment_checks.js`, `cloth_quality_checks.js` | 13 and 6 pass |
| New garment: reading a cut | `node test/read_checks.js` | 13 pass |
| Reading a cut under a pelt, a strap or with a standing collar | `node test/read_cover_checks.js` | 4 pass; 3 breaks each fail |
| Skirts (cloth plan stage 5, 21 Dec 2026): a wrap, skirt or kilt cut from the waist down is measured (waist, hip and hem, ragged ends and tassels ignored; the part a belt hid is put back) and made as one tube open at the waist and hem, held by its own tie at the skin; How close brings in the waist, hips and hem together, never narrower than both legs; graded to a child | `node test/skirt_checks.js` | 10 pass on a made-up wrap; 9 breaks each fail |
| A skirt in the page (an unlabelled wrap on a generated man and woman: read as a skirt, asked once, made; its waist pinned so the live cloth holds it up; graded from the man to the woman its hem lies on her calves and goes with them; in a whole walk and lying down no cloth in the body, in a run stride at most 5 points (2 measured); about 0.1% of the edges, frame by frame, are pulled past three times their length at the side of the stepping leg) | `node test/skirt_page_checks.js` | 14 pass; 5 breaks each fail |
| Labels, the type and kinds cards (the card also says the cut reads as a tunic or dress) | `node test/type_card_checks.js` | 9 pass; 5 breaks each fail |
| The garment's family read from an unlabelled cut by itself (cloth plan stage 5, 18 Dec 2026): tunic family (tunics, shirts, dresses, togas, robes) when the top is above the armpits and closed; open front when a gap of 35 degrees or more runs down the waist; a skirt when the top is at the waist and the cloth crosses between the legs at mid-thigh; trousers when it doesn't (the plan's crotch rule). The tunic family and skirts have patterns: trousers and open fronts are said so and nothing is made, as for a label with no pattern | `node test/family_checks.js` | 6 pass on made-up garments; 2 breaks (DRAPE_BREAK=crotchrule, openfront) each fail |
| What each accessory is (kinds; a garment such as a tunic or underwear is known by its name and left alone) | `node test/fit_kind_checks.js` | 7 pass; 5 breaks each fail |
| How well an accessory sits (the fit measures) | `node test/fit_measure_checks.js` | 6 pass; 4 breaks each fail |
| A soft piece seated smoothly (pelt, strap: walls kept, floating pulled in, sunk pushed out, refit agrees, a worse fit falls back) | `node test/fit_seat_checks.js` | 6 pass; 5 breaks each fail |
| A belt drawn onto the garment as a ring (on the gathers' crests, let out evenly, hangers riding it unbent, a belt cut in halves read and fitted as one, a turned-down ring fit falling back only to a seat no deeper than drawn; man and child; Mara's belt, drawn sunk in her body, fitted round her made tunic) | `node test/fit_belt_checks.js` | 11 pass; 8 breaks each fail |
| The paint carried onto a new garment (only the outer cloth: no lining, no loose scraps, nothing of a strap's colour from round a hole; the hem band carried to the new hem however much longer; no colour made up) | `node test/paint_carry_checks.js` | 4 pass; 6 breaks each fail |
| The test model (opened from disk: Load the test model opens Tobb's body and all his pieces; Get dressed puts each on him where it was drawn; a piece left beside him is still read where it was drawn, so nothing has to be on him) | `node test/test_model_checks.js` | 4 pass; 3 breaks each fail |
| Clothe: Tobb's tunic and the reference toga graded to any body (man and child: the reference's kind, a loose fit with nothing inside the body or folded through, the hem where the reference's hangs) | `node test/clothe_checks.js` | 4 pass; 4 breaks each fail |
| An adjustment stays (a new garment's shoulder slid 2.5 cm by hand keeps most of the move after it is let go; the edges' memory takes the shape you leave) | `node test/hem_keep_page_checks.js` | 2 pass; 1 break fails |
| The Clothe button (asks tunic, dress, long robe or toga, makes each from its reference on a generated child, graded, with the reference's paint carried by its place on the garment, no flat blocks, and none taken from under his belt, strap or pelt or through an edge band; a piece labelled Dress offers the dress first, Robe the long robe; the long robe from a child's size, to the floor, sleeves to the wrists, no hand through the cloth) | `node test/clothe_page_checks.js` | 12 pass; 15 breaks each fail |
| Garments from the pattern index: the long robe on a man's body (no hand through the sleeves, the size for the wearer nearest the body, the neck passes the head, sized to a shorter body, to the floor, two sleeves to the wrists, nothing in the body or folded through, belted without the sleeves drawn in; How close brings it in at the hips and the skirt toward the legs, and narrows the sleeves with the body) | `node test/pattern_checks.js` | 10 pass; 11 breaks each fail |
| The bar with the five tools (order, links, this tool's step, one line, phone, no key or mouse taken; the same file in the sister tools) | `node test/bar_page_checks.js` | 15 pass; 7 breaks each fail |
| A zip that has been through the tools (pipeline.json names the figure; its steps ticked and kept; a newer tool's zip refused; other zips open as before; what other tools put in it sent on as it came, after Continue and through a project file too; the shared files as the master list has them) | `node test/pipeline_page_checks.js` | 14 pass; 11 breaks each fail |
| Send to (the work arrives whole in the next tool's page and is not kept after; from disk or with storage refused the zip is saved; a browser that opens no page gets a button) | `node test/send_page_checks.js` | 9 pass; 7 breaks each fail |
| How it works on a phone (fits the view, scrolls, closes) | `node test/phone_guide_checks.js` | 3 pass; 2 breaks each fail |
| Boots on the legs (each boot on its own leg, even two cut as one piece; turned and sized to the foot, moved over it, the sole stood 3 mm into the ground, the shaft leaned over the shin, eased out where the leg came through, a boot that fits left as drawn; man and child) | `node test/fit_boot_checks.js` | 8 pass; 6 breaks each fail |
| Straps (taut over the crests of the folds under them, sagging a little between the crests they rest on, their own width and thickness kept, never in the cloth; a pelt fitted after a strap lies on it; strap halves whose ends face each other within 6 cm are drawn together; a strap drawn thin under another piece fitted at its full width; a strap with a pad fused in fitted as its band with the pad seated over it) | `node test/fit_strap_checks.js` | 14 pass; 9 breaks each fail |
| Tobb's straps fitted in the page (they lie on his tunic, and the opening the cut left under them is closed with cloth from beside it; the tunic's own openings and the boots are left alone; one Ctrl+Z) | `node test/fit_fill_page_checks.js` | 6 pass; 3 breaks each fail |
| Tobb's strap and shoulder pad fused into one piece by MeshShears, fitted on a tunic made by Clothe (the pad graded onto his shoulder and lying on the tunic, 25 mm or nearer at its middle; each band fitted, never riding the belt whole, 20 mm or nearer, and none of it under the tunic; a band drawn on a bigger figure is turned and sized to this one before it is laid, and brought back to the pad's edge: the back one within 10 mm, 21 Dec 2026) | `node test/fused_strap_page_checks.js` | 5 pass; 6 breaks each fail |
| Fitted pieces follow a made garment (Tobb in a tunic made by Clothe: his braided belt goes round it as a ring and is worn over it, so it shows; his straps lie on it; tighten the tunic and once it rests the fitted pieces are fitted again onto it, one Ctrl+Z takes back both; a piece that cannot fit the new shape keeps its fit; his front strap fitted at its full width under the pelt; his pelt sized onto his shoulder and laid on the tunic; the pose table: his belt bends with his waist and not his thighs, his pelt follows his shoulder, his knife stays rigid on one bone) | `node test/follow_fit_page_checks.js` | 13 pass; 10 breaks each fail |
| Rigid gear riding what it hangs from (a knife on its belt hanger, a knife in a sheath on the belt, unbent, resting on the cloth (pressing it at most 3 mm, swung at most 15 degrees); a bag touching nothing left as drawn; man and child) | `node test/fit_rider_checks.js` | 6 pass; 4 breaks each fail |
| Fit onto the body and Fit all accessories (the smooth seat on the page, refit from as drawn, one Ctrl+Z, kept in saves, Out of the body guarded) | `node test/fit_page_checks.js` | 7 pass; 8 breaks each fail |
| The band's cloth (cloth plan stage 6, painting; 20 Dec 2026, so every villager wears matching finished clothes): every garment painted from one swatch of Tobb's tunic paint (patterns/band_swatch.js, cut by tools/make_band_swatch.py: its cloth, its hem band, its handprint, which is off unless asked for: Joel 20 Dec "I don't think the handprint should go on any"), at the body's size, the band unbroken over the side seams, the cloth's repeat hidden; a dye of the palette moves the cloth only. Clothe's Cloth choice picks it; the long robe, which has no paint of its own, takes it in red ochre | `node test/band_paint_checks.js`, `band_paint_page_checks.js` | 5 and 3 pass; 4 and 2 breaks each fail |
| The same cloth refitted per body (20 Dec 2026, for the game's morph targets: one garment, one paint, a morph per villager): GarmentCore.refitOnBody carries a garment made on one body onto another of the same mesh by the skin's moves, smoothed over the cloth, set back out, every fold more than 0.5 mm through itself undone | `node test/refit_checks.js` | 5 pass; 4 breaks each fail |
| The band's outfit files for the game (20 Dec 2026): `tools/band_dress_page.js` dresses a cast body in the page in the band's cloth, `tools/band_outfits.js` adds every generated body of its folder as a morph target (gen_NN, gen_NN_soft, gen_21_child; the game's 40b maths) on the body and on the garment (refitted), with each morph's joint offsets; read back as the game reads them: each morph rebuilds its generated body, the garment is clear of it alone and mixed and goes nowhere more than 1 mm through itself; and in two walking steps the skirt stays out of the legs | `node test/band_outfit_checks.js <bodies dir> <dressed dir>`, `band_outfit_pose_checks.js` (the same) | 5 and 3 pass; 4 breaks and 1 break each fail |
| An opened body keeps all eight weights a point, and so does the cloth made on it (21 Dec 2026: read as four, saved bodies' weights added to up to 1.3) | `node test/open_weights_page_checks.js` | 3 pass; 2 breaks each fail |
| Garments from the pattern index worn in layers (trousers, leggings, wrap skirt, one-strap top, cape, hood, sash): each hangs whole, outside the body and the clothes under it | `node test/outfit_checks.js` | pass; its breaks are listed at its top |
| The belt goes round everything it holds (25 Dec 2026: "Why does it look like this is wearing two togas and the belt isn't showing on the back"): every tunic or robe under a belt is drawn in at the waist; on a child in a toga over a tunic the belt shows across the whole back | `node test/belt_checks.js` | pass; breaks underbelt, sashback and togasnug each fail one |
| The toga from one piece of cloth (22 Dec 2026: "make the toga pattern out of one piece and not 2 seperate pieces"): a plain rectangle with no seam, nothing in the body or through itself, its top edge held up under the right arm, pinned on the left shoulder, closed down the left side | `node test/toga_checks.js` | pass on Tobb and Mara; its breaks are listed at its top |
| Every cloth its own surface up close (22 Dec 2026: "Every material looks like linen if you zoom in"): no two of the seven alike, each repeats with no line; on the page the threads show, the Texture controls and Ctrl+Z work, the file and a saved fitting carry them | `node test/cloth_maker_checks.js`, `cloth_page_checks.js` | pass; their breaks are listed at their tops |
| The fitted hood, caps, fur edges, leg wraps and sash ends, on a man and a woman (22 Dec 2026): the hood is sewn to the coat's own neckline and no ear comes through; the cap is cut to the head; fur closes on itself; wraps lie on the leg; who wears it is read off the build | `node test/trim_checks.js` | 31 pass; 13 breaks each fail |
| Hide shoes, boots and sandals (23 Dec 2026: "stone age so all would be fairly simple hide boots or sandals"), cut as a one-piece shoe that was dug up: outside the skin, the toe seam closed, low at the heel and high at the instep, straps on the foot, trousers in the boots, a pair for each climate in all 270 outfits | `node test/shoe_checks.js`, `shoe_page_checks.js` | pass; 8 breaks each fail |
| Clothes hung again in a pose (25 Dec 2026): the thing held is solid and in its place, a cloak drawn back from it, folds eased, the stole over the belt, aprons and togas whole with an arm at the side, no layer through another from any side | `node test/pose_checks.js`, `pose_page_checks.js` | 36 pass; 16 breaks each fail |
| The climate outfit buttons, each on another figure: one press makes the whole outfit; what is sewn on bends with its garment in four poses and is put away with it | `node test/outfit_page_checks.js` | 63 pass; its breaks are listed at its top |
| Profession outfits (22 Dec 2026: "For every profession, there is a different variation of the garb based on their climate"): 252 recipes, no two professions alike in a climate and none the same in two climates; the apron, its straps, the long cloak, the stole, the arm guards and rolled sleeves made on a man; every garment's outer side faces out | `node test/job_checks.js` | pass; its breaks are listed at its top |
| The cloth textures and the borders | `node test/cloth_maker_checks.js`, `cloth_page_checks.js` | pass |
| Pin notes, and that every control still works | `node test/pin_checks.js` | 17 pass; 7 breaks each fail |
| Bones, weights and pose check (the collarbone follows the arm) | `node test/rig_checks.js` | 40 pass; 22 breaks each fail |
| A long robe in poses (a generated elder in Clothe's long robe: the sleeves follow their own arms in T, arms up and the stride; below the hips the weights stay copied; the filled weights kept, not worked out at every pose; the knee rule rules out the crouch and the export names it; swing bones: the skirt's free cloth beside and between the legs hangs on 8 chains round the hips, which cuts its over-stretch in the stride to about a quarter (872 edges, 3,162 without; the cloth between the legs' inner sides is shared between the two legs) with no new cloth in the body; the fitted, wrist-length sleeves stay on the arm; the file's extras carry the 12 chains and the body's capsules for the game's spring, as the swing hand-off version 2: each chain's group and own spring (stiffness, damping, gravity share, wind share, cone), each joint's radius in metres and body units and its clearances, the capsules by bone name, checked by the importer's own data check (RigCore.checkHandoff), and Save dressed writes the same as dressed.swing.json beside the file) | `node test/robe_pose_page_checks.js` | 10 pass; 9 breaks each fail |
| Sleeves through the arm's range (the generated elder's long robe: its sleeves end at the wrist, Joel's card 16 Dec; no hand or thumb through a sleeve in elbow bent, elbow far, reach, arms across, arms down, T or arms up; with the arm away from the trunk no sleeve point in the body; the sleeve keeps its shape at the elbow and shoulder because the cloth keeps the skin's eight weights a point; the skin the robe covers in every checked pose goes out as its own piece, body_under_clothes, for the game to leave undrawn, never the hands, feet or head, and stays covered in poses between the checked ones; a small bare speck walled in by covered skin counts as covered, so no holes of skin stay drawn under the cloth: 96% of the covered skin hidden, was 64%; the band left drawn round an opening is one ring plus 1.2 cm at most and none where the cloth lies within 1 cm, so with the arms up the shoulder skin by the neck no longer comes through; in the checked arm poses no hidden skin is bare) | `node test/sleeve_range_page_checks.js` | 9 pass; 8 breaks each fail |
| Every garment walking (a generated man in Clothe's tunic and a woman in Clothe's dress through a whole walk, 32 frames: below the hips the cloth between the legs' inner sides is shared between the two legs, so the skirt no longer tears where the nearer leg changes: over the dress's walk 2,541 edges pulled past three times their length, was 17,048; the tunic 0, was 4,886; cloth in front of or behind a leg stays with that leg, so no skirt cloth goes into the body in any frame; as a garment hangs, the cloth just under each armpit is drawn in to within 4 mm of the trunk's side (Joel's card 17 Dec, "Fit tighter under the arm"), so the upper arm swinging in no longer meets the dress's armhole: at most 3 points in the arm in any frame, was 23; the tunic only 24 to 21, because drawing harder stretched that cloth 30-35% into the hollow under the arm (the arm comes within 0.8 cm of the chest in the stride); the robe in the stride 176 points in the body, was 254) | `node test/walk_garments_page_checks.js` | 11 pass; 5 breaks each fail (lying down and the run stride, the villager swing plan's extra poses: lying leaves no cloth in the body; in the run the dress has at most 5 points in the body, the tunic's allowed armpit squeeze is reported) |
| The shared spring (villager swing plan, 18 Dec 2026): spring_core.js is the approved hair spring (Reel F) copied unchanged from MeshBarber, plus the plan's cone, wind and ground, each off unless a chain sets it (with them off the approved numbers are unchanged); test/data/spring_cases.json (tools/make_spring_cases.js) holds 6 cases the game's C++ spring must match within 0.1 mm: a head turn, the skirt in a walk with the thighs' capsules, a steady wind, a crouch to the ground, a sudden half turn held by the cone, lying down | `node test/spring_checks.js` | 8 pass; 4 breaks each fail (MeshBarber's 6 hair cases, test/data/hair_spring_cases.json, give the same answer here, so the C++ check runs both files) |
| The swing hand-off's shared file (handoff_core.js, synced by MeshBarber): the skeleton's 48 swing and hair slots, 125 to 172 (see SKELETON.md, "Swing and hair slots"); the importer's data check, which also checks the hair's own fields; and the pair check: a dressed body's file and its hair's file share no chain, bone or capsule and are for the same figure. Three of MeshBarber's own hand-offs (test/data/hair_handoffs/) pass it | `node test/handoff_checks.js` | 4 pass; 5 breaks each fail |
| New body and the game skeleton (finger knuckles where measured hands have them, finger joints inside the fingers, the thumbs' joints where measured thumbs have them, the two palm bones a hand that let the palm cup, the skin matched to them, the shoulder joints at the centre of the shoulder's cap and the collarbones starting inside the chest, on every generated child too, old files fixed by `tools/fix_knuckles.js`, once even when the skin under the clothes is a part of its own) | `node test/body_checks.js` | 39 pass; 35 breaks each fail |
| Shoulder, twist and helper bone rules | `python3 -I test/skeleton_rules_check.py` | 9 pass; 6 breaks each fail |

The page checks run in Chromium through Playwright (`npm i playwright`). The checks for **New garment** on real cuts
and generated bodies (`hang_checks.js`, `garment_bodies_checks.js`, `garment_finish_checks.js`, `garment_page_checks.js`,
`garment_disk_checks.js`) need a set of test figures that is not in this repository; they are kept here so the method
is public.

## Limits

- Fit on a standing body. The pose check shows the fitting in a pose, carried by its bones; Hang the clothes in this pose hangs it there, for a still model: the export keeps the fit at rest.
- Rigging needs a body that already has a skeleton, or one on MakeHuman's points (it gets the game skeleton).
- New body uses MakeHuman's main shapes (sex, age, muscle, weight, height), not its face and detail shapes.
- The pose check turns the main bones and lets the collarbone follow the arm; the twist and helper bones ride along there instead of following their rules.
- A belt bigger than the hips slides down, as a real one would. Tighten it first.
- Thick garments (an inside and an outside skin, as AI-made models often have) are treated as one sheet.
- Chrome and Edge are fastest. Firefox works.

Every feature is described in detail in [GUIDE.md](GUIDE.md).

## Folder

- `index.html` and `app.js` are the page.
- `drape_core.js` is the cloth (position-based cloth on a light net; the full mesh rides on it).
- `garment_core.js` makes a brand-new garment from a cut (measured, cut from flat panels, hung); the page runs it on a core of its own, with a progress bar and Stop.
- `fit_core.js` is the accessory fitting stage (being built): what each piece is (by its label, or guessed and asked), and its parts.
- `cloth_core.js` makes the cloth textures (linen, wool, hide, fur) and the borders; `trim_core.js` sews on fur edges, leg wraps, cap bands and sash ends.
- `pose_core.js` hangs an outfit again in a pose: held things solid, a cloak drawn back from them, folds eased, no layer through another from any side.
- `shoe_core.js` makes hide shoes, boots and sandals to the feet, and tucks trousers into a boot.
- `patterns/` holds the sewing patterns at each body size (written by `tools/make_pattern_files.js`).
- `heal_core.js` and `cover_core.js` find holes and close them.
- `rig_names.js` tells which bone is which (shared with MeshPoses).
- `rig_core.js` is the bones: the weights for every piece, and the poses.
- `body_core.js` makes New bodies and fits the game skeleton; `body_shapes.js` (MakeHuman's shapes) and
  `game_skeleton.js` (the skeleton and its weights) are its data, built by `tools/make_body_data.py`.
- `skeleton_rules.json` and `tools/skeleton_rules.py` are the skeleton's shoulder, twist and helper rules (see SKELETON.md).
- `pin_notes.js` is the pin notes (the same file as in MeshShears).
- `test_model/` is the test model (Load the test model): Tobb's pieces as cut in MeshShears and his body, as script files so it opens from disk too.
- `vendor/` holds three.js and its loaders.
- `test/` holds the checks (see Proof).

## Good for

Fitting separated clothing, armour and accessories back onto a character body; dressing AI-generated 3D characters
whose clothes were cut out of one fused mesh; draping capes, sashes, skirts and straps by hand; closing the holes left
where accessories were cut out; touching up textures and ragged edges before rigging. It is a browser-based cloth
fitting and draping tool (position-based dynamics, layers, pins and stitches, hole detection from the body) that
reads GLB, glTF, OBJ, FBX, STL and PLY and exports GLB for Unity, Unreal, Godot or Blender.

## Disclosure

MeshTailor is AI-made (built by the developer with AI help).

## Credits and licence

MIT. Free to use, change and share. See [LICENSE](LICENSE). It's built on three.js (MIT), with Google's Draco decoder
(Apache 2.0), fflate (MIT) and coi-serviceworker (MIT). The body in the README picture and the New body shapes come from MakeHuman (MPFB), whose base mesh and targets are CC0. Full details are in [THIRD_PARTY.md](THIRD_PARTY.md). The cloth
engine takes ideas from published work on position-based cloth (Müller and others) and copies no code. The test model in
`test_model/` is Tobb, a character from our game: his clothes generated with Meshy (meshy.ai) by the developer and cut into pieces by hand in MeshShears, his body made with MakeHuman (CC0). `test_model/mara_dress.js` is Clothe's dress reference: Mara, a healer from our game, her clothes generated with Meshy by the developer and cut in MeshShears, her dress on her MakeHuman body (CC0). `patterns/long_robe.js` is the long robe with bell sleeves from the MeshDrape pattern index (drafted for the index by its own rules, free to use) at its 10 body sizes, with those bodies' measurements (heights from CDC/NCHS medians, children's girths from the Simplicity and New Look chart, adults from FreeSewing's average woman and man, MIT). `test_model/boy_toga.js` is Clothe's toga reference: a one-cloth toga the developer made in Marvelous Designer from his own one-shoulder sketch, on a boy's body.
