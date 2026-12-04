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
| Long robe pattern (MeshDrape pattern index, drafted by its own rules) at 10 body sizes, with those bodies' measurements | `patterns/long_robe.js` | Free to use (made for the index). Body numbers: CDC/NCHS anthropometric data 2015-2018 (US public domain), single measurements from the Simplicity and New Look chart (facts), FreeSewing's average adult woman and man (`@freesewing/models`, MIT, Joost De Cock) |

The cloth engine (`drape_core.js`) and the page (`app.js`) were written for this tool. They take ideas from published work on position-based cloth (Müller and others), and they copy no code.

The body in the README picture (`docs/img/demo.jpg`) was made with MakeHuman (MPFB) from its base mesh and targets, which are CC0. The tunic on it was made by MeshTailor itself.
