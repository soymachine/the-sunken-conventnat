# Ship models

A `.glb` here named after a ship class replaces the procedural ship of that class:

`line.glb` · `frigate.glb` · `ironclad.glb` · `schooner.glb` · `cutter.glb` · `merchant.glb`

Present now: all six. They were generated with Meshy (sources in `models/`, with the exact commands in
`models/README.md`) and prepared with the script below. Two have a refit on top:

- `line.glb` — `tools/refit_line.py`: a plank deck over the generated one, framed stern and quarter
  windows, and a swivel deck gun;
- `merchant.glb` — `tools/refit_merchant.py`: the crates fused into the hull are replaced by three
  separate ones, `crate_0` to `crate_2` from stern to bow, which the game removes one per crate plundered.

All six are colour-graded to one palette by `tools/grade_fleet.py`. A new model should go through it
too, or it will stand out from the rest.

## A deck gun

A model may carry a gun that turns to its target. The game looks for three nodes by name:

- `cannon` — the pivot: it turns about its vertical axis; the barrel must point along +X at rest;
- `barrel` — a child of `cannon`, pushed back along X for the recoil;
- `muzzle` — a child of `barrel` at the mouth: where shots, flash and smoke start.

When the player's ship with a gun is afloat, every shot is fired from it.

## Preparing a model

Run models from an image-to-3D service through `tools/prepare_ship.py` (needs Blender's Python module:
`pip install bpy`, Python 3.13):

```bash
python tools/prepare_ship.py -- downloaded.glb public/models/frigate.glb --squares 4 --bow=-x
```

It merges duplicate vertices, turns the bow to +X, scales the hull to exactly 1.0 long with the
waterline at height 0, narrows the beam and lowers the masts to the game's proportions, shrinks the
texture to 1024 px JPEG, and writes the deck height into the file. Options:

| Option | Default | Meaning |
|---|---|---|
| `--bow` | `-x` | Which way the bow points in the downloaded model (`+x` or `-x`) |
| `--squares` | `5` | Length of this ship on the chart |
| `--beam` | `0.74` | Widest hull beam allowed, in squares (a row is one square); a narrower model is left as it is |
| `--height` | `2.6` | Highest mast top allowed above water, in squares; a lower model is left as it is |
| `--waterline` | `0.45` | Waterline as a fraction of keel-to-deck height |
| `--deck` | measured | Deck height in source units, if the measurement is off |

The game keeps the model's texture and applies its own engraving shading over it. A model that is not
prepared still loads: it is laid along its longest side, scaled to the hull length and set on the water,
but its bow may face the wrong way and it may be too wide for its row.

## Flat colours (0.33.1)

The six ships no longer carry a texture. `tools/flatten_colors.py` gave every triangle one colour: the texture's
dominant colour under it, snapped to a ten-colour palette per ship, with stray triangles taking their
neighbours' colour. The colours are stored per vertex (COLOR_0). This removes the blur that came from the texture's
many small UV islands. The originals are in git history (before 0.33.1); to redo one:

    python3 tools/flatten_colors.py <original.glb> public/models/<kind>.glb --colors 10

In the game, `src/render/ships.ts` paints the deck band, the inside of the bulwarks and the rail tops one plank
colour, and draws pale canvas as clean cloth.

### Thinner sails

`tools/thin_sails.py` squeezes each sail of a flattened model fore-and-aft towards its yard (`--factor`, share of the old depth). The Ship of the Line was run at 0.45.

### Compressed at build time

`npm run build` runs `tools/compress-models.mjs`, which compresses every model in `dist/models` with meshopt (about a third of the size; `gull.glb` is left alone because its wings are bent vertex by vertex). The files here stay uncompressed so the tools above can keep editing them.

## The fleet built in Blender (in play since 0.53.0)

The six ships in play are built from code in Blender by `tools/build_ships.py` (no image-to-3D service):

    blender -b --python tools/build_ships.py -- <kind> public/models/<kind>.glb

They carry `clean: 1` in the hull's extras (the game paints no deck or strake over them), write COLOR_0 in linear
light, brace the square sails' yards round (`BRACE`) so their faces show to the camera above, and the ironclad
marks its funnel mouth with an empty named `funnel_mouth`, where its smoke rises. The earlier Meshy models, and the
notes above about preparing them, are in git history (before 0.53.0). A before-and-after sheet is in
`docs/blender/flota_comparacion.png`.

## Deck guns reviewed (0.54.0)

- The Ship of the Line's and the frigate's long gun moved from the waist, where the courses and the bulwark hid it,
  to the forecastle, on a low wooden platform (`deck_gun(..., raised=)`) that lifts it clear of the bulwark. Its
  height is measured on the built hull (`surface_z`) rather than taken from the hull's deck line.
- Every long gun is a quarter of a square long (was a fifth), so it still reads at play distance.
- The ironclad's turret is a riveted drum with a bevelled roof, a sighting hood and a gun port, and a Dahlgren
  gun run well out of it. The pilot house and ventilators moved aft, out of the gun's swing, and the turret sits a
  little forward so the gun clears the funnel when trained aft.

A sheet of the six guns up close is in `docs/blender/canones_revisados.png`.

## Detail and consistency pass (0.55.0)

- The painted strakes, wales and gun-port rows follow the sheer (`Hull.sheer`) and run unbroken from stem to stern;
  the bulwark raised over the poop and forecastle takes the top strake's colour. Before, they stepped up where the
  castles rose (most visible on the merchantman and the Ship of the Line).
- Wooden ships: a beakhead with figurehead and head rails (three-masters), catheads with anchors, deadeyes in the
  chains, topmast backstays, a spritsail yard with dolphin striker and martingale, a breastwork with doors at the poop
  and forecastle, stern lanterns, a painted stern board, quarter galleries with windows, cap and drop, a proper boat
  on chocks in place of the box, and hammocks in the nettings along the waist of the Ship of the Line and frigate.
  The schooner and the cutter fly an ensign from the gaff.
- Ironclad: plate seams on the casemate, funnel guys, bollards, hatches, an anchor at each hawse with its chain, and
  two boats in davits aft.

Triangles grow by about a fifth (line 12.5k → 15.3k). Before-and-after sheets: `docs/blender/detalle_antes_despues.png`
and `docs/blender/perfil_antes_despues.png`.
