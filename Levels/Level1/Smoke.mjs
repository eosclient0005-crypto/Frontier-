//==========================================================================================================================================
//                                                           SMOKE.MJS
//==========================================================================================================================================
// 🧩 Everything the browser touches, exercised without a browser.
//
// 📝 Check.mjs audits the geometry, and Preview.mjs renders it, but both of them avoid the two modules
//    that need a DOM — Surfaces.js and Sky.js — by handing the generator a stub. That leaves the actual
//    page untested: a typo in a texture painter, a missing import, an import-map entry that does not
//    resolve, and the level is a blank screen with a console error nobody saw.
//
//    So: stand up just enough of a canvas for the texture painters to run for real, then walk every
//    module's imports and every specifier in index.html and prove each one resolves to a file that
//    exists. What is left untested after this is WebGL itself.
//
//    cd Levels/Level1 && node --import ../Shared/RegisterResolver.mjs Smoke.mjs

import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const Here = dirname(fileURLToPath(import.meta.url));
const Root = resolve(Here, '../..');

let Checks = 0;
let Faults = 0;
function Expect(Condition, What, Detail = '') {
  Checks += 1;
  if (Condition) return true;
  Faults += 1;
  console.log(`  FAULT  ${What}${Detail ? `  ${Detail}` : ''}`);
  return false;
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  A canvas that is real enough
//------------------------------------------------------------------------------------------------------------------------------------------
// 📝 The painters only ever draw; nothing reads a pixel back except through getImageData/putImageData,
//    and those only need to round-trip a buffer of the right size. Every other call is recorded so the
//    test can prove the painters actually did some work rather than silently no-op'ing.

const Drawn = { Calls: 0, Canvases: 0 };

function MakeContext(Canvas) {
  const Gradient = { addColorStop: () => { Drawn.Calls += 1; } };
  const Count = (Value) => { Drawn.Calls += 1; return Value; };
  return {
    canvas: Canvas,
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1,
    globalCompositeOperation: 'source-over', lineCap: 'butt', lineJoin: 'miter', font: '10px sans-serif',
    createLinearGradient: () => Count(Gradient),
    createRadialGradient: () => Count(Gradient),
    createImageData: (W, H) => Count({ width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }),
    getImageData: (X, Y, W, H) => Count({ width: W, height: H, data: new Uint8ClampedArray(W * H * 4) }),
    putImageData: () => Count(undefined),
    drawImage: () => Count(undefined),
    fillRect: () => Count(undefined),
    clearRect: () => Count(undefined),
    strokeRect: () => Count(undefined),
    beginPath: () => Count(undefined),
    closePath: () => Count(undefined),
    moveTo: () => Count(undefined),
    lineTo: () => Count(undefined),
    arc: () => Count(undefined),
    ellipse: () => Count(undefined),
    quadraticCurveTo: () => Count(undefined),
    bezierCurveTo: () => Count(undefined),
    rect: () => Count(undefined),
    fill: () => Count(undefined),
    stroke: () => Count(undefined),
    save: () => Count(undefined),
    restore: () => Count(undefined),
    translate: () => Count(undefined),
    rotate: () => Count(undefined),
    scale: () => Count(undefined),
    setTransform: () => Count(undefined),
    fillText: () => Count(undefined),
    measureText: () => ({ width: 10 }),
    setLineDash: () => Count(undefined),
  };
}

function InstallDom() {
  const MakeCanvas = () => {
    Drawn.Canvases += 1;
    const Canvas = { width: 300, height: 150, style: {}, nodeName: 'CANVAS' };
    Canvas.getContext = () => MakeContext(Canvas);
    Canvas.toDataURL = () => 'data:,';
    return Canvas;
  };
  globalThis.document = {
    createElement: (Tag) => (String(Tag).toLowerCase() === 'canvas'
      ? MakeCanvas()
      : { style: {}, nodeName: String(Tag).toUpperCase(), appendChild: () => {}, setAttribute: () => {} }),
    createElementNS: () => MakeCanvas(),
    body: { appendChild: () => {} },
    getElementById: () => null,
    querySelector: () => null,
    addEventListener: () => {},
  };
  globalThis.window = { devicePixelRatio: 1, addEventListener: () => {}, innerWidth: 1280, innerHeight: 720 };
  if (!globalThis.navigator) {
    Object.defineProperty(globalThis, 'navigator', { value: { userAgent: 'node' }, configurable: true });
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Static resolution of every import in the level
//------------------------------------------------------------------------------------------------------------------------------------------
function Specifiers(Source) {
  const Found = [];
  const Patterns = [
    /\bimport\s[^;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bexport\s[^;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const Pattern of Patterns) {
    let Match = Pattern.exec(Source);
    while (Match) { Found.push(Match[1]); Match = Pattern.exec(Source); }
  }
  return [...new Set(Found)];
}

function CheckImports(Files, Map) {
  for (const File of Files) {
    const Full = resolve(Root, File);
    if (!Expect(existsSync(Full), `module is missing: ${File}`)) continue;
    const Source = readFileSync(Full, 'utf8');
    for (const Specifier of Specifiers(Source)) {
      if (Specifier.startsWith('node:')) continue;
      if (Specifier.startsWith('.') || Specifier.startsWith('/')) {
        const Target = Specifier.startsWith('/')
          ? resolve(Root, `.${Specifier}`)
          : resolve(dirname(Full), Specifier);
        Expect(existsSync(Target), `${File} imports a file that does not exist`,
          `${Specifier} -> ${relative(Root, Target)}`);
        continue;
      }
      //  Bare specifier: the page can only load it if the import map covers it.
      const Entry = Map[Specifier]
        || Object.entries(Map).find(([Key]) => Key.endsWith('/') && Specifier.startsWith(Key));
      if (!Expect(!!Entry, `${File} imports "${Specifier}" with no import-map entry`)) continue;
      const [Key, Value] = Array.isArray(Entry) ? Entry : [Specifier, Entry];
      const Tail = Specifier.slice(Key.length);
      const Target = resolve(Root, `.${Value}${Tail}`);
      Expect(existsSync(Target), `${File}: import map sends "${Specifier}" nowhere`,
        relative(Root, Target));
    }
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Run
//------------------------------------------------------------------------------------------------------------------------------------------
console.log('\nLevel 1 browser smoke test');
console.log('='.repeat(96));

//  ---- the page shell ----------------------------------------------------------------------------------
const PagePath = resolve(Here, 'index.html');
Expect(existsSync(PagePath), 'index.html is missing');
const Page = readFileSync(PagePath, 'utf8');

const MapMatch = Page.match(/<script\s+type=["']importmap["']\s*>([\s\S]*?)<\/script>/i);
let Map = {};
if (Expect(!!MapMatch, 'index.html has no import map')) {
  try {
    Map = JSON.parse(MapMatch[1]).imports || {};
  } catch (Error) {
    Expect(false, 'the import map is not valid JSON', Error.message);
  }
}
Expect(!!Map.three, 'the import map has no "three" entry');
Expect(!!Map['three/addons/'], 'the import map has no "three/addons/" entry');
for (const [Key, Value] of Object.entries(Map)) {
  Expect(Value.startsWith('/'), `import map "${Key}" is not an absolute URL`, Value);
  if (!Key.endsWith('/')) Expect(existsSync(resolve(Root, `.${Value}`)), `import map "${Key}" points at nothing`, Value);
}

//  Local assets the page pulls in by href/src must exist too.
for (const Match of Page.matchAll(/(?:href|src)=["'](\/[^"']+)["']/g)) {
  Expect(existsSync(resolve(Root, `.${Match[1]}`)), 'index.html references a missing file', Match[1]);
}

//  ---- every module in the level --------------------------------------------------------------------
CheckImports([
  'Levels/Level1/Main.js',
  'Levels/Level1/Bridge.js',
  'Levels/Level1/Terrain.js',
  'Levels/Level1/Views.js',
  'Levels/Shared/Forge.js',
  'Levels/Shared/Surfaces.js',
  'Levels/Shared/Sky.js',
  'Levels/Shared/Random.js',
], Map);

//  ---- the DOM-only modules, actually run -------------------------------------------------------------
InstallDom();

const { MakeMaterials, DisposeMaterials, Liveries } = await import(
  pathToFileURL(resolve(Root, 'Levels/Shared/Surfaces.js')).href);
const { Weathers, PaintSky, SunDirection } = await import(
  pathToFileURL(resolve(Root, 'Levels/Shared/Sky.js')).href);
const { Views, ViewOrder } = await import(pathToFileURL(resolve(Here, 'Views.js')).href);
const { Defaults, Layout } = await import(pathToFileURL(resolve(Here, 'Bridge.js')).href);
const { MakeGround } = await import(pathToFileURL(resolve(Here, 'Terrain.js')).href);

const Needed = ['Steel', 'SteelDark', 'Cable', 'Hanger', 'Concrete', 'Asphalt', 'Kerb',
  'Rail', 'Line', 'LineWarm', 'Lamp', 'Glass', 'Beacon', 'Land', 'Water'];

for (const Livery of Object.keys(Liveries)) {
  const Before = Drawn.Calls;
  let Materials = null;
  try {
    Materials = MakeMaterials(Livery, 20481, 0.35);
  } catch (Error) {
    Expect(false, `MakeMaterials("${Livery}") threw`, Error.message);
    continue;
  }
  Expect(Drawn.Calls > Before + 50, `livery ${Livery} painted almost nothing`,
    `${Drawn.Calls - Before} canvas calls`);
  for (const Key of Needed) {
    const Material = Materials[Key];
    if (!Expect(!!Material, `livery ${Livery} is missing the "${Key}" material`)) continue;
    Expect(Material.isMaterial === true, `livery ${Livery}: "${Key}" is not a material`);
  }
  const Extra = Object.keys(Materials).filter((Key) => !Needed.includes(Key));
  Expect(Extra.length === 0, `livery ${Livery} returned material keys nobody asked for`, Extra.join(', '));
  if (typeof DisposeMaterials === 'function') DisposeMaterials(Materials);
}
console.log(`[ ok ] ${Object.keys(Liveries).length} liveries painted · `
  + `${Drawn.Canvases} canvases · ${Drawn.Calls.toLocaleString('en')} drawing calls`);

for (const Name of Object.keys(Weathers)) {
  const Weather = Weathers[Name];
  for (const Field of ['Horizon', 'Zenith']) {
    Expect(Array.isArray(Weather[Field]) && Weather[Field].length === 3,
      `weather ${Name} has no ${Field} colour`);
  }
  Expect(Number.isFinite(Weather.Haze), `weather ${Name} has no haze`);
  try {
    const Canvas = PaintSky(Weather);
    Expect(!!Canvas && Number.isFinite(Canvas.width) && Canvas.width > 0,
      `PaintSky(${Name}) produced no canvas`);
  } catch (Error) {
    Expect(false, `PaintSky(${Name}) threw`, Error.message);
  }
  const Sun = SunDirection(Weather);
  Expect(Number.isFinite(Sun.x + Sun.y + Sun.z), `SunDirection(${Name}) is not finite`);
  Expect(Sun.length() > 1e-6, `SunDirection(${Name}) is a zero vector`);
}
console.log(`[ ok ] ${Object.keys(Weathers).length} weathers painted a sky and placed a sun`);

//  ---- camera presets over a wide range of bridges ----------------------------------------------------
const Shapes = [
  ['defaults', {}],
  ['short + squat', { MainSpan: 420, SideSpan: 130, ApproachSpan: 0, TowerRise: 56, SagRatio: 0.05, DeckHeight: 19, TrussDepth: 2.6, DeckWidth: 12.4, Lanes: 2, PanelLength: 8 }],
  ['vast', { MainSpan: 2200, SideSpan: 850, ApproachSpan: 700, TowerRise: 340, SagRatio: 0.17, DeckHeight: 150, TrussDepth: 16, DeckWidth: 44, Lanes: 10, PanelLength: 32 }],
];
const Frames = [0.42, 1.0, 1.78, 4.2];
for (const [Tag, Options] of Shapes) {
  const Settings = { ...Defaults, ...Options };
  const L = Layout(Settings);
  const Ground = MakeGround(L, 7);
  for (const Name of ViewOrder) {
    for (const Aspect of Frames) {
      let Shot = null;
      try {
        Shot = Views[Name].Place(L, Ground, Aspect);
      } catch (Error) {
        Expect(false, `${Tag}: view ${Name} threw at aspect ${Aspect}`, Error.message);
        continue;
      }
      const Numbers = [...Shot.Eye, ...Shot.Aim, Shot.Fov];
      Expect(Numbers.every(Number.isFinite), `${Tag}: view ${Name} at aspect ${Aspect} is not finite`,
        Numbers.join(', '));
      Expect(Shot.Fov > 5 && Shot.Fov < 120, `${Tag}: view ${Name} has a silly field of view`, String(Shot.Fov));
      const Reach = Math.hypot(Shot.Aim[0] - Shot.Eye[0], Shot.Aim[1] - Shot.Eye[1], Shot.Aim[2] - Shot.Eye[2]);
      Expect(Reach > 1, `${Tag}: view ${Name} aims at its own eye`, Reach.toFixed(3));
      Expect(Shot.Eye[1] > L.O.WaterLevel - 60 && Shot.Eye[1] < L.SaddleY * 14 + 3000,
        `${Tag}: view ${Name} puts the camera somewhere absurd`, `y ${Shot.Eye[1].toFixed(0)}`);
    }
  }
}
console.log(`[ ok ] ${ViewOrder.length} views × ${Shapes.length} bridges × ${Frames.length} aspects all place a camera`);

console.log('='.repeat(96));
console.log(`${Checks} checks, ${Faults} fault(s)\n`);
process.exit(Faults === 0 ? 0 : 1);
