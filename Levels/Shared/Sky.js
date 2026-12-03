//==========================================================================================================================================
//                                                            SKY.JS
//==========================================================================================================================================
// 🧩 A painted sky, which is also the scene's light probe. One equirectangular canvas does three jobs: it
//    is the background, it is run through PMREM to become the environment map that lights every metal
//    surface, and the direction its sun is painted at is the direction the shadow-casting light points.
//    Because all three come from the same numbers, the reflections always agree with the sky you can see —
//    which is the thing that usually gives a hand-assembled three.js scene away.

import * as THREE from 'three';
import { Lerp, Clamp } from './Random.js';

export const Weathers = {
  Morning: {
    Name: 'Clear morning',
    Zenith: [0.17, 0.35, 0.68], Horizon: [0.74, 0.82, 0.90], Ground: [0.20, 0.21, 0.22],
    SunAzimuth: 118, SunHeight: 26, SunColour: 0xffe4bd, SunStrength: 3.1,
    Haze: 0.000085, Fill: 0.55,
  },
  Noon: {
    Name: 'High noon',
    Zenith: [0.13, 0.33, 0.72], Horizon: [0.66, 0.78, 0.90], Ground: [0.22, 0.23, 0.24],
    SunAzimuth: 65, SunHeight: 62, SunColour: 0xfff6e8, SunStrength: 3.6,
    Haze: 0.00006, Fill: 0.7,
  },
  Evening: {
    Name: 'Low sun',
    Zenith: [0.14, 0.22, 0.44], Horizon: [0.95, 0.63, 0.38], Ground: [0.16, 0.15, 0.15],
    SunAzimuth: 250, SunHeight: 9, SunColour: 0xffb270, SunStrength: 3.4,
    Haze: 0.00013, Fill: 0.40,
  },
  Overcast: {
    Name: 'Overcast',
    Zenith: [0.52, 0.55, 0.59], Horizon: [0.76, 0.78, 0.80], Ground: [0.24, 0.25, 0.26],
    SunAzimuth: 140, SunHeight: 40, SunColour: 0xdfe4ea, SunStrength: 1.3,
    Haze: 0.00019, Fill: 1.15,
  },
  Storm: {
    Name: 'Storm front',
    Zenith: [0.13, 0.15, 0.19], Horizon: [0.42, 0.45, 0.50], Ground: [0.12, 0.13, 0.14],
    SunAzimuth: 300, SunHeight: 15, SunColour: 0xc8d4e4, SunStrength: 1.0,
    Haze: 0.00030, Fill: 0.8,
  },
};

function Mix(From, To, Fraction) {
  return [
    Lerp(From[0], To[0], Fraction),
    Lerp(From[1], To[1], Fraction),
    Lerp(From[2], To[2], Fraction),
  ];
}

function Ink(Colour) {
  return `rgb(${Math.round(Colour[0] * 255)},${Math.round(Colour[1] * 255)},${Math.round(Colour[2] * 255)})`;
}

/** Paint the equirectangular sky. Width maps 0..360° of azimuth, height maps +90°..-90° of elevation. */
export function PaintSky(Weather) {
  const Width = 1024;
  const Height = 512;
  const Canvas = document.createElement('canvas');
  Canvas.width = Width;
  Canvas.height = Height;
  const Context = Canvas.getContext('2d');

  for (let Row = 0; Row < Height; Row++) {
    const Elevation = 90 - (Row / (Height - 1)) * 180;
    let Colour;
    if (Elevation >= 0) {
      //  Up: zenith to horizon, biased so most of the gradient happens near the horizon, as it does.
      const Fraction = Math.pow(1 - Elevation / 90, 2.1);
      Colour = Mix(Weather.Zenith, Weather.Horizon, Fraction);
    } else {
      const Fraction = Clamp(-Elevation / 22, 0, 1);
      Colour = Mix(Weather.Horizon, Weather.Ground, Math.pow(Fraction, 0.6));
    }
    Context.fillStyle = Ink(Colour);
    Context.fillRect(0, Row, Width, 1);
  }

  //  The sun, as a hot core inside a broad glow. The glow is what actually lights the scene through PMREM;
  //  the core is what you see when you look at it.
  const SunX = (Weather.SunAzimuth / 360) * Width;
  const SunY = ((90 - Weather.SunHeight) / 180) * Height;
  const Glow = Context.createRadialGradient(SunX, SunY, 0, SunX, SunY, Width * 0.22);
  const Warm = new THREE.Color(Weather.SunColour);
  Glow.addColorStop(0.00, `rgba(255,255,255,${0.95 * Math.min(1, Weather.SunStrength / 2)})`);
  Glow.addColorStop(0.04, `rgba(${Math.round(Warm.r * 255)},${Math.round(Warm.g * 255)},${Math.round(Warm.b * 255)},0.85)`);
  Glow.addColorStop(0.30, `rgba(${Math.round(Warm.r * 255)},${Math.round(Warm.g * 255)},${Math.round(Warm.b * 255)},0.18)`);
  Glow.addColorStop(1.00, 'rgba(0,0,0,0)');
  Context.globalCompositeOperation = 'lighter';
  Context.fillStyle = Glow;
  Context.fillRect(0, 0, Width, Height);

  //  Wrap the glow round the seam so a sun near 0° is not cut in half.
  if (SunX < Width * 0.25 || SunX > Width * 0.75) {
    const Shift = SunX < Width * 0.5 ? Width : -Width;
    const Seam = Context.createRadialGradient(SunX + Shift, SunY, 0, SunX + Shift, SunY, Width * 0.22);
    Seam.addColorStop(0.00, 'rgba(255,255,255,0.6)');
    Seam.addColorStop(0.30, `rgba(${Math.round(Warm.r * 255)},${Math.round(Warm.g * 255)},${Math.round(Warm.b * 255)},0.14)`);
    Seam.addColorStop(1.00, 'rgba(0,0,0,0)');
    Context.fillStyle = Seam;
    Context.fillRect(0, 0, Width, Height);
  }
  Context.globalCompositeOperation = 'source-over';

  return Canvas;
}

/** Where the sun actually is in world space, from the same two angles the canvas was painted with. */
export function SunDirection(Weather, Distance = 1) {
  const Azimuth = (Weather.SunAzimuth * Math.PI) / 180;
  const Height = (Weather.SunHeight * Math.PI) / 180;
  return new THREE.Vector3(
    Math.cos(Height) * Math.cos(Azimuth),
    Math.sin(Height),
    Math.cos(Height) * Math.sin(Azimuth),
  ).multiplyScalar(Distance);
}

/**
 * Hang the sky on a scene: background, environment, fog colour and density. Returns the resources so the
 * caller can dispose them when the weather changes.
 */
export function ApplySky(Renderer, Scene, Weather) {
  const Canvas = PaintSky(Weather);
  const Texture = new THREE.CanvasTexture(Canvas);
  Texture.mapping = THREE.EquirectangularReflectionMapping;
  Texture.colorSpace = THREE.SRGBColorSpace;

  const Pmrem = new THREE.PMREMGenerator(Renderer);
  Pmrem.compileEquirectangularShader();
  const Environment = Pmrem.fromEquirectangular(Texture).texture;
  Pmrem.dispose();

  Scene.background = Texture;
  Scene.environment = Environment;

  const Horizon = new THREE.Color(Weather.Horizon[0], Weather.Horizon[1], Weather.Horizon[2]);
  Scene.fog = new THREE.FogExp2(Horizon.getHex(), Weather.Haze);

  return { Texture, Environment };
}

export function DisposeSky(Resources) {
  if (!Resources) return;
  Resources.Texture.dispose();
  Resources.Environment.dispose();
}
