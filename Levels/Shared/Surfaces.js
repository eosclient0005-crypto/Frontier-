//==========================================================================================================================================
//                                                          SURFACES.JS
//==========================================================================================================================================
// 🧩 Every surface in a level is painted here, in code, on a 2D canvas. No image files ship with the levels:
//    "100% procedural" has to mean the paint as well as the shape, or the first thing anyone notices is that
//    the geometry is generated and the textures are not.
//
//    Each maker draws a seamlessly tiling height field and a colour field, then derives a normal map from the
//    height by finite differences. The normal map is what sells concrete and asphalt under a low sun — flat
//    albedo on flat geometry reads as plastic no matter how good the model is.

import * as THREE from 'three';
import { MakeRandom, MakeNoise, Clamp } from './Random.js';

const Size = 512;

function Sheet(Side = Size) {
  const Canvas = document.createElement('canvas');
  Canvas.width = Side;
  Canvas.height = Side;
  return Canvas;
}

function AsTexture(Canvas, Repeat = 1, Linear = false) {
  const Texture = new THREE.CanvasTexture(Canvas);
  Texture.wrapS = THREE.RepeatWrapping;
  Texture.wrapT = THREE.RepeatWrapping;
  Texture.repeat.set(Repeat, Repeat);
  Texture.anisotropy = 8;
  Texture.colorSpace = Linear ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  return Texture;
}

/**
 * 📝 Grey canvas in, normal map out. Central differences on the luminance, packed the usual way
 *    (x → red, y → green, z → blue). Cheap, and at 512² the artefacts are far below the pixel the
 *    camera will ever give it.
 */
function NormalFromHeight(Height, Strength = 2.0) {
  const Side = Height.width;
  const Source = Height.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, Side, Side).data;
  const Target = Sheet(Side);
  const Context = Target.getContext('2d');
  const Image = Context.createImageData(Side, Side);
  const At = (X, Y) => Source[(((Y + Side) % Side) * Side + ((X + Side) % Side)) * 4] / 255;

  for (let Y = 0; Y < Side; Y++) {
    for (let X = 0; X < Side; X++) {
      const SlopeX = (At(X - 1, Y) - At(X + 1, Y)) * Strength;
      const SlopeY = (At(X, Y - 1) - At(X, Y + 1)) * Strength;
      const Scale = 1 / Math.sqrt(SlopeX * SlopeX + SlopeY * SlopeY + 1);
      const Index = (Y * Side + X) * 4;
      Image.data[Index] = Math.round((SlopeX * Scale * 0.5 + 0.5) * 255);
      Image.data[Index + 1] = Math.round((SlopeY * Scale * 0.5 + 0.5) * 255);
      Image.data[Index + 2] = Math.round((Scale * 0.5 + 0.5) * 255);
      Image.data[Index + 3] = 255;
    }
  }
  Context.putImageData(Image, 0, 0);
  return Target;
}

/** Fractal value noise straight onto a canvas, as greyscale. Used as a base for nearly everything. */
function NoiseSheet(Seed, Scale, Octaves, Low = 0, High = 1) {
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  const Image = Context.createImageData(Size, Size);
  const Noise = MakeNoise(Seed);
  for (let Y = 0; Y < Size; Y++) {
    for (let X = 0; X < Size; X++) {
      //  Sampling on a lattice whose period divides the canvas keeps the tile seamless.
      const Value = Noise.Fractal((X / Size) * Scale, (Y / Size) * Scale, Octaves);
      const Grey = Math.round(Clamp(Low + (High - Low) * Value, 0, 1) * 255);
      const Index = (Y * Size + X) * 4;
      Image.data[Index] = Grey;
      Image.data[Index + 1] = Grey;
      Image.data[Index + 2] = Grey;
      Image.data[Index + 3] = 255;
    }
  }
  Context.putImageData(Image, 0, 0);
  return Canvas;
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Painted structural steel
//------------------------------------------------------------------------------------------------------------------------------------------
/**
 * Thick protective paint over riveted plate: a flat hue, long vertical weather streaks where rain has run,
 * patches where it has been touched up in a different batch, and a fine tooth so the specular is not a mirror.
 */
export function PaintedSteel(Colour, Seed = 7, Wear = 0.35) {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  const Base = new THREE.Color(Colour);

  Context.fillStyle = `#${Base.getHexString()}`;
  Context.fillRect(0, 0, Size, Size);

  //  Touch-up patches: same hue, slightly off value, soft edges.
  for (let Patch = 0; Patch < 26; Patch++) {
    const Shade = Base.clone().offsetHSL(Random.Spread(0.01), Random.Spread(0.06), Random.Spread(0.05));
    const X = Random() * Size;
    const Y = Random() * Size;
    const Radius = Random.Range(30, 140);
    const Wash = Context.createRadialGradient(X, Y, 0, X, Y, Radius);
    Wash.addColorStop(0, `rgba(${Math.round(Shade.r * 255)},${Math.round(Shade.g * 255)},${Math.round(Shade.b * 255)},0.5)`);
    Wash.addColorStop(1, 'rgba(0,0,0,0)');
    Context.fillStyle = Wash;
    Context.fillRect(X - Radius, Y - Radius, Radius * 2, Radius * 2);
  }

  //  Rain streaks. Always downward, always narrow, always darker: dirt collects where water sits longest.
  Context.globalAlpha = 0.10 * Wear;
  for (let Streak = 0; Streak < 160 * Wear; Streak++) {
    const X = Random() * Size;
    const Top = Random() * Size;
    const Run = Random.Range(40, 300);
    const Width = Random.Range(0.6, 3.5);
    Context.fillStyle = Random.Chance(0.7) ? '#2a2420' : '#6b5a46';
    Context.fillRect(X, Top, Width, Run);
    if (Top + Run > Size) Context.fillRect(X, Top - Size, Width, Run);
  }
  Context.globalAlpha = 1;

  //  Fine tooth.
  const Grain = NoiseSheet(Seed + 1, 96, 3, 0.35, 0.65);
  Context.globalAlpha = 0.14;
  Context.globalCompositeOperation = 'overlay';
  Context.drawImage(Grain, 0, 0);
  Context.globalCompositeOperation = 'source-over';
  Context.globalAlpha = 1;

  const Height = NoiseSheet(Seed + 2, 64, 4, 0.3, 0.7);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 1.1) };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Concrete
//------------------------------------------------------------------------------------------------------------------------------------------
/** Board-marked concrete: cold grey, horizontal form lines, dark drip stains under every lift joint. */
export function Concrete(Seed = 11, Tone = 0.62) {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');

  const Mottle = NoiseSheet(Seed, 7, 5, Tone - 0.12, Tone + 0.10);
  Context.drawImage(Mottle, 0, 0);
  Context.globalCompositeOperation = 'multiply';
  Context.globalAlpha = 0.55;
  Context.drawImage(NoiseSheet(Seed + 3, 40, 3, 0.75, 1.0), 0, 0);
  Context.globalCompositeOperation = 'source-over';
  Context.globalAlpha = 1;

  //  Form-board joints every 64 px, with the drip below each one.
  for (let Y = 0; Y < Size; Y += 64) {
    Context.fillStyle = 'rgba(40,40,42,0.35)';
    Context.fillRect(0, Y, Size, 1.5);
    Context.fillStyle = 'rgba(255,255,255,0.08)';
    Context.fillRect(0, Y + 2, Size, 1);
    Context.globalAlpha = 0.07;
    Context.fillStyle = '#2b2b2e';
    for (let Drip = 0; Drip < 14; Drip++) {
      const X = Random() * Size;
      Context.fillRect(X, Y, Random.Range(2, 9), Random.Range(10, 56));
    }
    Context.globalAlpha = 1;
  }

  //  Tie-bolt holes, in the grid the formwork actually uses.
  Context.fillStyle = 'rgba(60,58,56,0.55)';
  for (let Y = 32; Y < Size; Y += 64) {
    for (let X = 42; X < Size; X += 86) {
      Context.beginPath();
      Context.arc(X, Y, 2.6, 0, Math.PI * 2);
      Context.fill();
    }
  }

  const Height = NoiseSheet(Seed + 5, 24, 4, 0.35, 0.65);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 1.6) };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Asphalt
//------------------------------------------------------------------------------------------------------------------------------------------
/** Dark bituminous wearing course: aggregate speckle, repair patches, and a few long cracks. */
export function Asphalt(Seed = 23) {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');

  Context.fillStyle = '#2e3033';
  Context.fillRect(0, 0, Size, Size);

  //  Aggregate. Thousands of chips, a third of them pale, which is what makes tarmac read as tarmac.
  for (let Chip = 0; Chip < 14000; Chip++) {
    const Grey = Random.Chance(0.3) ? Random.Range(120, 190) : Random.Range(28, 78);
    Context.fillStyle = `rgb(${Grey},${Grey + Random.Spread(6)},${Grey + Random.Spread(8)})`;
    Context.fillRect(Random() * Size, Random() * Size, Random.Range(0.7, 2.6), Random.Range(0.7, 2.6));
  }

  //  Patches where the surface has been cut out and relaid.
  Context.globalAlpha = 0.45;
  for (let Patch = 0; Patch < 7; Patch++) {
    const X = Random() * Size;
    const Y = Random() * Size;
    Context.fillStyle = Random.Chance(0.5) ? '#232528' : '#3a3c3f';
    Context.fillRect(X, Y, Random.Range(30, 120), Random.Range(24, 90));
  }
  Context.globalAlpha = 1;

  //  Cracks: a random walk, thin, dark, never straight.
  Context.strokeStyle = 'rgba(18,18,20,0.75)';
  for (let Crack = 0; Crack < 9; Crack++) {
    Context.lineWidth = Random.Range(0.6, 1.8);
    let X = Random() * Size;
    let Y = Random() * Size;
    let Heading = Random() * Math.PI * 2;
    Context.beginPath();
    Context.moveTo(X, Y);
    for (let Step = 0; Step < 30; Step++) {
      Heading += Random.Spread(0.7);
      X += Math.cos(Heading) * 9;
      Y += Math.sin(Heading) * 9;
      Context.lineTo(X, Y);
    }
    Context.stroke();
  }

  const Height = NoiseSheet(Seed + 1, 150, 3, 0.4, 0.6);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 0.9) };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Spun cable
//------------------------------------------------------------------------------------------------------------------------------------------
/**
 * 📝 A main cable is a bundle of straight wires with one more wire wound tightly around the outside in a
 *    helix, then painted. What you see is therefore a close, regular ring pattern running down the cable.
 *    The tube's UVs put length along U, so the wrap is a stripe in U — and because the stripes are the
 *    whole read of the surface, they also drive the normal map.
 */
export function CableWrap(Seed = 31, Colour = '#b9bcbe') {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  const Base = new THREE.Color(Colour);
  Context.fillStyle = `#${Base.getHexString()}`;
  Context.fillRect(0, 0, Size, Size);

  const Height = Sheet();
  const HeightContext = Height.getContext('2d');
  HeightContext.fillStyle = '#808080';
  HeightContext.fillRect(0, 0, Size, Size);

  const Pitch = 8;
  for (let X = 0; X < Size; X += Pitch) {
    const Shade = Random.Range(0.86, 1.0);
    Context.fillStyle = `rgba(${Math.round(Base.r * 255 * Shade)},${Math.round(Base.g * 255 * Shade)},${Math.round(Base.b * 255 * Shade)},1)`;
    Context.fillRect(X, 0, Pitch - 1.5, Size);
    Context.fillStyle = 'rgba(40,42,44,0.40)';
    Context.fillRect(X + Pitch - 1.5, 0, 1.5, Size);

    const Bead = HeightContext.createLinearGradient(X, 0, X + Pitch, 0);
    Bead.addColorStop(0.0, '#3a3a3a');
    Bead.addColorStop(0.5, '#e8e8e8');
    Bead.addColorStop(1.0, '#3a3a3a');
    HeightContext.fillStyle = Bead;
    HeightContext.fillRect(X, 0, Pitch, Size);
  }

  //  Weather down the length so it is not a perfect extrusion.
  Context.globalAlpha = 0.18;
  Context.globalCompositeOperation = 'multiply';
  Context.drawImage(NoiseSheet(Seed + 2, 5, 4, 0.6, 1.0), 0, 0);
  Context.globalCompositeOperation = 'source-over';
  Context.globalAlpha = 1;

  return { Map: Canvas, Normal: NormalFromHeight(Height, 2.6) };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Galvanising, rust, water, ground
//------------------------------------------------------------------------------------------------------------------------------------------
export function Galvanised(Seed = 41) {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  Context.fillStyle = '#9aa0a4';
  Context.fillRect(0, 0, Size, Size);
  //  Spangle: the crystal pattern hot-dip galvanising leaves. Big soft polygonal facets.
  for (let Facet = 0; Facet < 220; Facet++) {
    const X = Random() * Size;
    const Y = Random() * Size;
    const Radius = Random.Range(8, 40);
    const Grey = Math.round(Random.Range(135, 195));
    Context.fillStyle = `rgba(${Grey},${Grey + 4},${Grey + 8},0.5)`;
    Context.beginPath();
    for (let Corner = 0; Corner < 6; Corner++) {
      const Angle = (Corner / 6) * Math.PI * 2 + Random.Spread(0.3);
      const Reach = Radius * Random.Range(0.6, 1.0);
      const Point = [X + Math.cos(Angle) * Reach, Y + Math.sin(Angle) * Reach];
      if (Corner === 0) Context.moveTo(Point[0], Point[1]); else Context.lineTo(Point[0], Point[1]);
    }
    Context.closePath();
    Context.fill();
  }
  const Height = NoiseSheet(Seed + 1, 50, 3, 0.4, 0.6);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 0.8) };
}

/** Deep water: no texture detail to speak of, just a slow broad ripple in the normals. */
export function WaterSkin(Seed = 53) {
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  Context.fillStyle = '#16384a';
  Context.fillRect(0, 0, Size, Size);
  Context.globalAlpha = 0.25;
  Context.drawImage(NoiseSheet(Seed, 4, 3, 0.4, 0.75), 0, 0);
  Context.globalAlpha = 1;
  const Height = NoiseSheet(Seed + 1, 9, 4, 0.35, 0.65);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 1.4) };
}

/** Dry coastal ground: scrub, bare earth, patches of rock. */
export function Ground(Seed = 61) {
  const Random = MakeRandom(Seed);
  const Canvas = Sheet();
  const Context = Canvas.getContext('2d');
  const Noise = MakeNoise(Seed);
  const Image = Context.createImageData(Size, Size);
  for (let Y = 0; Y < Size; Y++) {
    for (let X = 0; X < Size; X++) {
      const Blend = Noise.Fractal((X / Size) * 6, (Y / Size) * 6, 5);
      const Rock = Noise.Fractal((X / Size) * 22 + 13, (Y / Size) * 22 + 7, 3);
      //  Earth → scrub, then rock breaking through where the second field is high.
      let Red = 96 + Blend * 52;
      let Green = 84 + Blend * 60;
      let Blue = 58 + Blend * 30;
      if (Rock > 0.62) {
        const Mix = (Rock - 0.62) / 0.38;
        Red = Red * (1 - Mix) + 122 * Mix;
        Green = Green * (1 - Mix) + 118 * Mix;
        Blue = Blue * (1 - Mix) + 108 * Mix;
      }
      const Speckle = Random.Spread(7);
      const Index = (Y * Size + X) * 4;
      Image.data[Index] = Clamp(Red + Speckle, 0, 255);
      Image.data[Index + 1] = Clamp(Green + Speckle, 0, 255);
      Image.data[Index + 2] = Clamp(Blue + Speckle, 0, 255);
      Image.data[Index + 3] = 255;
    }
  }
  Context.putImageData(Image, 0, 0);
  const Height = NoiseSheet(Seed + 1, 18, 4, 0.3, 0.7);
  return { Map: Canvas, Normal: NormalFromHeight(Height, 1.5) };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  The palette the bridge draws with
//------------------------------------------------------------------------------------------------------------------------------------------
export const Liveries = {
  InternationalOrange: { Name: 'International orange', Steel: '#c0442a', Dark: '#8e2f1c' },
  OxideRed: { Name: 'Oxide red', Steel: '#8d4034', Dark: '#672c24' },
  SteelGrey: { Name: 'Steel grey', Steel: '#7d848a', Dark: '#565c61' },
  PaleGreen: { Name: 'Pale green', Steel: '#6f8778', Dark: '#4d6153' },
  Cream: { Name: 'Cream', Steel: '#cfc3a8', Dark: '#9d9276' },
};

/**
 * 📝 `Repeat` and `Bump` are ours, not three.js's. Handing them to the MeshStandardMaterial constructor
 *    makes it warn once per key per material — a hundred and fifty lines of console noise on every
 *    livery change, which is exactly enough to bury the one warning that matters. Split them out first.
 */
function Standard(Parts, Options = {}) {
  const { Repeat = 1, Bump = 1, ...Supported } = Options;
  const Material = new THREE.MeshStandardMaterial(Supported);
  if (Parts) {
    Material.map = AsTexture(Parts.Map, Repeat);
    Material.normalMap = AsTexture(Parts.Normal, Repeat, true);
    Material.normalScale = new THREE.Vector2(Bump, Bump);
  }
  return Material;
}

/**
 * Build every material the bridge generator names. Called once per livery change, not per frame —
 * the canvases are not free and there is no reason to redraw them when a span length moves.
 */
export function MakeMaterials(Livery = 'InternationalOrange', Seed = 1, Wear = 0.35) {
  const Paint = Liveries[Livery] || Liveries.InternationalOrange;
  const SteelParts = PaintedSteel(Paint.Steel, Seed + 7, Wear);
  const DarkParts = PaintedSteel(Paint.Dark, Seed + 17, Wear * 1.3);
  const ConcreteParts = Concrete(Seed + 11);
  const AsphaltParts = Asphalt(Seed + 23);
  const CableParts = CableWrap(Seed + 31, '#b2b7b9');
  const HangerParts = CableWrap(Seed + 37, '#8d9295');
  const GalvanisedParts = Galvanised(Seed + 41);
  const WaterParts = WaterSkin(Seed + 53);
  const GroundParts = Ground(Seed + 61);

  return {
    Steel: Standard(SteelParts, { roughness: 0.74, metalness: 0.22, Repeat: 2, Bump: 0.8 }),
    SteelDark: Standard(DarkParts, { roughness: 0.80, metalness: 0.18, Repeat: 2, Bump: 0.8 }),
    Cable: Standard(CableParts, { roughness: 0.52, metalness: 0.55, Repeat: 1, Bump: 1.5 }),
    Hanger: Standard(HangerParts, { roughness: 0.58, metalness: 0.5, Repeat: 1, Bump: 1.2 }),
    Concrete: Standard(ConcreteParts, { roughness: 0.93, metalness: 0.02, Repeat: 3, Bump: 1.1 }),
    Asphalt: Standard(AsphaltParts, { roughness: 0.96, metalness: 0.0, Repeat: 1, Bump: 0.7 }),
    Kerb: Standard(ConcreteParts, { roughness: 0.88, metalness: 0.02, color: 0xc8c6c0, Repeat: 2, Bump: 0.8 }),
    Rail: Standard(GalvanisedParts, { roughness: 0.55, metalness: 0.75, Repeat: 2, Bump: 0.6 }),
    Line: new THREE.MeshStandardMaterial({ color: 0xe8e6dc, roughness: 0.85, metalness: 0.0 }),
    LineWarm: new THREE.MeshStandardMaterial({ color: 0xd8a62c, roughness: 0.85, metalness: 0.0 }),
    Lamp: new THREE.MeshStandardMaterial({ color: 0x3f454a, roughness: 0.5, metalness: 0.7 }),
    Glass: new THREE.MeshStandardMaterial({
      color: 0xfff0cc, roughness: 0.25, metalness: 0.0, emissive: 0xffd089, emissiveIntensity: 0.9,
    }),
    Beacon: new THREE.MeshStandardMaterial({
      color: 0xff3a2a, roughness: 0.4, metalness: 0.0, emissive: 0xff2a18, emissiveIntensity: 1.4,
    }),
    Water: Standard(WaterParts, { roughness: 0.14, metalness: 0.4, Repeat: 24, Bump: 0.5 }),
    Land: Standard(GroundParts, { roughness: 0.98, metalness: 0.0, Repeat: 26, Bump: 1.4 }),
  };
}

export function DisposeMaterials(Materials) {
  for (const Material of Object.values(Materials)) {
    if (Material.map) Material.map.dispose();
    if (Material.normalMap) Material.normalMap.dispose();
    Material.dispose();
  }
}
