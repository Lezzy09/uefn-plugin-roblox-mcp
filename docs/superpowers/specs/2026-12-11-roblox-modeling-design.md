# Modeling assets for Roblox with Blender — design

Date: 2026-12-11. Status: approved 2026-12-11 (plan: `docs/superpowers/plans/2026-12-11-roblox-modeling.md`). Open: does the agent publish by itself when an asset is done? Until answered, it asks first.

## Intent

When a person asks an agent for an asset in a Roblox game ("make me a treasure chest", "a sci-fi
crate for the shop"), the agent models it **for real in Blender**, through the Ducky `blender`
plugin, and brings it into the open Studio place by itself. No piling up of Parts in Studio, no
manual import by the person. Any style (low poly, realistic, anime, voxel…): the Blender style
packs already cover style; what is missing is everything Roblox-specific between Blender and the
place.

The person asked for quality over ease, and the plugin is used by many people: nothing may depend
on one account, machine or path. The product is the tool the agent uses (see, check, act,
publish), not the asset itself.

## The three projects, in order

1. **Static assets with PBR textures** (props, decor, weapons held in hand, buildings) — this
   document.
2. Rigged characters and creatures (skinning to Roblox's rules, played by the Animator).
3. Avatar accessories (attachments, cage, UGC validation).

2 and 3 reuse the pipe built here; each gets its own design.

## Goals

1. An agent goes from "asset in Blender" to "asset in the place" with one call, and sees it in
   Studio seconds later, as often as it changes the model (live preview, no upload, no key).
2. One call makes the asset permanent: uploaded to the right owner, rebuilt in the place with
   every PBR map, replacing the preview where it stood.
3. Roblox's limits are checked before anything reaches Studio, with an answer the agent can act
   on in Blender (which object, which limit, what to do).
4. The agent sees the result from several angles without writing camera code.
5. A place is never left with preview parts that turn invisible after reopening, silently.
6. Works for everyone: owner detected from the open game, the person's own key, no ids or paths
   of ours.

## Non-goals

- Rigged meshes, avatar accessories (projects 2 and 3).
- AI mesh generation (meshy, official `generate_mesh`): other plugins; their output can still go
  through this pipe once cleaned in Blender.
- Changing the `blender` plugin's repo. Roblox export guidance lives in our skill.
- Hand-made LODs: Roblox makes its own (RenderFidelity Automatic).
- Driving Studio's 3D Importer: UI only, a plugin cannot start it.

## Anti-goals (failure even if it "works")

- Parts that look fine now and are invisible after the person reopens the place.
- An upload on every small change (moderation, clutter in the person's inventory).
- Assets at the wrong scale (FBX's ×100) or with only a base color when the model had PBR maps.
- Anything that works only because the asset owner is Lezzy.

## Facts checked in Studio (2026-12-11, my test Studio, local place)

| Fact | Result |
|---|---|
| `AssetService:CreateEditableMesh` + `CreateEditableImage` → `CreateDataModelContentAsync` → `CreateMeshPartAsync`, `TextureContent`, `SurfaceAppearance.ColorMapContent` from a plugin | Works, shows at once, textured (UVs from `AddUV`/`SetFaceUVs`) |
| That MeshPart serialized (SerializationService), Studio restarted, deserialized | MeshPart and SurfaceAppearance come back, **mesh and texture are gone: invisible**. Content type `Opaque`, session only — as the DevForum post says |
| Open Cloud `assetType=Model` from **FBX** | Approved at once; MeshPart + base color as `TextureID`; **×100 scale** (Blender meters → cm) |
| Open Cloud `assetType=Model` from **GLB** (mime `model/gltf-binary`; our `cloud.py` sends `application/octet-stream` → HTTP 400) | Approved at once; MeshPart + base color as `TextureID`; **1 Blender unit = 1 stud**; node hierarchy kept (Model → MeshPart) |
| Other PBR maps in either upload | **Not kept** (only `TextureID`) |
| Plugin creates `SurfaceAppearance`, sets `ColorMap = "rbxassetid://…"` (and `ColorMapContent = Content.fromUri`) | Works |
| `InsertService:LoadAsset(id)` from the plugin, own asset | Works; wraps the asset in a `Model` named "Model" |
| Same PNG in two uploads | Same image asset id (Roblox dedupes) |

Still to check while building (each changes a detail, not the design): EditableMesh/EditableImage
size limits in edit mode; whether preview works in a place saved to Roblox without "Allow Mesh /
Image APIs" or without an ID-verified owner; the image resolution Roblox keeps on upload (1024 or
4K); whether a hub message of several MB reaches the plugin in one piece (300 000 bytes is
checked).

## Approaches (picked: C)

- **A. Upload only.** Export → Open Cloud → insert. Permanent and real, but every change waits on
  an upload and moderation, needs a key, and fills the inventory with drafts.
- **B. Live only (EditableMesh + data-model content).** Instant, no key — but checked above: the
  asset is invisible after reopening. Unusable alone.
- **C. Both (picked by the person).** B while the agent works, A once the asset is done. Same idea
  as animations and textures already in the plugin: works with zero uploads, permanent once
  published.

## Design

### Exchange format: GLB

The agent exports a GLB from Blender (recipe in the skill, below). Reasons: 1 unit = 1 stud
(checked), textures embedded in one file, PBR maps carried as glTF material slots, and Open Cloud
accepts it. FBX is not used.

### Scale

Blender works in real meters (the `scale_library` of the blender skill). Roblox's character is
about 5 studs for 1.8 m: **1 stud = 0.28 m**, so 1 m = 3.571 studs. The tools apply that factor
when building the MeshParts (MeshPart `Size` scales the mesh), with a `studs_per_meter` parameter
to override (stud-style games built at 1 m = 1 stud, say). The answer always states the final size
in studs and meters. *(My call: the agent can then keep using real-world sizes everywhere.)*

### Reading the GLB (backend, pure Python)

`backend/glb.py` reads the binary glTF: JSON chunk, BIN chunk, accessors, node transforms,
meshes → primitives, materials (baseColor, normal, metallicRoughness, emissive, alpha mode),
embedded PNG/JPEG images. Pillow (already used by the capture) decodes images. No new dependency.
One **part** = one primitive (one material) after applying its node's world transform: Roblox
allows one material per MeshPart, so a model with 3 materials becomes 3 MeshParts in one Model —
what Studio's own importer does.

### Checks (backend, before anything is sent) — `backend/mesh_check.py`

Errors (nothing is sent, the answer says what to fix in Blender):
- more than 20 000 triangles in one part (Roblox's MeshPart limit) — "decimate or split object X";
- a part without UVs while its material has a texture;
- no geometry, or NaN/huge coordinates;
- size in studs above 2048 on an axis (Roblox part limit).

Warnings (sent anyway):
- texture larger than what Roblox keeps (resized, says so);
- non-manifold or open mesh (Studio's solid modeling crashes on non-manifold data-model meshes,
  DevForum) — matters only if someone unions it;
- many tiny parts (draw calls); a material with no texture and plain grey (looks unfinished);
- pivot far from the base center.

Tested with small GLBs built in the tests (no Blender needed for the test suite).

### Preview — `roblox_studio_mesh_preview(path, name="", position=None, studs_per_meter=3.571, views=True, session="")`

1. Read + check the GLB.
2. Send each part to the plugin: positions, normals, UVs, triangle indices, and per material the
   images as RGBA, downscaled to the preview limit. glTF's packed metallicRoughness is split into
   two grey maps (G = roughness, B = metalness); normal map kept as is (glTF and Roblox both use
   OpenGL-style +Y — to check on a real asset). Large payloads go in chunks (new plugin method,
   below).
3. Plugin method `mesh_preview`: EditableMesh/EditableImage → `CreateDataModelContentAsync` →
   MeshPart per part + SurfaceAppearance (ColorMap, NormalMap, RoughnessMap, MetalnessMap; alpha
   mode → `AlphaMode`), sized by `studs_per_meter`, anchored, `CollisionFidelity` Box (preview only).
   Grouped in a Model named after the asset, attributes `DuckyAsset = name`,
   `DuckyAssetState = "preview"`, `DuckyAssetSource = <hash of the GLB>`. A preview of the same
   name **replaces** the previous one at the same CFrame (the agent iterates in place). Placed at
   `position`, else on the ground in front of the edit camera. One undo step.
4. `views=True`: four pictures (front, side, back, ¾) framed on the asset's bounding box, as one
   sheet, through the existing capture. The agent compares them with the Blender viewport.
5. Answer: parts, triangles, size in studs and meters, warnings, the sheet, and a plain line: "Preview
   only: invisible after the place is reopened. Publish it to keep it."

If Studio refuses the Editable APIs (published place without "Allow Mesh / Image APIs", owner not
ID-verified), the answer says so and says that `roblox_mesh_publish` still works.

### Publish — `roblox_mesh_publish(path, name="", group_id="", session="")`

1. Read + check the GLB (same checks).
2. Owner: the group that owns the open game, else the key's account (`owner_group`, as for
   animations); `group_id` forces one.
3. Upload the GLB as `Model` (fix the mime: `model/gltf-binary`; `.gltf` refused, GLB only). Wait
   for the operation (moderation result in the answer; pending or rejected → said plainly).
4. Upload each extra map (normal, roughness, metalness, emissive) as `Image`, PNG at full kept
   resolution. Base color is already in the model.
5. Plugin method `mesh_place`: `LoadAsset`, unwrap Roblox's "Model" wrapper, match MeshParts to
   GLB primitives (by order and name), add the SurfaceAppearance with every map (ColorMap from the
   uploaded `TextureID`, then `TextureID` cleared), apply `studs_per_meter`, `CollisionFidelity`
   from size (Box for small, Hull default, PreciseConvexDecomposition only when asked),
   `RenderFidelity` Automatic. It **replaces the preview** of the same name (same CFrame and
   parent), or is placed like a preview if there is none. Attributes: `DuckyAssetState =
   "published"`, `DuckyAssetModelId`, source hash. One undo step.
6. A copy is put in `ServerStorage.DuckyAssets` *(my call: so the person can reuse it without
   searching their inventory; skipped if they say no)* — to be confirmed with the person.
7. Answer: asset ids, owner, what was placed, the four views.

Publishing the same unchanged GLB (same hash) again reuses the ids found on the placed asset and
uploads nothing.

### Plugin side

New methods in `scripts/studio/src/methods/mesh.ts`: `mesh_chunk` (receive base64 pieces of a
payload into a session buffer, keyed by an id, freed after use or after 2 minutes),
`mesh_preview`, `mesh_place`. Everything runs in edit context only. Protocol table in
`docs/studio-link.md` updated.

### Audit

`roblox_studio_audit` gets a rule: any Model with `DuckyAssetState = "preview"` → error "invisible
after reopening; publish it (`roblox_mesh_publish`) or delete it". Goal 5.

### Skill — `skills/roblox/references/modeling.md` (+ route in SKILL.md)

Tells the agent: for any asset request in a Roblox game, model in Blender with the `blender`
skill and its quality bar (blockout at real scale, screenshot after each change, multi-angle, QA
score), keeping Roblox's budget in mind (triangles per part, one material per part, textures ≤ the
kept size, PBR maps in Principled BSDF only). The exact bpy export recipe (GLB, +Y up, apply
modifiers, selected collection only, images embedded as PNG, origin at the base center). Then
`roblox_studio_mesh_preview` after each meaningful change, `roblox_mesh_publish` when done, and
never leave a preview in a place. The Blender skill's own route table points to `uefn_export`;
ours is the one to follow for Roblox.

## Testing

- Unit (pytest, like the 32 audit tests): GLB reader on GLBs written by the tests (multi-material,
  node transforms, packed metallicRoughness, missing UVs, 20 001 triangles); checks; chunking;
  owner choice; mime fix; same-hash reuse.
- In my test Studio (never the person's): a real Blender asset with 3 materials and full PBR →
  preview → views → publish → serialize + restart Studio + deserialize → still visible with every
  map. Preview replaced in place. Audit flags a leftover preview.
- A published place with Editable APIs off: preview refuses cleanly, publish works.

## What is left to the builder

Chunk size; exact camera framing for the views; how to match MeshParts to primitives if Roblox
reorders them (names first, then triangle counts); where previews land when the camera looks at
the sky; the texture size limits found while checking.
