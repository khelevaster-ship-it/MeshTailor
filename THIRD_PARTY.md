# Third-party code

| What | Where | Licence |
|---|---|---|
| three.js r128 with its loaders (GLTF, OBJ, MTL, FBX, STL, PLY, DRACO, NURBS) and GLTFExporter | `vendor/` | MIT, see `three_LICENSE.txt` |
| Draco decoder (inlined in `vendor/draco_assets.js`) | `vendor/` | Apache 2.0 (Google) |
| fflate | `vendor/fflate.min.js` | MIT (Arjun Barrett) |
| coi-serviceworker | `coi-serviceworker.js` | MIT, see `coi-serviceworker_LICENSE.txt` |
| MakeHuman base mesh and macro targets (from MPFB2), packed | `body_shapes.js` | CC0 (MakeHuman team) |
| Finger knuckle places (eight numbers: where the knuckle sits between wrist and fingertip, the median of 50 people), measured from ContactPose's recorded hands | `body_core.js` (`KNUCKLE`) | ContactPose data MIT (Brahmbhatt, Tang, Twigg, Kemp, Hays, ECCV 2020); only the numbers are kept |
| Page styling | `style.css` | Shared with MeshShears (MIT) |
| Long robe, T-tunic, shift, chiton, wrap skirt, wrap mantle (the toga), shoulder cape, hood with cape and poncho patterns (MeshDrape pattern index, drafted by its own rules) at 10 body sizes, with those bodies' measurements | `patterns/long_robe.js`, `t_tunic.js`, `shift.js`, `chiton.js`, `wrap_skirt.js`, `wrap_mantle.js`, `shoulder_cape.js`, `hood_with_cape.js`, `poncho.js` | Free to use (made for the index). Body numbers: CDC/NCHS anthropometric data 2015-2018 (US public domain), single measurements from the Simplicity and New Look chart (facts), FreeSewing's average adult woman and man (`@freesewing/models`, MIT, Joost De Cock) |
| Trousers, leggings, shorts, tank top, tabard, Roman tunic, the fitted hood (the hood of the hoodie design "hugo") the gored cap (the crown of the deerstalker design "holmes"), the apron ("albert") and the long cloak ("lunetius"), at the index's body sizes | `patterns/trousers.js`, `leggings.js`, `shorts.js`, `tank_top.js`, `tabard.js`, `roman_tunic.js`, `fitted_hood.js`, `gored_cap.js`, `apron.js`, `roman_cloak.js` | MIT, FreeSewing design packages 4.10.2 (`@freesewing/*`, Joost De Cock, https://freesewing.eu/); notice below |
| Hide shoes and boots: the cut and the proportions of the one-piece shoe (type 2, fig. 3 and 4:3), read off the drawings; no drawing is copied | `shoe_core.js` | K. Blusiewicz, "One-piece Shoes from the Medieval Stronghold in Pułtusk in a European Context", Światowit 63 (2025), DOI 10.31338/0082-044X.swiatowit.63.18, CC BY 4.0; the kind is that of the Areni-1 shoe, R. Pinhasi and others, PLoS ONE 5(6): e10984 (2010), CC BY |
| Linen, wool, felt, knit, hide, leather and fur textures and their close-ups, the borders, the sash, the leg wraps and the fur edges | `cloth_core.js`, `trim_core.js`, `patterns/sash.js` | Made by this tool from a seed; no pictures, nothing copied |

The cloth engine (`drape_core.js`) and the page (`app.js`) were written for this tool. They take ideas from published work on position-based cloth (Müller and others), and they copy no code.

The body in the README picture (`docs/img/demo.jpg`) was made with MakeHuman (MPFB) from its base mesh and targets, which are CC0. The tunic on it was made by MeshTailor itself.

## FreeSewing (MIT)

The patterns named above as FreeSewing's were drafted with its design packages by Joost De Cock and carry this notice:

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
