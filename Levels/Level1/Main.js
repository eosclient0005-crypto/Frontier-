//==========================================================================================================================================
//                                                            MAIN.JS
//==========================================================================================================================================
// 🧩 The room the bridge is shown in. Sets up the renderer, paints a sky that doubles as the light probe,
//    wires every generator parameter to a slider, and rebuilds the whole crossing whenever one moves.
//
//    Rebuilding everything on every change is deliberate. The generator is the deliverable; if it cannot
//    regenerate a 2.7 km bridge fast enough to drag a slider against, that is a fact worth seeing rather
//    than hiding behind incremental patching. The build time is printed in the readout for the same reason.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BuildBridge, Layout, Defaults } from './Bridge.js';
import { MakeGround, BuildTerrain } from './Terrain.js';
import { MakeMaterials, DisposeMaterials, Liveries } from '../Shared/Surfaces.js';
import { ApplySky, DisposeSky, SunDirection, Weathers } from '../Shared/Sky.js';
import { Scrap } from '../Shared/Forge.js';
import { Views, ViewOrder } from './Views.js';

//------------------------------------------------------------------------------------------------------------------------------------------
//  Settings
//------------------------------------------------------------------------------------------------------------------------------------------
const Settings = {
  ...Defaults,
  Livery: 'InternationalOrange',
  Weather: 'Morning',
  Wear: 0.35,
  Terrain: true,
  Shadows: true,
  Fog: true,
  Wireframe: false,
};

const Schema = [
  {
    Title: 'Span',
    Rows: [
      { Key: 'MainSpan', Label: 'Main span', Low: 400, High: 2200, Step: 20, Unit: ' m' },
      { Key: 'SideSpan', Label: 'Side span', Low: 120, High: 850, Step: 10, Unit: ' m' },
      { Key: 'ApproachSpan', Label: 'Approach', Low: 0, High: 700, Step: 10, Unit: ' m' },
      { Key: 'PanelLength', Label: 'Panel / hanger pitch', Low: 8, High: 32, Step: 0.5, Unit: ' m' },
    ],
  },
  {
    Title: 'Cable and towers',
    Rows: [
      { Key: 'SagRatio', Label: 'Sag ratio', Low: 0.05, High: 0.17, Step: 0.002, Digits: 3, Format: (V) => `1 : ${(1 / V).toFixed(1)}` },
      { Key: 'TowerRise', Label: 'Tower above deck', Low: 50, High: 340, Step: 2, Unit: ' m' },
      { Key: 'TowerBatter', Label: 'Tower batter', Low: 0, High: 16, Step: 0.2, Unit: ' m' },
      { Key: 'CableRadius', Label: 'Cable radius', Low: 0.15, High: 1.2, Step: 0.01, Digits: 2, Unit: ' m' },
    ],
  },
  {
    Title: 'Deck',
    Rows: [
      { Key: 'DeckHeight', Label: 'Deck above water', Low: 18, High: 150, Step: 1, Unit: ' m' },
      { Key: 'DeckWidth', Label: 'Deck width', Low: 12, High: 44, Step: 0.4, Digits: 1, Unit: ' m' },
      { Key: 'TrussDepth', Label: 'Truss depth', Low: 2.5, High: 16, Step: 0.1, Digits: 1, Unit: ' m' },
      { Key: 'Camber', Label: 'Camber', Low: 0, High: 30, Step: 0.5, Digits: 1, Unit: ' m' },
      { Key: 'Lanes', Label: 'Lanes', Low: 2, High: 10, Step: 2, Digits: 0 },
      { Key: 'SectionLength', Label: 'Section length', Low: 50, High: 600, Step: 10, Unit: ' m' },
    ],
  },
  {
    Title: 'Look',
    Choices: [
      { Key: 'TrussStyle', Label: 'Truss web', Options: { Warren: 'Warren', Pratt: 'Pratt', X: 'Double / X' } },
      { Key: 'Livery', Label: 'Paint', Options: Object.fromEntries(Object.entries(Liveries).map(([K, V]) => [K, V.Name])) },
      { Key: 'Weather', Label: 'Light', Options: Object.fromEntries(Object.entries(Weathers).map(([K, V]) => [K, V.Name])) },
    ],
  },
  {
    Title: 'Detail',
    Switches: [
      { Key: 'Truss', Label: 'Stiffening truss' },
      { Key: 'Bracing', Label: 'Lateral bracing' },
      { Key: 'Stringers', Label: 'Stringers' },
      { Key: 'Railings', Label: 'Railings' },
      { Key: 'Markings', Label: 'Road markings' },
      { Key: 'Lights', Label: 'Lighting' },
      { Key: 'Walkway', Label: 'Footways' },
      { Key: 'Median', Label: 'Median' },
      { Key: 'Terrain', Label: 'Land and water' },
      { Key: 'Shadows', Label: 'Shadows' },
      { Key: 'Fog', Label: 'Haze' },
      { Key: 'Wireframe', Label: 'Wireframe' },
    ],
  },
];

//------------------------------------------------------------------------------------------------------------------------------------------
//  Scene
//------------------------------------------------------------------------------------------------------------------------------------------
const Stage = document.getElementById('Stage');
const Renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
Renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
Renderer.setSize(innerWidth, innerHeight);
Renderer.outputColorSpace = THREE.SRGBColorSpace;
Renderer.toneMapping = THREE.ACESFilmicToneMapping;
Renderer.toneMappingExposure = 1.05;
Renderer.shadowMap.enabled = true;
Renderer.shadowMap.type = THREE.PCFSoftShadowMap;
Stage.appendChild(Renderer.domElement);

const Scene = new THREE.Scene();
const Camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 1.2, 16000);
const Controls = new OrbitControls(Camera, Renderer.domElement);
Controls.enableDamping = true;
Controls.dampingFactor = 0.055;
Controls.maxPolarAngle = Math.PI * 0.497;
Controls.maxDistance = 9000;
Controls.minDistance = 4;

const Sun = new THREE.DirectionalLight(0xffffff, 3);
Sun.castShadow = true;
Sun.shadow.mapSize.set(2048, 2048);
Sun.shadow.bias = -0.0008;
Sun.shadow.normalBias = 0.6;
Scene.add(Sun);
Scene.add(Sun.target);

const Fill = new THREE.HemisphereLight(0xbfd4ee, 0x30302c, 0.6);
Scene.add(Fill);

let SkyResources = null;
let Materials = null;
let Bridge = null;
let Terrain = null;
let Ground = null;

//------------------------------------------------------------------------------------------------------------------------------------------
//  Camera presets
//------------------------------------------------------------------------------------------------------------------------------------------
let CurrentView = 'Postcard';

function GoTo(Name) {
  const View = Views[Name];
  if (!View || !Bridge) return;
  CurrentView = Name;
  const { Eye, Aim, Fov } = View.Place(Bridge.Layout, Ground, Camera.aspect);
  Camera.fov = Fov || 48;
  Camera.updateProjectionMatrix();
  Camera.position.set(Eye[0], Eye[1], Eye[2]);
  Controls.target.set(Aim[0], Aim[1], Aim[2]);
  Controls.update();
  for (const Button of document.querySelectorAll('#Views button')) {
    Button.classList.toggle('On', Button.dataset.view === Name);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Build
//------------------------------------------------------------------------------------------------------------------------------------------
function RefreshSky() {
  DisposeSky(SkyResources);
  const Weather = Weathers[Settings.Weather];
  SkyResources = ApplySky(Renderer, Scene, Weather);
  if (!Settings.Fog) Scene.fog = null;

  const Direction = SunDirection(Weather);
  Sun.position.copy(Direction).multiplyScalar(2600);
  Sun.color.set(Weather.SunColour);
  Sun.intensity = Weather.SunStrength;
  Sun.castShadow = Settings.Shadows;
  Fill.intensity = Weather.Fill;
}

function RefreshMaterials() {
  if (Materials) DisposeMaterials(Materials);
  Materials = MakeMaterials(Settings.Livery, Settings.Seed, Settings.Wear);
  for (const Material of Object.values(Materials)) Material.wireframe = Settings.Wireframe;
}

function Rebuild({ Repaint = false, KeepView = true } = {}) {
  if (Repaint || !Materials) RefreshMaterials();

  if (Bridge) Scrap(Bridge.Root);
  if (Terrain) Scrap(Terrain);

  //  Chicken and egg: the ground is shaped from the bridge's layout, and the bridge's piers need to know
  //  where the ground is. Resolved by running the layout arithmetic on its own first — it allocates no
  //  geometry, so doing it twice costs nothing measurable.
  Ground = MakeGround(Layout(Settings), Settings.Seed + 991);

  Bridge = BuildBridge(Materials, { ...Settings, GroundAt: Ground });
  Scene.add(Bridge.Root);

  if (Settings.Terrain) {
    Terrain = BuildTerrain(Materials, Bridge.Layout, Ground);
    Terrain.traverse((Child) => {
      if (Child.isMesh) Child.castShadow = false;
    });
    Scene.add(Terrain);
  } else {
    Terrain = null;
  }

  ShowFacts();
  if (!KeepView) GoTo(CurrentView);
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Readout
//------------------------------------------------------------------------------------------------------------------------------------------
const FactsBox = document.getElementById('Facts');

function Metres(Value, Digits = 0) {
  return `${Value.toLocaleString('en', { maximumFractionDigits: Digits, minimumFractionDigits: Digits })} m`;
}

function ShowFacts() {
  const S = Bridge.Stats;
  const Rows = [
    ['Main span', Metres(S.MainSpan)],
    ['Suspended', Metres(S.SuspendedLength)],
    ['Total length', Metres(S.TotalLength)],
    ['Deck above water', Metres(S.DeckAboveWater)],
    ['Tower above water', Metres(S.TowerAboveWater)],
    ['Cable sag', `${Metres(S.Sag)} · 1:${(1 / S.SagRatio).toFixed(1)}${S.SagClamped ? ' *' : ''}`],
    ['Tower batter', `${S.TowerBatter.toFixed(1)} m${S.BatterForced ? ' *' : ''}`],
    ['Cable run', Metres(S.CableRun)],
    ['Saddle arc', `${S.SaddleArc.toFixed(1)} m · ${S.SaddleTurn.toFixed(1)}°`],
    ['Hangers', S.Hangers.toLocaleString('en')],
    ['Hanger range', `${S.ShortestHanger.toFixed(1)}–${S.LongestHanger.toFixed(0)} m`],
    ['Deck area', `${Math.round(S.DeckArea).toLocaleString('en')} m²`],
    null,
    ['Panels', S.Panels.toLocaleString('en')],
    ['Sections', S.Sections.toLocaleString('en')],
    ['Members', S.Pieces.toLocaleString('en')],
    ['Triangles', Math.round(S.Triangles).toLocaleString('en')],
    ['Draw calls', S.Draws.toLocaleString('en')],
    ['Generated in', `${S.BuildMs.toFixed(0)} ms`],
  ];

  FactsBox.textContent = '';
  for (const Row of Rows) {
    if (!Row) {
      const Rule = document.createElement('div');
      Rule.className = 'Rule';
      FactsBox.appendChild(Rule);
      continue;
    }
    const Term = document.createElement('dt');
    Term.textContent = Row[0];
    const Detail = document.createElement('dd');
    Detail.textContent = Row[1];
    FactsBox.appendChild(Term);
    FactsBox.appendChild(Detail);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Controls
//------------------------------------------------------------------------------------------------------------------------------------------
const ControlBox = document.getElementById('Controls');
const Veil = document.getElementById('Veil');
const VeilText = document.getElementById('VeilText');
let Pending = null;

/** Show the veil, let the browser paint it, then do the slow thing. */
function Work(Message, Task) {
  VeilText.textContent = Message;
  Veil.classList.remove('Gone');
  requestAnimationFrame(() => requestAnimationFrame(() => {
    try {
      Task();
    } catch (Trouble) {
      VeilText.textContent = `Failed: ${Trouble.message}`;
      console.error(Trouble);
      return;
    }
    Veil.classList.add('Gone');
  }));
}

function Later(Message, Task, Delay = 220) {
  clearTimeout(Pending);
  Pending = setTimeout(() => Work(Message, Task), Delay);
}

function MakeSlider(Row) {
  const Wrap = document.createElement('div');
  Wrap.className = 'Row';
  const Label = document.createElement('label');
  const Name = document.createElement('span');
  Name.textContent = Row.Label;
  const Value = document.createElement('span');
  Value.className = 'Value';
  Label.append(Name, Value);

  const Slider = document.createElement('input');
  Slider.type = 'range';
  Slider.min = Row.Low;
  Slider.max = Row.High;
  Slider.step = Row.Step;
  Slider.value = Settings[Row.Key];

  const Say = () => {
    const Current = Settings[Row.Key];
    Value.textContent = Row.Format
      ? Row.Format(Current)
      : Current.toFixed(Row.Digits ?? 0) + (Row.Unit || '');
  };
  Say();

  Slider.addEventListener('input', () => {
    Settings[Row.Key] = parseFloat(Slider.value);
    Say();
    Later('Regenerating\u2026', () => Rebuild());
  });

  Wrap.append(Label, Slider);
  return Wrap;
}

function MakeChoice(Choice) {
  const Wrap = document.createElement('div');
  Wrap.className = 'Row';
  const Label = document.createElement('label');
  const Name = document.createElement('span');
  Name.textContent = Choice.Label;
  Label.append(Name);

  const Select = document.createElement('select');
  for (const [Key, Text] of Object.entries(Choice.Options)) {
    const Option = document.createElement('option');
    Option.value = Key;
    Option.textContent = Text;
    Select.appendChild(Option);
  }
  Select.value = Settings[Choice.Key];

  Select.addEventListener('change', () => {
    Settings[Choice.Key] = Select.value;
    if (Choice.Key === 'Weather') {
      Work('Repainting the sky\u2026', () => RefreshSky());
    } else {
      Work('Regenerating\u2026', () => Rebuild({ Repaint: Choice.Key === 'Livery' }));
    }
  });

  Wrap.append(Label, Select);
  return Wrap;
}

function MakeSwitch(Switch) {
  const Label = document.createElement('label');
  Label.className = 'Switch';
  const Box = document.createElement('input');
  Box.type = 'checkbox';
  Box.checked = Settings[Switch.Key];
  const Text = document.createElement('span');
  Text.textContent = Switch.Label;
  Label.append(Box, Text);

  Box.addEventListener('change', () => {
    Settings[Switch.Key] = Box.checked;
    if (Switch.Key === 'Wireframe') {
      for (const Material of Object.values(Materials)) Material.wireframe = Box.checked;
      return;
    }
    if (Switch.Key === 'Shadows') {
      Sun.castShadow = Box.checked;
      return;
    }
    if (Switch.Key === 'Fog') {
      RefreshSky();
      return;
    }
    Work('Regenerating\u2026', () => Rebuild());
  });

  return Label;
}

function BuildPanel() {
  for (const Group of Schema) {
    const Block = document.createElement('div');
    Block.className = 'Group';
    const Title = document.createElement('h3');
    Title.textContent = Group.Title;
    Block.appendChild(Title);

    for (const Row of Group.Rows || []) Block.appendChild(MakeSlider(Row));
    for (const Choice of Group.Choices || []) Block.appendChild(MakeChoice(Choice));
    if (Group.Switches) {
      const Grid = document.createElement('div');
      Grid.className = 'Switches';
      for (const Switch of Group.Switches) Grid.appendChild(MakeSwitch(Switch));
      Block.appendChild(Grid);
    }
    ControlBox.appendChild(Block);
  }

  const Bar = document.getElementById('Views');
  for (const Name of ViewOrder) {
    const Button = document.createElement('button');
    Button.type = 'button';
    Button.dataset.view = Name;
    Button.textContent = Views[Name].Label;
    Button.addEventListener('click', () => GoTo(Name));
    Bar.appendChild(Button);
  }

  document.getElementById('Randomise').addEventListener('click', () => {
    Settings.Seed = Math.floor(Math.random() * 1e6);
    Work('Reseeding\u2026', () => Rebuild({ Repaint: true }));
  });
  document.getElementById('Reset').addEventListener('click', () => {
    Object.assign(Settings, Defaults);
    ControlBox.textContent = '';
    document.getElementById('Views').textContent = '';
    BuildPanel();
    Work('Regenerating\u2026', () => {
      RefreshSky();
      Rebuild({ Repaint: true, KeepView: false });
    });
  });
}

addEventListener('keydown', (Event) => {
  if (Event.target.tagName === 'INPUT' || Event.target.tagName === 'SELECT') return;
  const Index = parseInt(Event.key, 10);
  if (Index >= 1 && Index <= ViewOrder.length) GoTo(ViewOrder[Index - 1]);
  if (Event.key === 'h') document.body.classList.toggle('Bare');
  if (Event.key === 'f') {
    Settings.Wireframe = !Settings.Wireframe;
    for (const Material of Object.values(Materials)) Material.wireframe = Settings.Wireframe;
  }
});

addEventListener('resize', () => {
  Camera.aspect = innerWidth / innerHeight;
  Camera.updateProjectionMatrix();
  Renderer.setSize(innerWidth, innerHeight);
});

//------------------------------------------------------------------------------------------------------------------------------------------
//  Loop
//------------------------------------------------------------------------------------------------------------------------------------------
/**
 * 📝 The shadow camera follows the orbit target instead of trying to cover the whole bridge. Three
 *    kilometres under one 2048² map is 1.5 m per texel and every truss member loses its shadow; a 700 m
 *    box around wherever the user is actually looking is 0.34 m per texel and they keep them.
 */
function AimShadows() {
  const Focus = Controls.target;
  const Reach = THREE.MathUtils.clamp(Camera.position.distanceTo(Focus) * 0.75, 140, 1100);
  const Shadow = Sun.shadow.camera;
  Shadow.left = -Reach;
  Shadow.right = Reach;
  Shadow.top = Reach;
  Shadow.bottom = -Reach;
  Shadow.near = 400;
  Shadow.far = 6400;
  Shadow.updateProjectionMatrix();

  const Direction = SunDirection(Weathers[Settings.Weather]);
  Sun.position.copy(Focus).addScaledVector(Direction, 2600);
  Sun.target.position.copy(Focus);
  Sun.target.updateMatrixWorld();
}

function Frame() {
  requestAnimationFrame(Frame);
  Controls.update();
  if (Sun.castShadow) AimShadows();
  Renderer.render(Scene, Camera);
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Go
//------------------------------------------------------------------------------------------------------------------------------------------
BuildPanel();
Work('Generating the crossing\u2026', () => {
  RefreshSky();
  Rebuild({ KeepView: false });
  GoTo('Postcard');
});
Frame();
