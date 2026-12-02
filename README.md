# Frontier

Procedural 3D botanical & groom studio for **Topologically Welded Woody Trees**, **Fruiting & Dichotomous Palm Trees**, **Gigantic 3D Sculpted Vibrant Flowers**, **Cloud-Forest Pillow & Velvet Carpet Moss**, **Welded Giant Tropical Megaphylls**, **High-Poly Ferns & Broadleaf Plants**, **Reef Corals, Anemones & Marine Species**, **High-Detail Fungi, Lichen & Microbial Colonies**, and **Studio Fur & Hair Grooms**, built with the SolidArc floating-glass workspace (**Outliner · Viewport · Inspector**).

## Capabilities

1. **Closed 2-Manifold Stem, Root & Collar Welding (`src/core/weldedManifold.ts`, `src/generators/treeMesher.ts`)**
   - **Exact Watertight Quad Topology (`V - E + F = 2C`)**: Non-overlapping `w × rows` parent grid windows, phase-matched quadratic Bezier branch/root collars (`buildCollar`), D-ring multi-way dichotomous/trichotomous forks (`meshFork`), and dome caps produce mathematically verified closed 2-manifolds (`0` boundary edges, `0` non-manifold edges, `>99%` native quads).
   - **4 Welded Tree Species**: `Ancient English Oak` (*Quercus robur*), `Tropical Buttress Banyan` (*Ficus benghalensis*), `Sculpted Japanese Maple` (*Acer palmatum*), and `Monumental African Baobab` (*Adansonia digitata*) with terrain-hugging buttress roots, trunk flutes aligned with root azimuths, Da Vinci pipe-model radii, and 3D sculpted foliage.

2. **Anatomically Accurate Fruiting & Y-Branching Palm Generator (`src/generators/palmMesher.ts`)**
   - **5 Botanical Palm Species**: `Medjool Date Palm` (*Phoenix dactylifera* diamond leaf-base boots + golden-orange spadix strands bearing ~1,900 3D dates), `Coastal Coconut Palm` (*Cocos nucifera* curved ringed trunk + 3-angled fibrous coconuts), `Cuban Royal Palm` (*Roystonea regia* emerald crownshaft + plumose fronds + infrafoliar drupe panicles), `Desert Oasis Fan Palm` (*Washingtonia filifera* accordion-pleated costapalmate fans + persistent shag petticoat skirt), and `Branching Doum Palm` (*Hyphaene thebaica* welded aerial dichotomous Y-forks + 4 crowns).

3. **Gigantic 3D Sculpted Vibrant Flowers (`src/generators/flowerMesher.ts`, `src/generators/flowerParams.ts`)**
   - **12 Giant-Scale Floral Species with Closed 2-Manifold Welded Stems, Pedicels & Petioles (`V - E + F = 2`)**: `Colossal Tropical Hibiscus`, `Giant Stargazer / Oriental Lily`, `Sacred Imperial Lotus`, `Imperial Giant Tree Peony`, `Crown Passionflower`, `Titan Royal Sunflower`, `Royal King Protea` (42 frosted-margin crimson bracts & ~250 curved silky plumose style florets), `Colossal Honeycomb Dahlia` (Fibonacci golden-angle sphere of ~112 3D involute quilled scoop-florets), `Royal Bearded Iris` (3 ruffled incurved standards, 3 striated falls, 3 bifid style arms & 260 3D tangerine caterpillar beard hairs), `Grand Moth Orchid` (arching raceme, broad satin wings, 3D trilobed spotted lip, twin curling cirrhi & bilobed golden callus), `Imperial Pagoda Crown Bell` (pineapple foliar topknot & chandelier whorl of nodding nectary-pearled lantern bells), and `Royal Crane Bird-of-Paradise` (crimson-lipped jade boat-keel beak spathe, flame-orange crest sepals & cobalt-sapphire nectar arrow tongues).
   - **Vibrant Floral Shader (`uProfile == 4`) & 14 Colorways + 6-Zone Custom Pigments**: Conical-papillae chroma-preserving floral shading, 13 one-click colorway swatches (`Species Signature`, `Electric Magenta`, `Crimson Ruby`, `Solar Tangerine`, `UV Orchid`, `Cerulean Sapphire`, `Imperial Coral`, `Bioluminescent Aurora`, `Royal Amethyst`, `Neon Cyber Lotus`, `Golden Saffron`, `Velvet Midnight Noir`, `Pastel Sakura Pearl`), and live 6-channel RGB pickers (`Primary Corolla`, `Margin/Picotee`, `Velvet Throat`, `3D Veins & Papillae`, `Pollen/Anther`, `Stems & Leaves`).

4. **Cloud-Forest Cascading Pillow & Velvet Carpet Moss (`src/generators/mossMesher.ts`)**
   - **7 Bryological & Cushion Habits**: `Cloud-Forest Pillow Cushions` (`billowing_pillow` confluent 3-layer smooth-max cushions with tucked overhanging lips, deep near-black V-crevices, sun-toasted crests, and >80,000 barycentrically sampled 3D radial gametophyte star-tufts over glistening `wet_basalt_crag` volcanic rock), `Lush Velvet Carpet`, `Acrocarp Star Turf`, `Billowing Pincushion`, `Pleurocarp Feather Mat`, `Capitulum Bog Peat`, and `Hyaline Hair-Point Tuft`.

5. **Welded Giant Tropical Megaphylls (`src/generators/tropicalMesher.ts`)**
   - **5 Megaphyll Architectures**: `Giant Banana` (*Musa acuminata*), `Red Abyssinian Banana` (*Ensete maurelii*), `Traveller's Palm` (*Ravenala* distichous fan), `Colossal Elephant Ear` (*Alocasia*), and `Giant Bird of Paradise` (*Strelitzia*), with pseudostems, basal root swells, and continuous canaliculate U-grooved petiole-to-midrib spines welded into a single closed manifold per stem (`0` duplicate overlapping tubes).

6. **Isometric `SO(3)` Rodrigues Wind Engine (`src/viewer/shaders.ts`)**
   - **Zero Edge-Length Scaling (`0.000%` Stretch)**: Pure `SO(3)` Rodrigues axis-angle rotations (`pitch`, cross-eddy `roll`, and torsional spine `flap`) around welded root/branch/tuft pivots preserve exact organ edge lengths while animating branches, fronds, petals, fruits, wind-split banana ribbons, and moss velvet.

7. **High-Detail Fungi, Lichen & Microbial Colonies (`src/generators/fungiMesher.ts`, `src/generators/fungiParams.ts`)**
   - **20 Species across 3 Clades**: 12 macrofungi — `Scarlet Fly Agaric` (*Amanita muscaria*), `Golden Chanterelle` (*Cantharellus cibarius*), `Honeycomb Morel` (*Morchella esculenta*), `Pearl Oyster Shelf` (*Pleurotus ostreatus*), `Lion's Mane` (*Hericium erinaceus*), `Turkey Tail` (*Trametes versicolor*), `Shaggy Mane Inkcap` (*Coprinus comatus*), `Bioluminescent Ghost Fungus` (*Omphalotus nidiformis*), `Lacquered Reishi` (*Ganoderma lucidum*), `Golden Coral Fungus` (*Ramaria aurea*), `Gem-Studded Puffball` (*Lycoperdon perlatum*), and `Fluted Bird's Nest` (*Cyathus striatus*); 4 lichens — `Reindeer Lichen` (*Cladonia rangiferina*), `Pixie Cup Lichen` (*Cladonia asahinae*), `Map Lichen` (*Rhizocarpon geographicum*), and `Pendulous Beard Lichen` (*Usnea longissima*); and 4 microbes — `Stromatolite Cyanobacteria`, `Nostoc Star-Jelly`, `Iridescent Biofilm`, and `Physarum Slime-Mold`.
   - **True Hymenophore & Ornament Anatomy**: Watertight `emitPileus` pilei with scalloped margins, decurrent/free lamellae with long/short lamellulae, alveolar morel pits, icicle teeth, shelves with concentric growth zonation, universal-veil warts, skirt-like annuli, volvas, peridioles, lenticel gemmae, coral branch tips, and areolate crust cracks — tracked live as `fruitingBodies`, `capsOrShelves`, `gillsOrTeeth`, and `sporesOrOrnaments`.
   - **Fungal Flesh Shader (`uProfile == 5`) & 21 Colorways + Custom Pigments**: Waxy subsurface flesh with spore-glow emissive driven by translucency, per-zone pigment pickers for pileus, margin, lamellae, warts/teeth, stipe, mycelium, cortina and spores, plus a heatmap/anatomy read-out mode.
   - **Stiff-Flesh C0 Micro-Breeze**: Fungal flesh, bracket conks and crusts hold their form while fruticose lichen thalli comply — an honest `closedManifold` flag reports crusts and biofilms as open sheets instead of pretending they are watertight.

8. **High-Poly Ferns, Broadleafs & Studio Fur/Hair Grooms (125 Curated Presets across 16 Groups)**
   - Multi-layer composition (`+ Tree`, `+ Palm`, `+ Flower`, `+ Moss`, `+ Tropical`, `+ Fern`, `+ Marine`, `+ Fungi`, `+ Hair`), per-organ Outliner selection, visibility, Solo isolation, 6 display modes (`Shaded`, `Clay`, `Wire`, `Anatomy`, `Veins / Locks`, `Wind`), `Macro` framing (`M`), and off-thread quad `OBJ` & multi-node `GLB` export.

## Development

```bash
npm install
npm run dev       # http://0.0.0.0:5173
npm run typecheck
npm test
npm run build
```
