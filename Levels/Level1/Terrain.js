//==========================================================================================================================================
//                                                          TERRAIN.JS
//==========================================================================================================================================
// 🧩 The strait the bridge crosses. A bridge rendered in a void has no scale — the eye has nothing to
//    measure 1280 metres against — so the level generates two headlands, a deep channel between them and a
//    water plane, and the towers found on the result.
//
//    The ground is not decorative either. It has to obey the bridge: the seabed has to be deep enough for
//    the caissons, the headlands have to come up to meet the abutments, and nothing may poke through the
//    roadway. The last of those is handled by clamping the ground under a ceiling that follows the deck,
//    fading out sideways — so the approach viaduct always runs through a clean corridor whatever the
//    sliders are doing, and the hills either side are left alone.

import { Forge } from '../Shared/Forge.js';
import { MakeNoise, Lerp, Smooth, Clamp } from '../Shared/Random.js';

/**
 * Build the height function. `L` is a bridge layout; the shape of the land is derived from it so the two
 * can never disagree.
 */
export function MakeGround(L, Seed = 4242) {
  const Noise = MakeNoise(Seed);
  const Water = L.O.WaterLevel;
  const ShoreX = L.SuspendedHalf - 150;
  const LandX = L.EndX;
  const SeaBed = Water - 46;
  const HeadTop = L.RoadY(LandX) - 2;

  return function Height(X, Z) {
    const Reach = Math.abs(X);

    //  Base profile across the strait: a deep channel, a shelf, then the headland climbing to meet the
    //  abutment and carrying on up behind it.
    let Base;
    if (Reach < ShoreX) {
      const Toward = Reach / ShoreX;
      Base = Lerp(SeaBed, Water - 14, Smooth(Toward) * 0.88);
    } else {
      const Climb = Clamp((Reach - ShoreX) / (LandX - ShoreX), 0, 1);
      Base = Lerp(Water - 14, HeadTop, Math.pow(Smooth(Climb), 0.8));
      if (Reach > LandX) Base += Math.min(120, (Reach - LandX) * 0.22);
    }

    //  Relief: almost none on the seabed, a great deal on the headlands.
    const Dry = Clamp((Reach - ShoreX * 0.7) / (LandX - ShoreX * 0.7), 0, 1);
    const Rough = Lerp(4, 74, Smooth(Dry));
    const Ridge = (Noise.Fractal(X / 760 + 11, Z / 760 + 3, 5) - 0.5) * 2;
    const Fine = (Noise.Fractal(X / 205 + 41, Z / 205 + 19, 4) - 0.5) * 2;
    const Grain = (Noise.Fractal(X / 58 + 77, Z / 58 + 61, 3) - 0.5) * 2;
    let Value = Base + Ridge * Rough + Fine * Rough * 0.34 + Grain * Rough * 0.07;

    //  The channel wants to be a channel: pull the middle down hard along the water line.
    const Mid = Clamp(1 - Reach / ShoreX, 0, 1);
    Value -= Smooth(Mid) * 16;

    /**
     * 📝 Clamp the ground under the deck so no hillside can grow through the roadway — but only where
     *    there IS a roadway. The first version let this ceiling run on past the abutments, where the
     *    road alignment keeps diving on its vertical curve, and it bulldozed both headlands into a flat
     *    shelf three hundred metres wide. The bridge then had nothing to be tall against. So the corridor
     *    now fades out longitudinally just beyond the abutment as well as sideways.
     */
    const Across = Smooth(Clamp(1 - (Math.abs(Z) - 34) / 110, 0, 1));
    const Along = Smooth(Clamp(1 - (Reach - L.EndX) / 260, 0, 1));
    const Corridor = Across * Along;
    if (Corridor > 0) {
      const Ceiling = L.RoadY(Math.min(Reach, L.EndX) * Math.sign(X || 1))
        - (Reach > L.SuspendedHalf ? 7 : 22);
      if (Value > Ceiling) Value = Lerp(Value, Ceiling, Corridor);
    }

    return Value;
  };
}

/**
 * The land, the water and a scatter of channel markers. Kept out of the bridge's own forge so a level can
 * switch the world off and inspect the structure on its own.
 */
export function BuildTerrain(Materials, L, Ground, Options = {}) {
  const F = new Forge('Terrain');
  const Width = (L.EndX + 900) * 2;
  const Depth = 3400;
  const Columns = Options.Columns || 210;
  const Rows = Options.Rows || 120;

  F.Field('Land', Width, Depth, Columns, Rows, (X, Z) => Ground(X, Z), 60);

  //  📝 The sea is a grid rather than one enormous quad. Flat water needs no subdivision to look right,
  //     but two triangles a kilometre across are a liability: anything that has to clip, cull or fog them
  //     is working with a primitive far larger than the frame, and the offline previewer dropped the
  //     entire ocean on exactly that. A 48 × 36 grid costs nothing and behaves.
  const Sea = L.O.WaterLevel;
  const Spread = Math.max(Width, Depth) * 1.7;
  F.Field('Water', Spread, Spread, 48, 36, () => Sea, 34);

  return F.Build(Materials);
}
