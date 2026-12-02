# Project browser — HTML redesign

Interactive prototype requested before native startup-browser integration. Open `index.html` through a local web server.
All HTML, CSS, JavaScript, fonts and illustrative preview assets live together in this directory.

## Run

```bash
python3 -m http.server 8770 --bind 0.0.0.0 --directory 'Experimental/Project browser'
```

## Implemented interactions

- **A sample workspace.** The default project plus five fixture documents, one per format the browser handles: *Harbour lights* (three
  levels, path-tracer build), *Actuator housing* and *Shaft bracket* (`.assembly`), *Housing study* (`.sketch`) and *Pump volute*
  (`.geometry`). They exist to exercise the format binding, the thumbnail rules and the paginated pages; nothing is decoded from disk and
  nothing is written. **+ New Project** still adds a blank scene for the session, and its page shows the image placeholder and the three
  steps that would fill it.
- **The file format decides the editor.** `.projectspace` (and `.project`, `.scene`, Markdown documents) open in **Frontier**; `.assembly`,
  `.sketch` and the geometry/STEP formats open in **SolidArc**. There is no Frontier | SolidArc switch: a card has one **Open in …** button, the reader
  header shows the same single button, and the Details inspector states the binding in its *Open with* card. A local file is judged by its own
  extension. The library inspector lists each format with its owning editor and notes that the binding is fixed. Launch is still a hand-off
  preview.
- **Project Zero editor look** (`ProjectZeroLook.css`, loaded last, same three-column layout): DM Sans, Outliner-style rows and
  Projects/Starred tallies, Inspector cards, numbered page pills, pill controls.
- **Studio render**: sky-to-horizon backdrop, sand floor with haze, a warm key light with 2048² soft shadows (5×5 compared taps), sky / sand
  reflections and hemisphere fill. Surface channels and CAD contours keep their plain black ground.
- **The default scene is a staged machine, not a bare frame.** The project preview builds its own set — a steel base plate with a sage rim
  and a dark machined deck, a low back wall and two uprights, a rotor of copper windings between steel end plates, bearing blocks, a shaft
  and a terminal box — then stages a crate and a spare collar on the deck. The earlier specimen is no longer composited into it. Every
  vertex is checked to be a whole ten-float record before it is uploaded; a stray number shifts every vertex after it and shreds the mesh.
- Responsive file catalogue with format filters, search, sorting and browser-local stars.
- Three fixed shared columns for both catalogue and reader: 204 px left, flexible centre, 302 px right on desktop.
- Each column owns an aligned 64 px header; the global Frontier/design-preview branding header is removed.
- Left/right headers collapse their panels independently to 44 px rails and reopen them without losing view selection.
- **Animated, draggable side panels.** Collapse / reopen eases the column (`cubic-bezier(.22,.8,.24,1)`, 0.32 s) while the pane content
  keeps its open layout, slides 14 px and fades. Each pane's inner edge is a drag handle (orange `--pz-select` line on hover): left 160–380 px,
  right 240–520 px, the centre keeps ≥ 320 px. Dragging narrower than 112 px snaps the pane shut and reopening restores the dragged width;
  double-click resets the default, arrow keys nudge 16 px. Widths persist under browser-local `frontier.browser.paneWidths`.
- The rail's "Your files. Your folders." note is removed (only *Browse files* remains).
- Collapse choices carry across catalogue/reader transitions; narrow screens use compact collapsed panels.
- The working version selector has a pill-shaped trigger.
- Overview Markdown uses a complete 210:297 A4 sheet, laid out at 794 × 1123 px and fitted to available width/height.
- **Project settings paginate over A4 sheets.** The form is a document, not one endless page: its sections are measured at A4 and packed
  into 794 × 1123 px sheets, with the heading of any section that runs on repeated as a "continued" heading. Each sheet carries the running
  head, the file's footer and its own count ("Project settings, sheet 2 of 3 · Page 4 of 5"), the rail entry reports the number of sheets,
  and the page arrows turn sheets (pages 3, 4, 5…) before leaving the form. Sheets are packed by measured height, so a section
  taller than one sheet is split at a row boundary and its continuation repeats the heading. Sheets print as separate pages. Re-pagination runs on window
  resize and zoom, and the fields stay editable on whichever sheet holds them.
- **Project settings rows never spill.** Rows use a `minmax()` label column so long IDs and hints ellipsize instead of overflowing, fields
  wrap inside their row, and once the fitted sheet renders below 640 px the page switches to a one-column layout (labels above their
  fields, icon above the identity fields).
- Document zoom/fit and scrolling preserve the complete sheet instead of clipping it to the renderer rectangle.
- Long imported Markdown remains scrollable; automatic multi-page pagination is not implemented.
- **The page rail is honest about what a page is.** The header counts the file's own pages ("Levels 3"). Each level is a **screenshot of that
  level** in a landscape frame with the camera it was rendered from (`CAM 01`), not a mocked-up document page — so picking one selects the
  real render. **Overview.md** and **Project settings** sit in separate, labelled groups below the levels, so settings is no longer read as
  part of the Markdown file. A **filter field** narrows the list as it is typed (`Escape` or the clear button resets it), matching on page
  name, level number and keywords such as `settings`, `render engine` or `water`, and an empty result says "No page matches that filter".
- Project levels; CAD assemblies and numbered sketches; geometry, UV, texture and metadata views.
- Markdown document preview, local notes and selectable sample version history/header version selector.
- Reference WebGL2 EON/GGX lighting, four surface channels and orthographic drafting/hidden-edge contours.
- Small rendered studio scene, reference actuator CAD specimen and extracted housing geometry.
- **Thumbnails follow the file format, not the page that happens to be open.** A `.assembly` or `.sketch` card, rail page and revision row
  print **CAD contours** (channel 5, hidden edges on). A `.projectspace` shows its captured thumbnail — the render of its first view, or the
  project icon once one is set — and any file with no picture at all (a blank project, an undecoded local file, a lost render) shows the
  **image icon** placeholder instead of an empty or broken frame.
- **Render settings are part of the project page.** The Render section carries the resolution preset with width/height, the **render engine**
  (Open PBR Direct, DDGI Raytracing, Surfel GI · High End, Path tracer — the engine's own `WorldRenderEngine` modes), the **shadow algorithm**
  (Contact PCSS, PCSS + plane filter, PCF, BVH ray query), the window mode, the **frame rate** (a cap from 30 to 240 fps or Unlimited, with
  V-Sync and dynamic resolution beside it) and the start level. Values are kept per project under `frontier.browser.projectDetails` and
  reported on the Overview page's Build panel; the browser preview cannot run the engine modes, so they are recorded, never simulated.
- **The Overview page is a quiet cover sheet, not a dashboard.** A full-width cover plate carries the project render; under it sit the mark,
  the project's name and one sentence, then a single line of facts (output · size · version · where it opens). Below that, two short lists:
  **In this project** (every page with its thumbnail and page number) and **Versions** (the dated history, the current one inked). The
  editing detail — file set, render engine, frame rate, services, terms — lives on the Project settings page instead of being restated here,
  and the plate takes whatever room the words leave, so a page always fills its sheet without ever overflowing it. A project with many
  levels or revisions steps down through two densities that close up the gaps rather than adding more panels.
- **Arrow icons are drawn, not typed.** Page arrows are chevron SVG symbols, pane toggles are chevrons, the browse link and "Edit on page"
  use the drawn arrow, and zoom uses plus/minus symbols — so nothing falls back to a text glyph with the wrong metrics.
- Capture thumbnail stores the current orbit/zoom/channel frame in the matching file/view/revision cache.
- OLED default, Light and Dark palettes based on `Engine/Interface/ThemeStructure.cpp`.
- Theme selection applies to the catalogue and reader; retained under browser-local `frontier.appearance.theme`.
- Real file and directory inputs, local image previews and a safe, bounded Markdown text subset.
- Preview selection, zoom/fit, arrow-key navigation, Escape to library and `/` to search.

## Explicit boundaries

- Sample locations, revisions and comments are labelled examples, not real disk projects or collaboration.
- WebGL-rendered fixtures are actual browser rasterization, not native Vulkan output or decoded project files.
- Reference renderer mathematics/shaders/actuator geometry are reused from the pinned source HTML. CAD uses its original contour
  extraction and depth testing. The project stage is its own set (plinth, back wall, rotor, bearing blocks), built with the same
  ten-float vertex layout and shaders.
- Sample revision selection changes actual geometry: copper/shaft omission for older assembly samples, smaller housing
  proportions for geometry samples, and an exploded rotor for the project stage. These are fixtures, not an on-disk version archive.
- Level/assembly buttons currently provide sample camera/orthographic views, not authored native level documents.
- UV inspection uses generated cylindrical coordinates from actual vertices; it is not an authored UV archive.
- No-WebGL cases show an explicit unavailable message; no fake image replaces the renderer.
- Native project/CAD/geometry codecs are not decoded here. Imported native files show an explicit placeholder.
- Native editor launch (Frontier or SolidArc) is a hand-off preview dialog, not a simulated successful launch.
- Browsers hide absolute file paths. Native startup integration must provide OS file/folder dialogs.
- `.project` replaces `.scene` in the proposed browser vocabulary only; no existing files/codecs are renamed.
- `.geometry` is a prototype suffix pending final format decisions. Existing `.projectspace` is accepted separately.
- Notes and stars are browser-local. No project file, native preferences or version archive is rewritten.
- Markdown raw HTML and embedded image/graph syntax are displayed safely as text; full embedded-document support remains
  future work. Sample documents include a known local illustrative image, not arbitrary remote resources.
- Native Frontier.exe startup routing, project creation, native version comparison/restore, CAD/geometry codecs and
  shared native theme persistence remain implementation work after design approval.

## References and checks

Inspected previous prototype at `SultanAladin/Frontier` commit `658fac7378f2b38309966fab72c007e98075e538`,
`Documentation/Prototypes/ProjectBrowser.html`, blob `c91a3804a56754ad92e51001bd9237a0d17d7e3e`.
Supplied visual reference images are retained under `Exhibits/ProjectBrowser/References/`.
Inter is reused from the existing font archive; its original licence is in `Assets/Inter-LICENSE.txt`.

Real Chromium/SwiftShader WebGL checks and screenshots are retained in `Exhibits/ProjectBrowser/`:
renderer-produced PNG thumbnails, nonblack studio pixels, exact current-frame/thumbnail byte matching, revision
pixel changes and repeatable Current restore, CAD/sketch contours, generated UV, albedo and actual metadata,
Light theme and 390 px layouts without horizontal overflow. This is real browser/software-renderer execution,
not native Vulkan, physical GPU or codec validation. Earlier jsdom checks are historical only.

## Checks run with each change

```bash
LD_LIBRARY_PATH="$PWD/.cache/chromium-runtime/lib" npm --prefix Experimental/ProjectZeroEditor run test:project-browser
LD_LIBRARY_PATH="$PWD/.cache/chromium-runtime/lib" npm --prefix Experimental/ProjectZeroEditor run test:paint-tools-concept
```

`CheckProjectBrowser.mjs` asserts the format binding, the format-driven thumbnails (CAD contours, project thumbnail, image-icon
placeholder), the overview staying a cover sheet (two short lists, one line of facts, no build or file table) on a single A4 sheet, the render engine and frame-rate controls, the drawn arrow icons, and
that every Project settings sheet is a full A4 page with nothing spilling past its footer at 1440, 1200, 1000 and 760 px.

## Aligned-panel correction checks

`Exhibits/ProjectBrowser/Code/PanelLayoutValidation.cjs` verifies identical library/reader column boundaries and header
alignment, A4 proportions/no clipping/full-sheet fit, accessible document bottom, pill version selection, independent
collapse/expand, cross-view collapse preservation and 390 px layout bounds in real Chromium.
Results: `Exhibits/ProjectBrowser/Results/PanelLayoutChecks.json`; captures include `A4Overview.png`, `A4Narrow.png`
and `AlignedLibrary.png`. The rendering/version regression suite also passes after these corrections.

## Preview cache consistency

HTML asset URLs include the first 12 characters of each stylesheet/script SHA-256. Update those query revisions when
changing the corresponding asset, so embedded previews cannot combine new markup with an older cached script.
`CatalogueLoadingValidation.cjs` checks those revisions, the single Default Project card at 890 × 800, Open in Frontier,
+ New Project (blank, Frontier only), filtering and reload. Evidence: `Results/CatalogueLoadingChecks.json` and `Images/CatalogueEmbedded.png`.
A loading message remains visible if script startup fails instead of leaving an unexplained empty catalogue.


## Renderer validation moved out

The Project Browser application reference no longer contains a renderer-validation catalogue entry, material editor,
Vulkan controls or Vulkan scripts/styles. Its WebGL reference rendering remains; the catalogue holds the Default Project only.

Native renderer validation now lives at `Exhibits/Renderer/index.html`, linked from the native/ImGui evidence pages
`Exhibits/SpaceFormats/index.html` and `Exhibits/ProjectBrowser/index.html`. Run
`Exhibits/Renderer/Code/ServeRenderer.py` using the explicit arguments in `Exhibits/Renderer/README.md`.
That server's root is the evidence review; `/project-browser/` serves this application reference separately.

Texture Studio's standalone Material Library plan is `Documentation/Plans/Ongoing/TextureStudio.md`.
Native material authoring remains `.material` TOML; no Project Browser format migration was introduced.
