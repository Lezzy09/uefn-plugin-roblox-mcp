# Roblox modeling (Blender → Studio) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An agent models an asset in Blender, previews it live in the open Studio place (no upload), then publishes it through Open Cloud with every PBR map, replacing the preview.

**Architecture:** The agent exports a GLB from Blender (skill recipe). Pure-Python backend reads and checks it, then either sends geometry + RGBA maps in chunks to the Studio plugin (EditableMesh/EditableImage → `CreateDataModelContentAsync`, session-only) or uploads the GLB as a Model plus the extra maps as Images and asks the plugin to insert it and build the SurfaceAppearance. The audit flags previews left in a place.

**Tech Stack:** Python 3 (backend, pytest, Pillow already used by the capture), roblox-ts 3.0 plugin (`scripts/studio`, `npm run build` → `assets/DuckyStudio.rbxmx`), Open Cloud Assets API, Blender 5.1+ via the `blender` Ducky plugin.

**Spec:** `docs/superpowers/specs/2026-12-11-roblox-modeling-design.md`

## Global Constraints

- Nothing tied to one account, machine or path: owner = group owning the open game, else the key's account; no asset ids in the repo.
- GLB only (`.glb`); FBX and `.gltf` refused with a message saying to export GLB.
- Default scale `studs_per_meter = 3.571` (1 stud = 0.28 m), overridable per call; both preview and publish build at 1 unit = 1 stud, then `Model:ScaleTo(studs_per_meter)`.
- Limits: 20 000 triangles per part (error), 2048 studs per axis (error), preview maps downscaled to at most 1024 px on the long side.
- One part (MeshPart) per glTF primitive (one material each), grouped in one Model named after the asset.
- Attributes on the asset Model: `DuckyAsset` (name), `DuckyAssetState` (`"preview"` | `"published"`), `DuckyAssetSource` (sha256 hex of the GLB bytes), and once published `DuckyAssetModelId`, `DuckyAssetMaps` (JSON of map → image id).
- Every Studio change through these tools is one undo step (ChangeHistoryService recording, like `edit`).
- Studio tests run only in my own test Studio on a `DuckySmoke*.rbxlx` place, never the person's window; never send keystrokes to a window.
- Commits local only; no push without the person's OK after their test. No `Co-Authored-By: Claude` line.
- Open (the person's answer pending): whether the agent publishes by itself when an asset is done. Until answered, the skill says: ask before publishing.

## Review Focus

1. A full-budget asset (19 000 triangles, 4 maps at 1024 px) must preview in under 30 s without a hub timeout — Task 9 measures it.
2. A GLB with Draco or meshopt compression (a Blender export option) must be refused with "export without compression", not crash — test in Task 2.
3. A GLB with no material, or vertex colors only, must preview as a plain part (white or the factor color), not fail — test in Task 2 and Task 3.
4. Publish when moderation is pending or rejected must place nothing, keep the preview, and say so — test in Task 7.
5. No Studio connected, or the place in a playtest, must give one readable error, not a traceback — test in Task 6.

---

### Task 1: GLB uploads get the right mime type

**Files:**
- Modify: `backend/cloud.py` (mime table in `upload_asset`)
- Test: `backend/test_cloud.py`

**Interfaces:**
- Produces: `cloud.upload_asset("x.glb", ..., asset_type="Model")` sends `model/gltf-binary`.

- [ ] **Step 1: Write the failing test** `test_upload_glb_sends_gltf_binary_mime`: patch `cloud._request` to capture the body, upload a 4-byte `x.glb`, assert `b"Content-Type: model/gltf-binary"` is in the multipart body.
- [ ] **Step 2: Run** `py -m pytest backend/test_cloud.py -q -k glb` → FAIL (`application/octet-stream`).
- [ ] **Step 3: Add** `".glb": "model/gltf-binary"` to the mime table.
- [ ] **Step 4: Run** `py -m pytest backend -q` → all pass.
- [ ] **Step 5: Commit** `git commit -m "Open Cloud: upload GLB models with their mime type"`

### Task 2: GLB reader

**Files:**
- Create: `backend/glb.py`
- Test: `backend/test_glb.py` (with a `make_glb(...)` helper that writes GLBs in the test, no Blender)

**Interfaces:**
- Produces:
  ```python
  class GlbError(ValueError): ...
  @dataclass class Image:  data: bytes; mime: str            # encoded PNG/JPEG as embedded
  @dataclass class Material:
      name: str; color: tuple[float, float, float, float]       # baseColorFactor
      metallic: float; roughness: float; alpha_mode: str         # "OPAQUE" | "MASK" | "BLEND"
      color_map: Image | None; normal_map: Image | None
      metal_rough_map: Image | None; emissive_map: Image | None
  @dataclass class Part:
      name: str; material: int | None                            # index into materials
      positions: list[tuple[float, float, float]]                # world space (node transforms applied)
      normals: list[tuple[float, float, float]]                  # computed flat if missing
      uvs: list[tuple[float, float]] | None
      triangles: list[tuple[int, int, int]]
  @dataclass class GlbAsset: parts: list[Part]; materials: list[Material]; sha256: str
  def read_glb(path: str | Path) -> GlbAsset
  ```

- [ ] **Step 1: Write the failing tests:**
  - `test_reads_one_cube` — 8 verts / 12 triangles cube → 1 part, 12 triangles, positions in ±1.
  - `test_node_transforms_are_applied` — node with translation (0,5,0) and scale 2 → max Y == 7.
  - `test_nested_nodes_multiply` — parent translation + child rotation 90° Y → expected position.
  - `test_one_part_per_primitive` — mesh with 3 primitives / 3 materials → 3 parts, `material` 0,1,2.
  - `test_embedded_images_by_slot` — material with baseColor, normal, metallicRoughness PNGs → each `Image.data` starts with `b"\x89PNG"`.
  - `test_u8_u16_u32_indices` and `test_non_indexed_primitive` (triangles = consecutive triples).
  - `test_no_material_and_vertex_colors_only` — `material is None`, reads fine.
  - `test_missing_normals_are_computed`, `test_missing_uvs_is_none`.
  - `test_draco_is_refused` — `extensionsRequired: ["KHR_draco_mesh_compression"]` → `GlbError` whose message contains `"without compression"`; same for `EXT_meshopt_compression`.
  - `test_not_a_glb` — bad magic → `GlbError("not a GLB file")`; `.fbx` path → message says export GLB.
  - `test_sha256_of_bytes`.
- [ ] **Step 2: Run** `py -m pytest backend/test_glb.py -q` → FAIL (module missing).
- [ ] **Step 3: Implement `read_glb`** with `struct` + `json` only: header (magic `glTF`, version 2), JSON chunk, BIN chunk; accessors with byteStride, componentType 5121/5123/5125/5126, `normalized`; node world matrix = parent × (T·R·S) or `matrix`; mode 4 (triangles) only, other modes → `GlbError`. Images from `bufferView` only (external URIs → `GlbError("images must be embedded")`).
- [ ] **Step 4: Run** `py -m pytest backend -q` → all pass.
- [ ] **Step 5: Commit** `git commit -m "Read GLB files: parts per material, node transforms, embedded maps"`

### Task 3: Roblox checks

**Files:**
- Create: `backend/mesh_check.py`
- Test: `backend/test_mesh_check.py`

**Interfaces:**
- Consumes: `glb.GlbAsset`.
- Produces:
  ```python
  MAX_TRIANGLES = 20000; MAX_STUDS = 2048.0; DEFAULT_STUDS_PER_METER = 3.571
  def check(asset: GlbAsset, studs_per_meter: float = DEFAULT_STUDS_PER_METER) -> dict
  # {"errors": [str], "warnings": [str],
  #  "parts": [{"name", "triangles", "material"}], "triangles": int,
  #  "size_studs": [x, y, z], "size_m": [x, y, z]}
  ```
  Each message names the part and says what to do in Blender.

- [ ] **Step 1: Write the failing tests:**
  - `test_part_over_20000_triangles_is_an_error` (20 001 → error naming the part and "Decimate or split"); 20 000 → no error.
  - `test_textured_part_without_uvs_is_an_error`.
  - `test_empty_or_nan_geometry_is_an_error`.
  - `test_size_over_2048_studs_is_an_error` (1 m cube at `studs_per_meter=3.571` → size_studs ≈ 3.571 each axis; a 600 m object → error).
  - `test_open_mesh_is_a_warning` (a single quad: edges used once → "not closed (non-manifold)").
  - `test_untextured_grey_material_is_a_warning`, `test_plain_white_no_material_is_a_warning`.
  - `test_pivot_far_from_base_center_is_a_warning` (bounding-box bottom center more than 10 % of the size from the origin).
- [ ] **Step 2: Run** `py -m pytest backend/test_mesh_check.py -q` → FAIL.
- [ ] **Step 3: Implement `check`.** Non-manifold: count undirected edges over welded positions (round to 1e-5); any edge used ≠ 2 times → warning.
- [ ] **Step 4: Run** `py -m pytest backend -q` → pass.
- [ ] **Step 5: Commit** `git commit -m "Check GLB assets against Roblox limits before sending them"`

### Task 4: Preview payload and chunks

**Files:**
- Create: `backend/mesh_payload.py`
- Test: `backend/test_mesh_payload.py`

**Interfaces:**
- Consumes: `glb.GlbAsset`, `glb.Material`.
- Produces:
  ```python
  PREVIEW_MAX_PX = 1024; CHUNK_BYTES = 256_000
  def rgba(image: glb.Image, max_px: int = PREVIEW_MAX_PX) -> tuple[int, int, bytes]
  def split_metal_rough(image: glb.Image, max_px: int = PREVIEW_MAX_PX) -> tuple[tuple[int,int,bytes], tuple[int,int,bytes]]  # (roughness=G, metalness=B), grey RGBA
  def preview_payload(asset: GlbAsset, name: str) -> str   # JSON text, layout below
  def chunks(text: str, size: int = CHUNK_BYTES) -> list[str]
  ```
  Payload JSON (the plugin's contract, Task 5):
  ```
  {"name": str, "parts": [{"name": str, "material": int|-1, "vertices": n, "triangles": m,
     "geometry": base64( n*3 f32 positions | n*3 f32 normals | n*2 f32 uvs (zeros if none) | m*3 u32 indices ), little-endian}],
   "materials": [{"name": str, "color": [r,g,b,a], "alpha_mode": str, "metallic": f, "roughness": f,
     "maps": {"color"|"normal"|"roughness"|"metalness"|"emissive": {"w": int, "h": int, "rgba": base64}}}]}
  ```

- [ ] **Step 1: Write the failing tests:** `test_geometry_layout_round_trips` (decode with `struct` back to the part's numbers), `test_maps_are_downscaled_to_1024` (2048×512 PNG → 1024×256), `test_metal_rough_split_reads_green_and_blue`, `test_no_material_is_minus_one`, `test_chunks_rejoin_exactly` (3 MB text → `"".join(chunks(t)) == t`, every chunk ≤ 256 000 bytes).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** with Pillow (`Image.open(BytesIO)`, `.convert("RGBA")`, `thumbnail((max_px, max_px), LANCZOS)`), `struct.pack("<…f")`, `base64`.
- [ ] **Step 4: Run** `py -m pytest backend -q` → pass.
- [ ] **Step 5: Commit** `git commit -m "Pack GLB parts and maps for the Studio preview, in chunks"`

### Task 5: Plugin methods `mesh_chunk`, `mesh_preview`, `mesh_place`

**Files:**
- Create: `scripts/studio/src/methods/mesh.ts`
- Modify: `scripts/studio/src/methods/index.ts` (register the 3 methods), `docs/studio-link.md` (Methods table), `assets/DuckyStudio.rbxmx` (rebuilt)
- Test: `scripts/studio_smoke.py` (new checks, run against my test Studio)

**Interfaces:**
- Consumes: payload JSON of Task 4.
- Produces (protocol, edit context only; others → `fail("Meshes are built in edit mode")`):
  - `mesh_chunk {id: str, index: int, count: int, data: str}` → `{received: int}`; buffers kept per `id`, dropped after use or 120 s.
  - `mesh_preview {id: str, studs_per_meter: number, position?: Vector3 value}` → `{path, parts: int, size: [x,y,z], replaced: bool}`; on Editable API refusal → `fail("editable_apis_off: …Studio's message…")`.
  - `mesh_place {name: str, model_id: str, maps: {[material: string]: {color?, normal?, roughness?, metalness?, emissive?: "rbxassetid://…"}}, part_materials: string[], studs_per_meter: number, collision: "Box"|"Hull"|"PreciseConvexDecomposition"|"auto", source: str, server_storage_copy: boolean, position?: Vector3 value}` → `{path, parts: int, replaced: bool, copy?: path}`.
  - Both build under `Workspace`, Model named `name`, attributes from Global Constraints, `PivotTo` bottom-center at `position`, else at the camera-ray hit on the ground, else 20 studs in front of the camera; a Model with the same `DuckyAsset` attribute is replaced at its CFrame and parent. `Model:ScaleTo(studs_per_meter)` after building. One ChangeHistoryService recording each.
  - `mesh_place`: `InsertService:LoadAsset`, unwrap Roblox's `"Model"` wrapper, match MeshParts to `part_materials` by name then by order, set `SurfaceAppearance` (ColorMap from the part's `TextureID`, then clear `TextureID`; other maps from `maps`), `AlphaMode` Overlay/Transparency from alpha_mode, `RenderFidelity` Automatic, `CollisionFidelity` auto = Box when largest side < 4 studs else Hull. `server_storage_copy` clones into `ServerStorage.DuckyAssets` (created if missing).

- [ ] **Step 1: Add smoke checks** (fail first): send a two-material cube payload built by `mesh_payload.preview_payload` in 3 chunks → `mesh_preview` returns 2 parts, `size` ≈ 3.571×3 studs (2 m cube); a second preview with the same name → `replaced: true`, still one Model; `run` reads `DuckyAssetState == "preview"`; Ctrl+Z (via `run` ChangeHistoryService:Undo) removes it.
- [ ] **Step 2: Run** `py scripts/studio_smoke.py` on `DuckySmoke*.rbxlx` → the new checks FAIL (unknown method).
- [ ] **Step 3: Implement `mesh.ts`** (`buffer`, `EncodingService:Base64Decode`, `AssetService:CreateEditableMesh/CreateEditableImage`, `AddVertex/AddNormal/AddUV/AddTriangle/SetFaceUVs/SetFaceNormals`, `WritePixelsBuffer`, `CreateDataModelContentAsync`, `CreateMeshPartAsync`, `SurfaceAppearance.*MapContent`).
- [ ] **Step 4: Build and run** `cd scripts/studio && npm run build`, reinstall the plugin, restart my test Studio, `py scripts/studio_smoke.py` → all PASS. Capture one picture: both materials visible, textured.
- [ ] **Step 5: Commit** `git commit -m "Studio plugin: build mesh previews and place published meshes"` (with the rebuilt `assets/DuckyStudio.rbxmx`).

### Task 6: Tool `roblox_studio_mesh_preview` with four views

**Files:**
- Create: `backend/studio_mesh.py`
- Modify: `backend/studio_tools.py` (call `studio_mesh.register(tool, ask)` at the end of `register_tools`; `studio_mesh` imports `studio_tools` names such as `owner_group` and `save_picture` inside its functions, to avoid a circular import), `backend/studio_capture.py` (`contact_sheet(..., labels: list[str] | None = None)`)
- Test: `backend/test_studio_mesh.py`

**Interfaces:**
- Consumes: `glb.read_glb`, `mesh_check.check`, `mesh_payload.preview_payload/chunks`, plugin methods of Task 5, `studio_capture.grab/contact_sheet`.
- Produces:
  ```python
  def preview(ask, path: str, name: str = "", position: list[float] | None = None,
              studs_per_meter: float = 3.571, session: str = "") -> dict
  # {"name", "parts", "triangles", "size_studs", "size_m", "warnings", "replaced", "note": PREVIEW_NOTE}
  PREVIEW_NOTE = "Preview only: invisible after the place is reopened. Publish it (roblox_mesh_publish) to keep it."
  def views_code(model_path: list[str], view: str) -> str   # view in ("front","side","back","three_quarter"); frames the bounding box
  ```
  Tool: `roblox_studio_mesh_preview(path, name="", position=None, studs_per_meter=3.571, views=True, session="")` → `[json, Image]` like `roblox_studio_capture` (sheet labelled Front / Side / Back / ¾).
  `name` defaults to the GLB file stem.

- [ ] **Step 1: Write the failing tests** with a fake `ask` recording calls: `test_errors_stop_before_studio` (20 001-triangle GLB → `ok: false`, no `ask` call), `test_sends_chunks_then_preview` (method order `mesh_chunk`×n then `mesh_preview`, ids equal), `test_answer_says_preview_only` (`note == PREVIEW_NOTE`), `test_editable_apis_off_points_to_publish` (fake `mesh_preview` fails with `editable_apis_off` → error mentions "Allow Mesh / Image APIs" and `roblox_mesh_publish`), `test_no_studio_is_one_readable_error` (fake `ask` raises `HubError("No Studio connected")` → `{"ok": false, "error": "No Studio connected"}`), `test_fbx_path_says_export_glb`.
- [ ] **Step 2: Run** `py -m pytest backend/test_studio_mesh.py -q` → FAIL.
- [ ] **Step 3: Implement** `preview`, `views_code` (camera at distance = bounding radius / tan(FOV/2) × 1.15, looking at the center; front looks along −Z of the model, Roblox's forward) and the tool; restore the edit camera's CFrame and type after the four grabs.
- [ ] **Step 4: Run** `py -m pytest backend -q` → pass; then in my test Studio: preview a GLB made by Blender CLI in the lab, read the sheet (four different angles, asset centered, not clipped).
- [ ] **Step 5: Commit** `git commit -m "roblox_studio_mesh_preview: see a Blender asset in Studio at once, from four sides"`

### Task 7: Tool `roblox_mesh_publish`

**Files:**
- Modify: `backend/studio_mesh.py`
- Test: `backend/test_studio_mesh.py`

**Interfaces:**
- Consumes: `cloud.upload_asset/wait_operation`, `studio_tools.owner_group`, plugin `mesh_place`, `split_metal_rough` (full resolution, `max_px=4096`), `views_code`.
- Produces:
  ```python
  def publish(ask, upload, path: str, name: str = "", group_id: str = "", studs_per_meter: float = 3.571,
              collision: str = "auto", server_storage_copy: bool = True, session: str = "") -> dict
  # {"name", "model_id", "maps": {material: {slot: id}}, "owner": "group N" | "the key's account",
  #  "reused": bool, "placed": path, "copy": path | None}
  ```
  `upload(file, display_name, asset_type, group_id) -> asset_id` wraps upload + wait (injected for tests). Owner read in Studio (`game.CreatorType`, `game.CreatorId`) through `run`. Reuse: if a Model with `DuckyAsset == name` has `DuckyAssetSource == sha256` and `DuckyAssetModelId`, upload nothing.

- [ ] **Step 1: Write the failing tests:** `test_uploads_glb_as_model_then_maps_as_images` (one Model upload, one Image per extra map; base color not uploaded separately), `test_owner_is_the_games_group`, `test_owner_falls_back_to_key_account`, `test_group_id_forces_owner`, `test_same_hash_uploads_nothing`, `test_moderation_pending_places_nothing` (fake upload raises `CloudError("upload rejected: …")` or pending → `ok: false`, no `mesh_place` call, error says the preview is kept), `test_no_key_says_where_to_put_it` (Ducky > Settings > Roblox).
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** `publish` and the tool `roblox_mesh_publish(path, name="", group_id="", studs_per_meter=3.571, collision="auto", server_storage_copy=True, session="")` returning the answer plus the four-view sheet.
- [ ] **Step 4: Run** `py -m pytest backend -q` → pass.
- [ ] **Step 5: Commit** `git commit -m "roblox_mesh_publish: upload a Blender asset with every PBR map and replace its preview"`

### Task 8: Audit flags leftover previews

**Files:**
- Modify: `scripts/studio/src/methods/audit.ts` (collect `previews: [{path, name}]` for Models with `DuckyAssetState == "preview"`), `backend/studio_audit.py` (rule), `assets/DuckyStudio.rbxmx` (rebuilt), `docs/studio-link.md` (Audits table)
- Test: `backend/test_studio_audit.py`

**Interfaces:**
- Produces: rule `"asset_preview": ("error", "Asset preview left in the place", "It is invisible after the place is reopened: publish it with roblox_mesh_publish, or delete it.")`.

- [ ] **Step 1: Failing test** `test_asset_preview_is_an_error`: `facts = {"previews": [{"path": ["Workspace", "Chest"], "name": "Chest"}]}` → `one(facts, "asset_preview")["severity"] == "error"`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** in `_world_findings` and the plugin collection.
- [ ] **Step 4: Run** `py -m pytest backend -q`, rebuild the plugin, audit my test place with a preview in it → the finding is there.
- [ ] **Step 5: Commit** `git commit -m "Audit: flag asset previews left in a place"`

### Task 9: Skill and end-to-end check in Studio

**Files:**
- Create: `skills/roblox/references/modeling.md`
- Modify: `skills/roblox/SKILL.md` (route row `modeling` — "Any asset/model/prop request: model in Blender, preview, publish"), `docs/studio-link.md` ("Meshes" section with the checked facts and limits found)

**Interfaces:**
- Consumes: everything above; the `blender` skill (quality bar, `scale_library`, `qa-review`).

- [ ] **Step 1: Write `modeling.md`:** when to use; Blender loop (blender skill quality bar, real meters, one material per part, Principled BSDF maps only, ≤ 20 000 triangles per part, origin at base center); exact export call:
  ```python
  bpy.ops.wm.save_as_mainfile(filepath=..., copy=True)   # separate call first
  bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True,
      export_yup=True, export_apply=True, export_image_format="AUTO",
      export_draco_mesh_compression_enable=False)
  ```
  then `roblox_studio_mesh_preview` after each meaningful change, compare the sheet with the Blender viewport, `roblox_mesh_publish` when done (ask the person first — Global Constraints), never leave a preview; what each error means and the Blender fix.
- [ ] **Step 2: End-to-end in my test Studio** (Blender CLI in the lab, never the person's windows): a crate with 3 materials and full PBR (color, normal, roughness, metal) at 19 000 triangles → preview (time it: < 30 s; Review Focus 1) → sheet → publish → preview replaced at the same CFrame → serialize the Model, restart my Studio, deserialize → visible with every map (capture) → preview and published copies overlap in orientation (no mirrored or rotated asset).
- [ ] **Step 3: Editable APIs off:** a place saved to Roblox with "Allow Mesh / Image APIs" off → preview refuses with the message of Task 6, publish works.
- [ ] **Step 4: Record** in `docs/studio-link.md` the limits found (EditableMesh/EditableImage sizes in edit mode, the image resolution Roblox keeps, normal-map convention); fix any constant above that the facts contradict, with its test.
- [ ] **Step 5: Run** `py -m pytest backend -q` → pass; **Commit** `git commit -m "Skill: model Roblox assets in Blender, preview and publish; checked end to end in Studio"`; update the progress memory. No push without the person's OK.
