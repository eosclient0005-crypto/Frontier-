//==========================================================================================================================================
//                                                           RANDOM.JS
//==========================================================================================================================================
// 🧩 Seeded randomness for the levels. Every procedural decision in a level — which rivet line gets a rust
//    streak, where the cliffs rise, which lane a car takes — comes out of one of these, so a seed is a
//    level: type the same number and you get the same bridge, the same damage and the same traffic.
//
//    Math.random() is banned in the generators for exactly that reason. A level you cannot reproduce is a
//    level you cannot test, tune or fix a bug in.

/**
 * 📝 Mulberry32. Thirty-two bits of state, one multiply and three shifts per draw, and a period long
 *    enough that nothing in a level will ever see it repeat. It is deterministic across machines and
 *    browsers, which `Math.random()` explicitly is not.
 */
export function MakeRandom(Seed = 1) {
  let State = Seed >>> 0;
  const Next = () => {
    State = (State + 0x6d2b79f5) >>> 0;
    let Value = Math.imul(State ^ (State >>> 15), 1 | State);
    Value = (Value + Math.imul(Value ^ (Value >>> 7), 61 | Value)) ^ Value;
    return ((Value ^ (Value >>> 14)) >>> 0) / 4294967296;
  };
  Next.Range = (Low, High) => Low + (High - Low) * Next();
  Next.Int = (Low, High) => Math.floor(Low + (High - Low + 1) * Next());
  Next.Pick = (Items) => Items[Math.min(Items.length - 1, Math.floor(Next() * Items.length))];
  Next.Chance = (Odds) => Next() < Odds;
  Next.Sign = () => (Next() < 0.5 ? -1 : 1);
  Next.Spread = (Amount) => (Next() * 2 - 1) * Amount;                    // symmetric jitter about zero
  return Next;
}

/** Smooth step used everywhere a value has to ease rather than kink. */
export function Smooth(Fraction) {
  const Clamped = Math.max(0, Math.min(1, Fraction));
  return Clamped * Clamped * (3 - 2 * Clamped);
}

export function Lerp(From, To, Fraction) {
  return From + (To - From) * Fraction;
}

export function Clamp(Value, Low, High) {
  return Value < Low ? Low : Value > High ? High : Value;
}

/**
 * 📝 Value noise on a lattice, bilinearly blended with a smoothstep. Not as pretty as simplex, but it is
 *    twenty lines instead of two hundred, it is seeded, and for terrain silhouettes and weathering masks
 *    the difference does not survive being looked at.
 */
export function MakeNoise(Seed = 1) {
  const Size = 256;
  const Random = MakeRandom(Seed);
  const Lattice = new Float32Array(Size * Size);
  for (let Index = 0; Index < Lattice.length; Index++) Lattice[Index] = Random();

  const At = (X, Y) => Lattice[(((Y % Size) + Size) % Size) * Size + (((X % Size) + Size) % Size)];

  const Noise = (X, Y) => {
    const FloorX = Math.floor(X);
    const FloorY = Math.floor(Y);
    const FractionX = Smooth(X - FloorX);
    const FractionY = Smooth(Y - FloorY);
    const Top = Lerp(At(FloorX, FloorY), At(FloorX + 1, FloorY), FractionX);
    const Bottom = Lerp(At(FloorX, FloorY + 1), At(FloorX + 1, FloorY + 1), FractionX);
    return Lerp(Top, Bottom, FractionY);
  };

  /** Several octaves of it, each half the amplitude and twice the frequency: the usual ridge recipe. */
  Noise.Fractal = (X, Y, Octaves = 4, Gain = 0.5, Lacunarity = 2.0) => {
    let Sum = 0;
    let Amplitude = 1;
    let Total = 0;
    let Frequency = 1;
    for (let Octave = 0; Octave < Octaves; Octave++) {
      Sum += Amplitude * Noise(X * Frequency, Y * Frequency);
      Total += Amplitude;
      Amplitude *= Gain;
      Frequency *= Lacunarity;
    }
    return Sum / Total;
  };

  return Noise;
}
