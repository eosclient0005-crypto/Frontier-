//==========================================================================================================================================
//                                                           BRIDGE.JS
//==========================================================================================================================================
// 🧩 Level 1's bridge, generated from nothing but numbers. No modelling package touched it and no mesh file
//    ships with it: give this module a span and a sag ratio and it works out where every chord, diagonal,
//    hanger, cable band, floor beam, kerb and lane dash belongs, and draws them.
//
//    The shape is not decorative. A suspension bridge has exactly one correct cable curve for a given span
//    and sag; the deck hangs from that curve; the towers are as tall as the curve demands; the hangers are
//    whatever length is left over. Build it in that order and it looks right. Place the parts by eye and it
//    never does, however much detail is piled on top. So `Layout()` below is pure arithmetic with no
//    geometry in it at all — it is the engineering drawing — and the builders underneath only ask it where
//    things go.
//
//    Three structural facts drive nearly everything:
//
//      · A cable carrying a deck of uniform weight hangs in a PARABOLA, not a catenary. The catenary is what
//        a cable takes under its own weight alone; once a roadway is strung below it the load is uniform per
//        horizontal metre and the curve becomes y = sag·(x/halfspan)². Over 1280 m the difference is metres.
//
//      · The cable crosses each tower on a SADDLE of real radius, so main span and side span meet in a
//        rounded crest. That crest is the circular fillet tangent to both parabolas — computed here, not
//        faked — which is why the cable sits ON the saddle casting instead of hovering over it or cutting
//        through it.
//
//      · The towers BATTER inward as they rise. They have to: the leg centres must arrive exactly under the
//        cable plane by the time they reach the saddle, and they must still be far enough apart at deck
//        level to let a 27 m roadway through between them. The lean is what reconciles those two, and it is
//        also most of why a real tower looks tall.
//
//    The deck is cut into independently-movable SECTIONS. Nothing uses that yet, but the level that follows
//    needs the deck to sway, buckle and drop span by span, and movability cannot be retro-fitted into one
//    merged mesh — so the seams are designed in now, aligned to panel points and forced at the towers and
//    anchorages, where a real bridge puts its expansion joints anyway.

import * as THREE from 'three';
import { Forge, Recentre } from '../Shared/Forge.js';
import { MakeRandom, Lerp, Clamp } from '../Shared/Random.js';

//------------------------------------------------------------------------------------------------------------------------------------------
//  Parameters
//------------------------------------------------------------------------------------------------------------------------------------------
export const Defaults = {
  Seed: 20481,

  //  Spans, all in metres.
  MainSpan: 1280,                  // tower to tower
  SideSpan: 420,                   // tower to anchorage, each end
  ApproachSpan: 330,               // anchorage to abutment, each end
  PanelLength: 15.5,               // truss panel = hanger spacing
  ApproachPanel: 18.0,
  PierEvery: 3,                    // approach panels between piers

  //  Deck.
  DeckWidth: 27.4,                 // out to out of the stiffening trusses
  TrussDepth: 7.6,
  DeckHeight: 67,                  // road surface at midspan, above water
  Camber: 11,                      // how much midspan rides above the anchorages
  Lanes: 6,
  Walkway: true,
  Median: true,

  //  Cables and towers.
  SagRatio: 0.108,                 // main span sag ÷ main span
  SideSagRatio: 0.020,             // side span sag below its chord ÷ side span
  TowerRise: 152,                  // saddle above the road at the tower
  TowerBatter: 6.4,                // how far the leg centres splay outboard at the base
  CableRadius: 0.46,
  CableOutset: 1.6,                // cable plane outboard of the truss plane
  HangerPairGap: 1.15,
  HangerRadius: 0.085,
  AnchorRise: 14,                  // cable height above the deck where it enters the anchorage

  //  Detail switches.
  Truss: true,
  Bracing: true,
  Stringers: true,
  Railings: true,
  Markings: true,
  Lights: true,
  TrussStyle: 'Warren',            // 'Warren' | 'X' | 'Pratt'
  SectionLength: 170,              // target length of one independently-movable deck piece
  WaterLevel: 0,
};

//------------------------------------------------------------------------------------------------------------------------------------------
//  Layout — the engineering drawing
//------------------------------------------------------------------------------------------------------------------------------------------

/** Divide a run into whole panels as near the target length as possible, and return the station list. */
function Spread(From, To, Target) {
  const Count = Math.max(1, Math.round(Math.abs(To - From) / Target));
  const Step = (To - From) / Count;
  const Stations = [];
  for (let Index = 0; Index <= Count; Index++) Stations.push(From + Step * Index);
  return Stations;
}

export function Layout(Options = {}) {
  const O = { ...Defaults, ...Options };

  const HalfMain = O.MainSpan / 2;
  const SuspendedHalf = HalfMain + O.SideSpan;
  const EndX = SuspendedHalf + O.ApproachSpan;
  const DeckHalf = O.DeckWidth / 2;
  const CableHalf = DeckHalf + O.CableOutset;

  //  ---- Vertical alignment -------------------------------------------------------------------------------
  //  One parabola over the whole suspended length, highest at midspan. The approaches leave the anchorages
  //  on that same tangent and keep curving down, so there is no kink in the road where they meet.
  const Camber = O.Camber;
  const EdgeSlope = (2 * Camber) / SuspendedHalf;
  const HasApproach = O.ApproachSpan > 1;
  //  An approach always comes DOWN to meet the land — on the anchorage's own tangent at least, and at a
  //  real highway grade at worst, so a bridge with no camber still lands instead of flying off level.
  const ApproachDrop = HasApproach
    ? Math.max(1.8 * EdgeSlope * O.ApproachSpan, 0.032 * O.ApproachSpan)
    : 0;
  const ApproachCurve = HasApproach
    ? (-ApproachDrop + EdgeSlope * O.ApproachSpan) / (O.ApproachSpan * O.ApproachSpan)
    : 0;

  const RoadY = (X) => {
    const Reach = Math.abs(X);
    if (Reach <= SuspendedHalf) {
      const Fraction = Reach / SuspendedHalf;
      return O.DeckHeight - Camber * Fraction * Fraction;
    }
    const Past = Reach - SuspendedHalf;
    return (O.DeckHeight - Camber) - EdgeSlope * Past + ApproachCurve * Past * Past;
  };

  //  Everything structural hangs off the road surface at a fixed offset.
  const SlabTop = 0.07;
  const SlabDepth = 0.30;
  const FloorDepth = 1.00;
  const SlabBottom = (X) => RoadY(X) - SlabTop - SlabDepth;
  const TopChordY = (X) => SlabBottom(X) - FloorDepth / 2;
  const BottomChordY = (X) => TopChordY(X) - O.TrussDepth;
  const StringerY = (X) => SlabBottom(X) - 0.26;
  const GirderSoffit = (X) => SlabBottom(X) - 2.66;

  //  ---- Cable --------------------------------------------------------------------------------------------
  const SaddleY = RoadY(HalfMain) + O.TowerRise;
  const AnchorTopY = RoadY(SuspendedHalf) + O.AnchorRise;

  //  📝 Sag and tower height are not independent, however much the sliders pretend they are. The cable
  //     crown at midspan is (saddle − sag); push the sag past the tower and the cable passes through the
  //     roadway, which no amount of detail elsewhere will excuse. The requested sag is therefore clamped
  //     to leave a crown the shortest hanger can live in, and the readout reports what was really built.
  const MinCrown = 5.0;
  const WantSag = O.SagRatio * O.MainSpan;
  const MaxSag = Math.max(O.MainSpan * 0.005, SaddleY - O.DeckHeight - MinCrown);
  const Sag = Math.min(WantSag, MaxSag);
  const SagClamped = Sag < WantSag - 1e-9;
  const SideSag = O.SideSagRatio * O.SideSpan;

  //  Both curves are written against |x| so they can be evaluated a little past their own region, which the
  //  saddle fillet needs.
  const MainCurve = (Reach) => {
    const Fraction = Reach / HalfMain;
    return SaddleY - Sag * (1 - Fraction * Fraction);
  };
  const SideCurve = (Reach) => {
    const Fraction = (Reach - HalfMain) / O.SideSpan;
    return Lerp(SaddleY, AnchorTopY, Fraction) - SideSag * 4 * Fraction * (1 - Fraction);
  };

  const MainSlope = (Reach) => (2 * Sag * Reach) / (HalfMain * HalfMain);
  const SideSlope = (Reach) => {
    const Fraction = (Reach - HalfMain) / O.SideSpan;
    return ((AnchorTopY - SaddleY) - SideSag * 4 * (1 - 2 * Fraction)) / O.SideSpan;
  };

  /**
   * 📝 The saddle fillet, and the one piece of real numerical work in the file.
   *
   *    The two parabolas arrive at the tower with slopes M1 (climbing out of the main span) and M2 (diving
   *    away toward the anchorage); left alone they meet in a 35° kink. A real cable rounds that corner over
   *    a casting of real radius.
   *
   *    The textbook fillet — a circle tangent to the two TANGENT LINES at the corner — is wrong here, and
   *    the audit caught it: the cable follows the parabolas, not their tangents, and over the two metres of
   *    tangent length a parabola has already departed from its own tangent by about 1.6 mm. The arc then
   *    starts 1.6 mm off the curve it is meant to continue, and the cable has a step in it.
   *
   *    So the circle is fitted to the CURVES instead, by Newton on two unknowns: the two tangent abscissae.
   *    The residual is "the centre implied by rolling a circle of radius R under the main curve at x1"
   *    minus "the centre implied by rolling it under the side curve at x2"; drive that to zero and one
   *    circle touches both curves tangentially. From the textbook construction as a starting guess it
   *    converges in three or four passes and leaves both joins continuous to machine precision.
   */
  const SaddleRadius = Math.max(2.5, O.MainSpan * 0.0042);

  //  Centre of a circle of radius R tangent to a curve at `Reach`, sitting below it.
  const RollUnder = (Curve, Slope, Reach) => {
    const Gradient = Slope(Reach);
    const Unit = Math.hypot(1, Gradient);
    return [Reach + (SaddleRadius * Gradient) / Unit, Curve(Reach) - SaddleRadius / Unit];
  };
  const Residual = (A, B) => {
    const First = RollUnder(MainCurve, MainSlope, A);
    const Second = RollUnder(SideCurve, SideSlope, B);
    return [First[0] - Second[0], First[1] - Second[1]];
  };

  const StartM1 = MainSlope(HalfMain);
  const StartM2 = SideSlope(HalfMain);
  const TurnAngle = Math.max(0, Math.atan(StartM1) - Math.atan(StartM2));
  let Rounded = TurnAngle > 0.02;
  const Guess = SaddleRadius * Math.tan(TurnAngle / 2);
  let X1 = HalfMain - Guess / Math.hypot(1, StartM1);
  let X2 = HalfMain + Guess / Math.hypot(1, StartM2);

  if (Rounded) {
    const Nudge = 1e-5;
    for (let Pass = 0; Pass < 24; Pass++) {
      const Base = Residual(X1, X2);
      if (Math.hypot(Base[0], Base[1]) < 1e-11) break;
      const ByOne = Residual(X1 + Nudge, X2);
      const ByTwo = Residual(X1, X2 + Nudge);
      //  2×2 Jacobian, solved directly — no reason to reach for a matrix library for this.
      const A11 = (ByOne[0] - Base[0]) / Nudge;
      const A21 = (ByOne[1] - Base[1]) / Nudge;
      const A12 = (ByTwo[0] - Base[0]) / Nudge;
      const A22 = (ByTwo[1] - Base[1]) / Nudge;
      const Determinant = A11 * A22 - A12 * A21;
      if (Math.abs(Determinant) < 1e-12) break;
      X1 -= (A22 * Base[0] - A12 * Base[1]) / Determinant;
      X2 -= (-A21 * Base[0] + A11 * Base[1]) / Determinant;
    }
    const Final = Residual(X1, X2);
    Rounded = Math.hypot(Final[0], Final[1]) < 1e-7
      && X1 < HalfMain && X2 > HalfMain
      && X1 > HalfMain - O.MainSpan * 0.25 && X2 < HalfMain + O.SideSpan * 0.25;
  }

  const SaddleHub = Rounded ? RollUnder(MainCurve, MainSlope, X1) : [HalfMain, SaddleY - SaddleRadius];
  const Touch1 = [X1, MainCurve(X1)];
  const Touch2 = [X2, SideCurve(X2)];

  const CableY = (X) => {
    const Reach = Math.abs(X);
    if (!Rounded) return Reach <= HalfMain ? MainCurve(Reach) : SideCurve(Reach);
    if (Reach <= Touch1[0]) return MainCurve(Reach);
    if (Reach >= Touch2[0]) return SideCurve(Reach);
    const Offset = Reach - SaddleHub[0];
    return SaddleHub[1] + Math.sqrt(Math.max(0, SaddleRadius * SaddleRadius - Offset * Offset));
  };

  //  ---- Tower geometry, shared by the legs, the struts and the saddle --------------------------------------
  const PierTopY = O.WaterLevel + 7;
  const LegTopY = SaddleHub[1] - SaddleRadius * 0.95;

  //  A leg's section is a fraction of the tower it belongs to: a 56 m tower with 9 m legs is a bollard,
  //  and a 340 m one with the same legs is scaffolding.
  const LegWidthBase = Clamp(O.TowerRise * 0.076, 4.0, 19);            // along the bridge
  const LegWidthTop = LegWidthBase * 0.56;
  const LegDepthBase = Clamp(O.TowerRise * 0.062, 3.2, 15);            // across the bridge
  const LegDepthTop = LegDepthBase * 0.60;

  /**
   * 📝 Batter is not a style choice, it is a clearance. The leg tops must arrive exactly under the cable
   *    plane, and at deck level the legs must still stand far enough apart for the whole roadway to pass
   *    between them. Below a certain lean those two cannot both be satisfied, so the requested batter is a
   *    floor-limited preference: ask for less and you get the least the geometry permits.
   */
  const DeckFraction = Clamp((O.DeckHeight - PierTopY) / Math.max(1, LegTopY - PierTopY), 0, 1);
  const DepthAtDeck = Lerp(LegDepthBase, LegDepthTop, DeckFraction);
  const NeedBatter = (DeckHalf + 1.6 + DepthAtDeck / 2 - CableHalf) / Math.max(0.15, 1 - DeckFraction);
  const Batter = Math.max(O.TowerBatter, Math.max(0, NeedBatter));

  const Tower = {
    Base: PierTopY,
    Top: LegTopY,
    Batter,
    HubY: SaddleHub[1],
    HubOffset: SaddleHub[0] - HalfMain,                                // signed toward the anchorage
    Fraction: (Y) => Clamp((Y - PierTopY) / Math.max(1, LegTopY - PierTopY), 0, 1),
    WidthAt: (Fraction) => Lerp(LegWidthBase, LegWidthTop, Fraction),
    DepthAt: (Fraction) => Lerp(LegDepthBase, LegDepthTop, Fraction),
    CentreZ: (Fraction) => Lerp(CableHalf + Batter, CableHalf, Fraction),
  };

  //  ---- Stations -----------------------------------------------------------------------------------------
  const Stations = [];
  const Push = (List) => {
    for (const Value of List) {
      if (!Stations.length || Math.abs(Value - Stations[Stations.length - 1]) > 1e-6) Stations.push(Value);
    }
  };
  Push(Spread(-EndX, -SuspendedHalf, O.ApproachPanel));
  Push(Spread(-SuspendedHalf, -HalfMain, O.PanelLength));
  Push(Spread(-HalfMain, HalfMain, O.PanelLength));
  Push(Spread(HalfMain, SuspendedHalf, O.PanelLength));
  Push(Spread(SuspendedHalf, EndX, O.ApproachPanel));

  const Panels = [];
  for (let Index = 0; Index < Stations.length - 1; Index++) {
    const A = Stations[Index];
    const B = Stations[Index + 1];
    const Mid = (A + B) / 2;
    Panels.push({
      Index,
      A,
      B,
      Mid,
      Length: B - A,
      Kind: Math.abs(Mid) <= SuspendedHalf ? 'Suspended' : 'Approach',
    });
  }

  //  ---- Sections -----------------------------------------------------------------------------------------
  const Breaks = [-SuspendedHalf, -HalfMain, HalfMain, SuspendedHalf];
  const IsBreak = (X) => Breaks.some((Value) => Math.abs(Value - X) < 1e-6);

  const Sections = [];
  let Current = null;
  for (const Panel of Panels) {
    const MustBreak = !Current || Current.Kind !== Panel.Kind || IsBreak(Panel.A)
      || (Current.To - Current.From) >= O.SectionLength;
    if (MustBreak) {
      Current = { Index: Sections.length, From: Panel.A, To: Panel.B, Kind: Panel.Kind, Panels: [] };
      Sections.push(Current);
    }
    Current.Panels.push(Panel);
    Current.To = Panel.B;
  }
  for (const Section of Sections) {
    Section.Mid = (Section.From + Section.To) / 2;
    Section.Pivot = [Section.Mid, RoadY(Section.Mid), 0];
  }

  //  ---- Cross section ------------------------------------------------------------------------------------
  const WalkWidth = O.Walkway ? 2.6 : 0;
  const EdgeStrip = 0.30;
  const CarriageHalf = DeckHalf - EdgeStrip - WalkWidth;
  const MedianHalf = O.Median ? 0.45 : 0;
  const LanesEachWay = O.Median ? Math.max(1, Math.round(O.Lanes / 2)) : O.Lanes;
  const LaneWidth = O.Median
    ? (CarriageHalf - MedianHalf) / LanesEachWay
    : (CarriageHalf * 2) / O.Lanes;

  //  ---- Hangers ------------------------------------------------------------------------------------------
  //  A hanger exists at a panel point when there is honest room for one: clear of the tower legs, clear of
  //  the anchorages, and long enough to be a rope rather than a lump.
  const MinHanger = 2.4;
  const TowerKeepOut = Tower.WidthAt(Tower.Fraction(O.DeckHeight)) / 2 + 4.0;
  const HangerSeat = (X) => TopChordY(X) + 0.55;
  const HangerAt = (X) => {
    const Reach = Math.abs(X);
    if (Reach > SuspendedHalf - 7) return 0;
    if (Math.abs(Reach - HalfMain) < TowerKeepOut) return 0;
    const Length = CableY(X) - O.CableRadius - HangerSeat(X);
    return Length > MinHanger ? Length : 0;
  };

  //  ---- Facts worth printing -----------------------------------------------------------------------------
  let CableRun = 0;
  let Previous = null;
  for (let X = -SuspendedHalf; X <= SuspendedHalf + 1e-6; X += 2) {
    const Point = [X, CableY(X)];
    if (Previous) CableRun += Math.hypot(Point[0] - Previous[0], Point[1] - Previous[1]);
    Previous = Point;
  }
  let Hangers = 0;
  let LongestHanger = 0;
  let ShortestHanger = Infinity;
  for (const X of Stations) {
    const Length = HangerAt(X);
    if (Length > 0) {
      Hangers += 4;                                                     // two ropes × two cable planes
      LongestHanger = Math.max(LongestHanger, Length);
      ShortestHanger = Math.min(ShortestHanger, Length);
    }
  }

  return {
    O,
    HalfMain,
    SuspendedHalf,
    EndX,
    DeckHalf,
    CableHalf,
    TowerX: [-HalfMain, HalfMain],
    AnchorX: [-SuspendedHalf, SuspendedHalf],
    Sag,
    SideSag,
    SaddleY,
    AnchorTopY,
    SaddleRadius,
    SaddleHub,
    SaddleTouch: [Touch1[0], Touch2[0]],
    Rounded,
    Tower,
    PierTopY,
    RoadY,
    SlabTop,
    SlabDepth,
    FloorDepth,
    SlabBottom,
    TopChordY,
    BottomChordY,
    StringerY,
    GirderSoffit,
    CableY,
    HangerAt,
    HangerSeat,
    Stations,
    Panels,
    Sections,
    WalkWidth,
    EdgeStrip,
    CarriageHalf,
    MedianHalf,
    LanesEachWay,
    LaneWidth,
    HasApproach,
    Facts: {
      TotalLength: EndX * 2,
      MainSpan: O.MainSpan,
      SuspendedLength: SuspendedHalf * 2,
      Sag,
      SagRatio: Sag / O.MainSpan,
      TowerAboveWater: SaddleY - O.WaterLevel,
      TowerAboveDeck: O.TowerRise,
      DeckAboveWater: O.DeckHeight - O.WaterLevel,
      CableRun,
      Hangers,
      LongestHanger,
      ShortestHanger: Number.isFinite(ShortestHanger) ? ShortestHanger : 0,
      Panels: Panels.length,
      Sections: Sections.length,
      DeckArea: EndX * 2 * O.DeckWidth,
      SaddleArc: Rounded ? SaddleRadius * TurnAngle : 0,
      SaddleTurn: (TurnAngle * 180) / Math.PI,
      SagClamped,
      RequestedSag: WantSag,
      TowerBatter: Batter,
      BatterForced: Batter > O.TowerBatter + 1e-9,
    },
  };
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Deck surface, kerbs, markings, railings — shared by the suspended spans and the approach viaduct
//------------------------------------------------------------------------------------------------------------------------------------------

function RoadSurface(F, L, A, B) {
  const { DeckHalf } = L;
  const YA = L.RoadY(A);
  const YB = L.RoadY(B);
  const Metres = 8;

  F.Quad(
    'Asphalt',
    [A, YA, -DeckHalf], [B, YB, -DeckHalf], [B, YB, DeckHalf], [A, YA, DeckHalf],
    (B - A) / Metres, (DeckHalf * 2) / Metres, A / Metres, 0,
  );

  //  The slab under it, so the deck has a soffit and a real edge from below or from the side.
  F.Beam('Concrete', [A, YA - L.SlabTop - L.SlabDepth / 2, 0], [B, YB - L.SlabTop - L.SlabDepth / 2, 0],
    DeckHalf * 2, L.SlabDepth);

  //  Fascia plate closing the deck edge.
  for (const Side of [-1, 1]) {
    F.Beam('Steel', [A, YA - 0.42, Side * (DeckHalf + 0.04)], [B, YB - 0.42, Side * (DeckHalf + 0.04)], 0.16, 0.80);
  }
}

function Kerbs(F, L, A, B) {
  const { DeckHalf, WalkWidth, EdgeStrip } = L;
  if (WalkWidth <= 0) return;
  const WalkCentre = DeckHalf - EdgeStrip - WalkWidth / 2;
  for (const Side of [-1, 1]) {
    const Z = Side * WalkCentre;
    F.Beam('Kerb', [A, L.RoadY(A) + 0.11, Z], [B, L.RoadY(B) + 0.11, Z], WalkWidth, 0.22);
    const KerbZ = Side * (DeckHalf - EdgeStrip - WalkWidth);
    F.Beam('Kerb', [A, L.RoadY(A) + 0.13, KerbZ], [B, L.RoadY(B) + 0.13, KerbZ], 0.26, 0.42);
  }
}

function MedianBarrier(F, L, A, B) {
  if (!L.MedianHalf) return;
  const Base = L.MedianHalf * 2;
  F.Beam('Kerb', [A, L.RoadY(A) + 0.18, 0], [B, L.RoadY(B) + 0.18, 0], Base, 0.36);
  F.Beam('Kerb', [A, L.RoadY(A) + 0.60, 0], [B, L.RoadY(B) + 0.60, 0], Base * 0.55, 0.50);
}

/**
 * 📝 Lane dashes sit on a global 12 m rhythm rather than a per-panel one, so a dash never restarts at a
 *    panel joint. The panel only decides which slice of that endless rhythm it is allowed to draw.
 */
function Markings(F, L, A, B) {
  if (!L.O.Markings) return;
  const Lift = 0.014;
  const Y = (X) => L.RoadY(X) + Lift;
  const Strip = (Z, Width, From, To, Key) => {
    if (To - From < 0.05) return;
    F.Quad(Key,
      [From, Y(From), Z - Width / 2], [To, Y(To), Z - Width / 2],
      [To, Y(To), Z + Width / 2], [From, Y(From), Z + Width / 2], 1, 1);
  };

  const Edges = [];
  const Dashed = [];
  if (L.MedianHalf) {
    for (const Side of [-1, 1]) {
      Edges.push(Side * (L.CarriageHalf - 0.25));
      for (let Lane = 1; Lane < L.LanesEachWay; Lane++) {
        Dashed.push(Side * (L.MedianHalf + Lane * L.LaneWidth));
      }
    }
    for (const Side of [-1, 1]) Strip(Side * (L.MedianHalf + 0.12), 0.14, A, B, 'LineWarm');
  } else {
    Edges.push(-(L.CarriageHalf - 0.25), L.CarriageHalf - 0.25);
    for (let Lane = 1; Lane < L.O.Lanes; Lane++) Dashed.push(-L.CarriageHalf + Lane * L.LaneWidth);
  }

  for (const Z of Edges) Strip(Z, 0.16, A, B, 'Line');

  const Pitch = 12;
  const Paint = 3;
  for (const Z of Dashed) {
    let Start = Math.ceil(A / Pitch) * Pitch;
    for (; Start < B; Start += Pitch) Strip(Z, 0.14, Math.max(Start, A), Math.min(Start + Paint, B), 'Line');
  }
}

function Railings(F, L, A, B, Random) {
  if (!L.O.Railings) return;
  const Z = L.DeckHalf - 0.16;
  const Pitch = 3.0;
  const Height = 1.25;
  const Lift = L.WalkWidth > 0 ? 0.22 : 0;

  for (const Side of [-1, 1]) {
    const Plane = Side * Z;
    let Post = Math.ceil(A / Pitch) * Pitch;
    for (; Post < B - 0.01; Post += Pitch) {
      F.Box('Rail', 0.09, Height, 0.11, [Post, L.RoadY(Post) + Lift + Height / 2, Plane]);
    }
    const BaseA = L.RoadY(A) + Lift;
    const BaseB = L.RoadY(B) + Lift;
    for (const Level of [0.42, 0.78]) {
      F.Beam('Rail', [A, BaseA + Level, Plane], [B, BaseB + Level, Plane], 0.055, 0.075);
    }
    F.Rod('Rail', [A, BaseA + Height, Plane], [B, BaseB + Height, Plane], 0.055, 6);
  }

  //  An occasional replaced panel, slightly out of line. Cheap, and it kills the extruded perfection that
  //  gives a generated railing away at a distance.
  if (Random && Random.Chance(0.07)) {
    const Side = Random.Sign();
    const At = Lerp(A, B, Random.Range(0.2, 0.8));
    F.Box('Rail', 0.12, 1.32, 0.14, [At, L.RoadY(At) + Lift + 0.66, Side * Z], [0, 0, Random.Spread(0.07)]);
  }
}

function LampColumn(F, L, X) {
  const Height = 9.2;
  for (const Side of [-1, 1]) {
    const Z = Side * (L.DeckHalf - 1.15);
    const Base = L.RoadY(X) + (L.WalkWidth > 0 ? 0.22 : 0);
    F.Drum('Lamp', 0.17, 0.11, Height, [X, Base, Z], 8);
    const Top = Base + Height;
    const Reach = Side * -2.3;
    F.Rod('Lamp', [X, Top, Z], [X, Top + 0.95, Z + Reach * 0.5], 0.085, 6);
    F.Rod('Lamp', [X, Top + 0.95, Z + Reach * 0.5], [X, Top + 1.1, Z + Reach], 0.085, 6);
    F.Box('Lamp', 0.5, 0.2, 1.0, [X, Top + 1.05, Z + Reach]);
    F.Box('Glass', 0.42, 0.07, 0.86, [X, Top + 0.94, Z + Reach]);
  }
}

function ExpansionJoint(F, L, X) {
  const Y = L.RoadY(X) + 0.02;
  F.Quad('SteelDark',
    [X - 0.32, Y, -L.DeckHalf], [X + 0.32, Y, -L.DeckHalf],
    [X + 0.32, Y, L.DeckHalf], [X - 0.32, Y, L.DeckHalf], 0.6, 6);
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  The stiffening truss
//------------------------------------------------------------------------------------------------------------------------------------------

/**
 * 📝 One bay of the stiffening truss, both sides. The chords run the length of the bay; the web pattern is
 *    whatever style was asked for. Warren alternates a single diagonal each bay, Pratt leans them all the
 *    same way, X puts both in. From underneath, that one branch changes the character of the whole bridge.
 */
function TrussBay(F, L, Panel) {
  if (!L.O.Truss) return;
  const { A, B, Index } = Panel;
  const TopA = L.TopChordY(A);
  const TopB = L.TopChordY(B);
  const BotA = L.BottomChordY(A);
  const BotB = L.BottomChordY(B);

  for (const Side of [-1, 1]) {
    const Z = Side * L.DeckHalf;
    F.Beam('Steel', [A, TopA, Z], [B, TopB, Z], 0.85, L.FloorDepth);
    F.Beam('Steel', [A, BotA, Z], [B, BotB, Z], 0.80, 0.95);

    const Rising = [[A, BotA], [B, TopB]];
    const Falling = [[A, TopA], [B, BotB]];
    const Draw = (Pair) => F.Beam('SteelDark',
      [Pair[0][0], Pair[0][1], Z], [Pair[1][0], Pair[1][1], Z], 0.42, 0.52);

    if (L.O.TrussStyle === 'X') {
      Draw(Rising);
      Draw(Falling);
    } else if (L.O.TrussStyle === 'Pratt') {
      Draw(Rising);
    } else {
      Draw(Index % 2 === 0 ? Rising : Falling);
    }
  }

  //  Lateral bracing in the plane of the bottom chords — the X you see looking straight up at the soffit.
  if (L.O.Bracing) {
    F.Beam('SteelDark', [A, BotA, -L.DeckHalf], [B, BotB, L.DeckHalf], 0.30, 0.34);
    F.Beam('SteelDark', [A, BotA, L.DeckHalf], [B, BotB, -L.DeckHalf], 0.30, 0.34);
  }

  //  Stringers carry the slab between floor beams.
  if (L.O.Stringers) {
    const Lines = 5;
    for (let Line = 0; Line < Lines; Line++) {
      const Z = Lerp(-L.DeckHalf + 1.6, L.DeckHalf - 1.6, Line / (Lines - 1));
      F.Beam('SteelDark', [A, L.StringerY(A), Z], [B, L.StringerY(B), Z], 0.24, 0.50);
    }
  }
}

/** Everything that belongs at a panel point rather than in a bay: verticals, floor beam, cross frame. */
function TrussNode(F, L, X) {
  if (!L.O.Truss) return;
  const Top = L.TopChordY(X);
  const Bottom = L.BottomChordY(X);

  for (const Side of [-1, 1]) {
    F.Box('Steel', 0.50, Top - Bottom, 0.64, [X, (Top + Bottom) / 2, Side * L.DeckHalf]);
  }

  F.Beam('Steel', [X, Bottom, -L.DeckHalf], [X, Bottom, L.DeckHalf], 0.45, 0.95);
  F.Beam('Steel', [X, Top, -L.DeckHalf], [X, Top, L.DeckHalf], 0.42, L.FloorDepth * 0.9);

  //  Cross frame: diagonals from the bottom corners up to the deck beam, leaving a portal under the road.
  if (L.O.Bracing) {
    const Inner = L.DeckHalf * 0.30;
    F.Beam('SteelDark', [X, Bottom, -L.DeckHalf], [X, Top, -Inner], 0.30, 0.34);
    F.Beam('SteelDark', [X, Bottom, L.DeckHalf], [X, Top, Inner], 0.30, 0.34);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Cables, bands and hangers
//------------------------------------------------------------------------------------------------------------------------------------------

/**
 * 📝 The cable is sampled rather than swept along an analytic curve, because its shape changes formula
 *    across the saddle and because the next level has to be able to redraw it bent. Eight-metre samples
 *    leave under 6 mm of chord error on a 1400 m radius of curvature — invisible on a 0.9 m cable — but the
 *    three-metre arc over each saddle would vanish entirely at that spacing, so the sampler refines there.
 */
function CableSamples(L, From, To) {
  const Coarse = 8;
  const Values = new Set();
  const Count = Math.max(2, Math.ceil((To - From) / Coarse));
  for (let Index = 0; Index <= Count; Index++) Values.add(Lerp(From, To, Index / Count));

  for (const Sign of [-1, 1]) {
    const Centre = Sign * L.HalfMain;
    const Reach = (L.SaddleTouch[1] - L.HalfMain) + 6;
    if (Centre + Reach < From || Centre - Reach > To) continue;
    for (let At = Centre - Reach; At <= Centre + Reach; At += 0.5) {
      if (At > From && At < To) Values.add(At);
    }
  }
  return [...Values].sort((First, Second) => First - Second);
}

function CablePiece(F, L, From, To) {
  const Stations = CableSamples(L, From, To);
  for (const Side of [-1, 1]) {
    const Points = Stations.map((X) => [X, L.CableY(X), Side * L.CableHalf]);
    F.Tube('Cable', Points, L.O.CableRadius, 10, 0.75);
  }
}

/** The cast band clamped round the cable at every hanger point, and the pair of ropes hanging off it. */
function HangerSet(F, L, X) {
  const Length = L.HangerAt(X);
  if (!Length) return;
  const CableAt = L.CableY(X);
  const Gap = L.O.HangerPairGap / 2;
  const Seat = L.HangerSeat(X);
  const Radius = L.O.CableRadius;

  for (const Side of [-1, 1]) {
    const Z = Side * L.CableHalf;

    //  Band: a collar a little fatter than the cable, with the bolted ears that actually carry the ropes.
    F.Barrel('Steel', Radius * 1.26, 1.7, [X, CableAt, Z], 'x', 12);
    for (const Ear of [-1, 1]) {
      F.Box('Steel', 1.9, 0.24, 0.30, [X, CableAt - Radius * 0.5, Z + Ear * Radius * 1.28]);
    }

    //  Outrigger bracket carrying the hanger sockets out to the cable plane, so the ropes hang truly
    //  vertical instead of leaning in to reach the truss.
    F.Beam('Steel', [X, Seat - 0.12, Side * L.DeckHalf], [X, Seat - 0.12, Z], 0.42, 0.46);
    F.Beam('SteelDark', [X, Seat - 1.5, Side * (L.DeckHalf - 0.3)], [X, Seat - 0.3, Z], 0.26, 0.30);

    for (const Rope of [-1, 1]) {
      const At = X + Rope * Gap;
      F.Rod('Hanger', [At, CableAt - Radius * 0.85, Z], [At, Seat + 0.05, Z], L.O.HangerRadius, 7);
      F.Box('Steel', 0.30, 0.44, 0.26, [At, Seat - 0.1, Z]);
    }
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Towers
//------------------------------------------------------------------------------------------------------------------------------------------

function TowerLeg(F, L, X, Side) {
  const T = L.Tower;
  const Rise = T.Top - T.Base;
  const Steps = 6;
  const CentreAt = (Fraction) => [X, T.Base + Rise * Fraction, Side * T.CentreZ(Fraction)];

  for (let Step = 0; Step < Steps; Step++) {
    const Low = Step / Steps;
    const High = (Step + 1) / Steps;
    //  A step-back: the segment above starts narrower than the one below finished, and a cornice covers the
    //  ledge. That shadow line every 35 m is the strongest scale cue the tower has.
    const Shrink = Step === 0 ? 0 : 0.6;
    F.Shaft('Steel', CentreAt(Low), CentreAt(High),
      T.WidthAt(Low) - Shrink, T.DepthAt(Low) - Shrink, T.WidthAt(High), T.DepthAt(High));

    if (Step > 0) {
      const Centre = CentreAt(Low);
      F.Shaft('SteelDark',
        [Centre[0], Centre[1] - 0.6, Centre[2]], [Centre[0], Centre[1] + 0.4, Centre[2]],
        T.WidthAt(Low) + 0.75, T.DepthAt(Low) + 0.75, T.WidthAt(Low) + 0.2, T.DepthAt(Low) + 0.2);
    }

    //  Pilasters: shallow vertical ribs, three to a face, following the batter up.
    const LowCentre = CentreAt(Low);
    const HighCentre = CentreAt(High);
    for (let Rib = -1; Rib <= 1; Rib++) {
      for (const Face of [-1, 1]) {
        F.Shaft('SteelDark',
          [LowCentre[0] + T.WidthAt(Low) * 0.3 * Rib, LowCentre[1] + 0.5,
            LowCentre[2] + Face * (T.DepthAt(Low) / 2 + 0.1)],
          [HighCentre[0] + T.WidthAt(High) * 0.3 * Rib, HighCentre[1] - 0.7,
            HighCentre[2] + Face * (T.DepthAt(High) / 2 + 0.1)],
          T.WidthAt(Low) * 0.16, 0.36, T.WidthAt(High) * 0.16, 0.36);
        F.Shaft('SteelDark',
          [LowCentre[0] + Face * (T.WidthAt(Low) / 2 + 0.1), LowCentre[1] + 0.5,
            LowCentre[2] + T.DepthAt(Low) * 0.28 * Rib],
          [HighCentre[0] + Face * (T.WidthAt(High) / 2 + 0.1), HighCentre[1] - 0.7,
            HighCentre[2] + T.DepthAt(High) * 0.28 * Rib],
          0.36, T.DepthAt(Low) * 0.15, 0.36, T.DepthAt(High) * 0.15);
      }
    }
  }

  //  ---- Saddle ---------------------------------------------------------------------------------------
  //  The casting sits where the fillet circle's centre says it must, so the cable rides its crown exactly.
  const HubX = X + Math.sign(X || 1) * T.HubOffset;
  const HubY = T.HubY;
  const Barrel = L.SaddleRadius - L.O.CableRadius;
  const LegTop = [X, T.Top, Side * T.CentreZ(1)];
  const HousingDepth = T.DepthAt(1) + 0.5;

  F.Shaft('Steel', LegTop, [HubX, HubY, Side * L.CableHalf],
    T.WidthAt(1), T.DepthAt(1), Barrel * 2.3, HousingDepth);
  F.Barrel('Steel', Barrel, HousingDepth + 0.4, [HubX, HubY, Side * L.CableHalf], 'z', 20);
  for (const Cheek of [-1, 1]) {
    F.Barrel('SteelDark', Barrel + 0.35, 0.35,
      [HubX, HubY, Side * L.CableHalf + Cheek * (HousingDepth / 2 + 0.3)], 'z', 20);
  }
  F.Box('SteelDark', Barrel * 2.5, 1.1, HousingDepth + 1.1, [HubX, HubY - Barrel * 0.75, Side * L.CableHalf]);

  //  Aircraft warning lights, on the saddle housing where they clear the cable.
  for (const Corner of [-1, 1]) {
    F.Drum('Beacon', 0.42, 0.34, 0.8,
      [HubX + Corner * (Barrel + 0.9), HubY - Barrel * 0.2, Side * L.CableHalf], 8);
  }
}

function Tower(F, L, X) {
  TowerLeg(F, L, X, -1);
  TowerLeg(F, L, X, 1);

  const T = L.Tower;
  const Road = L.RoadY(X);

  //  ---- Portal struts --------------------------------------------------------------------------------
  //  Levels are pinned to the things that constrain them, not to fractions of the height, so the tower
  //  stays correct when the sliders move: one low down, one under the deck, one with real headroom over
  //  the road, the rest spread evenly up to just below the saddle.
  const Levels = [
    T.Base + (T.Top - T.Base) * 0.07,
    Road - L.O.TrussDepth - 4.5,
    Road + 9.5,
  ];
  const Highest = T.Top - 7;
  for (let Extra = 1; Extra <= 3; Extra++) Levels.push(Lerp(Road + 9.5, Highest, Extra / 3));

  const InnerFace = (Y) => {
    const Fraction = T.Fraction(Y);
    return T.CentreZ(Fraction) - T.DepthAt(Fraction) / 2 + 0.35;
  };

  for (let Index = 0; Index < Levels.length; Index++) {
    const Y = Levels[Index];
    const Reach = InnerFace(Y);
    const Deep = Lerp(5.0, 3.0, Index / (Levels.length - 1));
    const Thick = Lerp(5.2, 3.4, Index / (Levels.length - 1));
    F.Beam('Steel', [X, Y, -Reach], [X, Y, Reach], Thick, Deep);

    //  Haunches under each end: a strut that dies flat into a column looks glued on. A strut that stands
    //  over the roadway keeps its gussets outboard of the traffic envelope, so widening the deck pushes
    //  them aside instead of lowering a steel wedge into the outside lane.
    const Overhead = Y > Road;
    const Inner = Overhead ? Math.max(Reach - 5.5, L.CarriageHalf + 1.2) : Reach - 5.5;
    const Drop = Math.min(4.2, Math.max(0, Reach - Inner) * 0.9);
    if (Reach - Inner > 0.8) {
      for (const Side of [-1, 1]) {
        F.Beam('Steel',
          [X, Y - Deep / 2, Side * Inner], [X, Y - Deep / 2 - Drop, Side * Reach],
          Thick * 0.8, 1.0);
      }
    }
  }

  //  ---- X-bracing in the tall openings, skipping the one the deck passes through ----------------------
  for (let Index = 0; Index < Levels.length - 1; Index++) {
    const Low = Levels[Index];
    const High = Levels[Index + 1];
    if (High - Low < 24) continue;
    if (Low < Road + 7 && High > Road - L.O.TrussDepth - 6) continue;
    const LowReach = InnerFace(Low);
    const HighReach = InnerFace(High);
    F.Beam('SteelDark', [X, Low + 2.2, -LowReach], [X, High - 2.2, HighReach], 2.0, 1.9);
    F.Beam('SteelDark', [X, Low + 2.2, LowReach], [X, High - 2.2, -HighReach], 2.0, 1.9);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Piers, anchorages, abutments
//------------------------------------------------------------------------------------------------------------------------------------------

function TowerPier(F, L, X, GroundAt) {
  const Top = L.PierTopY;
  const Spread = L.CableHalf + L.Tower.Batter + 7;
  const Bed = Math.min(L.O.WaterLevel, GroundAt(X, 0)) - 14;

  F.Shaft('Concrete', [X, Bed, 0], [X, Bed + 7, 0], 34, Spread * 2 + 10, 30, Spread * 2 + 5);
  F.Shaft('Concrete', [X, Bed + 7, 0], [X, Top - 2.2, 0], 30, Spread * 2 + 5, 24, Spread * 2);
  F.Shaft('Concrete', [X, Top - 2.2, 0], [X, Top, 0], 26, Spread * 2 + 2.5, 25, Spread * 2 + 1.5);

  //  Fender collar at the waterline, where a ship would actually hit it.
  F.Shaft('Concrete', [X, L.O.WaterLevel - 4, 0], [X, L.O.WaterLevel + 4.5, 0],
    38, Spread * 2 + 13, 36, Spread * 2 + 11);

  //  A plinth under each leg, so the steel does not grow straight out of a flat slab.
  for (const Side of [-1, 1]) {
    const Z = Side * (L.CableHalf + L.Tower.Batter);
    const Pad = L.Tower.WidthAt(0) + 4.2;
    F.Shaft('Concrete', [X, Top, Z], [X, Top + 2.6, Z], Pad, Pad * 0.86, Pad * 0.88, Pad * 0.75);
  }
}

/**
 * 📝 The anchorage is the part everyone forgets, and it is where the whole bridge actually hangs. Two
 *    blocks, one under each cable plane, standing outboard of the roadway so traffic passes between them.
 *    The cable does not simply vanish into the concrete: it runs up onto a splay saddle and FANS into
 *    separate strands that enter the face at different angles. That fan is what makes an anchorage read as
 *    an anchorage rather than as a parked building.
 */
function Anchorage(F, L, X, GroundAt) {
  const Inward = X > 0 ? -1 : 1;
  const Width = 26;
  const AnchorHalf = L.DeckHalf + Width / 2 + 1.2;
  const DeckAt = L.RoadY(X);
  const BlockTop = DeckAt + 6;
  const CableEnd = L.CableY(X);

  //  Nothing may hang over a traffic lane below the structure gauge. The splay pedestal is the one piece
  //  that wants to sit directly under the cable, and the cable plane is only just outboard of the deck
  //  edge, so it gets pushed out until its inner face clears the carriageway and lifted clear of the gauge.
  const Gauge = 5.5;
  const PedestalDepth = 8.0;
  const PedestalInner = L.CarriageHalf + 0.8;
  const PedestalBase = Math.max(BlockTop - 1, DeckAt + Gauge + 0.7);

  for (const Side of [-1, 1]) {
    const Z = Side * AnchorHalf;
    const Ground = Math.min(GroundAt(X, Z), DeckAt - 26);
    const SaddleZ = Side * L.CableHalf;
    const PedestalZ = Side * Math.max(L.CableHalf, PedestalInner + PedestalDepth / 2);

    F.Shaft('Concrete', [X - Inward * 4, Ground - 6, Z], [X - Inward * 4, Ground + 10, Z],
      68, Width + 10, 62, Width + 6);
    F.Shaft('Concrete', [X, Ground + 10, Z], [X, BlockTop - 7, Z], 58, Width + 4, 50, Width);
    F.Shaft('Concrete', [X, BlockTop - 7, Z], [X, BlockTop, Z], 50, Width, 42, Width - 3);

    //  Pedestal under the splay saddle, leaning back against the pull of the cable.
    F.Shaft('Concrete', [X - Inward * 3, PedestalBase, PedestalZ], [X - Inward * 7, CableEnd - 2.6, SaddleZ],
      20, PedestalDepth, 9, Math.min(7.5, PedestalDepth * 0.8));
    F.Barrel('Steel', 2.0, 8.4, [X - Inward * 7, CableEnd - 2.0, SaddleZ], 'z', 14);

    //  Strands fanning out of the splay saddle into the face of the block.
    const Strands = 7;
    for (let Strand = 0; Strand < Strands; Strand++) {
      const Across = (Strand / (Strands - 1) - 0.5) * 2;
      F.Rod('Hanger',
        [X - Inward * 8, CableEnd - 0.5, SaddleZ + Across * 1.4],
        [X - Inward * 27, BlockTop - 9 + Math.abs(Across) * 2.4, SaddleZ + Across * 5.2],
        0.17, 7);
    }

    //  Housing over the splay chamber, and a door, so there is something human-sized on a 60 m block.
    F.Shaft('Concrete', [X - Inward * 21, BlockTop, Z], [X - Inward * 21, BlockTop + 5.5, Z],
      26, Width - 6, 24, Width - 8);
    F.Box('SteelDark', 0.4, 2.4, 1.4, [X - Inward * 33.2, Ground + 11.4, Z - Side * 4]);
  }
}

function ApproachPier(F, L, X, GroundAt) {
  const Soffit = L.GirderSoffit(X);
  const Ground = Math.min(GroundAt(X, 0), Soffit - 6);
  const CapY = Soffit - 1.4;

  F.Beam('Concrete', [X, CapY, -L.DeckHalf + 1.5], [X, CapY, L.DeckHalf - 1.5], 3.2, 2.4);
  for (const Side of [-1, 1]) {
    const Z = Side * (L.DeckHalf - 7.5);
    F.Drum('Concrete', 2.4, 2.0, Math.max(1, CapY - 1.2 - Ground), [X, Ground, Z], 12);
    F.Shaft('Concrete', [X, Ground - 2.5, Z], [X, Ground + 1.4, Z], 7.6, 7.6, 5.6, 5.6);
  }
}

function Abutment(F, L, X, GroundAt) {
  const Inward = X > 0 ? -1 : 1;
  const Soffit = L.GirderSoffit(X);
  const Ground = Math.min(GroundAt(X, 0), Soffit - 5);
  F.Shaft('Concrete', [X - Inward * 6, Ground - 4, 0], [X - Inward * 6, Soffit - 0.6, 0],
    22, L.DeckHalf * 2 + 7, 16, L.DeckHalf * 2 + 4);
  for (const Side of [-1, 1]) {
    const Z = Side * (L.DeckHalf + 1.8);
    F.Shaft('Concrete', [X - Inward * 20, Ground - 3, Z], [X - Inward * 20, Soffit - 1.4, Z],
      32, 1.8, 32, 1.4);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Approach viaduct — plate girders, not a truss
//------------------------------------------------------------------------------------------------------------------------------------------

function GirderBay(F, L, Panel) {
  const { A, B } = Panel;
  const Lines = [-1, 1].flatMap((Side) => [Side * (L.DeckHalf - 3.1), Side * (L.DeckHalf - 10.0)]);
  const WebDepth = 2.4;

  for (const Z of Lines) {
    const TopA = L.SlabBottom(A) - 0.06;
    const TopB = L.SlabBottom(B) - 0.06;
    F.Beam('Steel', [A, TopA, Z], [B, TopB, Z], 0.85, 0.12);
    F.Beam('Steel', [A, TopA - WebDepth / 2, Z], [B, TopB - WebDepth / 2, Z], 0.22, WebDepth);
    F.Beam('Steel', [A, TopA - WebDepth - 0.07, Z], [B, TopB - WebDepth - 0.07, Z], 1.05, 0.14);
    //  Web stiffeners: the vertical ribs that stop a deep thin web from folding.
    for (let At = A + 3; At < B - 0.5; At += 3.5) {
      F.Box('SteelDark', 0.1, WebDepth - 0.1, 0.52, [At, L.SlabBottom(At) - 0.06 - WebDepth / 2, Z]);
    }
  }

  const Sorted = [...Lines].sort((First, Second) => First - Second);
  const Mid = (A + B) / 2;
  const TopMid = L.SlabBottom(Mid) - 0.12;
  for (let Index = 0; Index < Sorted.length - 1; Index++) {
    const Left = Sorted[Index];
    const Right = Sorted[Index + 1];
    F.Beam('SteelDark', [Mid, TopMid, Left], [Mid, TopMid - WebDepth, Right], 0.22, 0.26);
    F.Beam('SteelDark', [Mid, TopMid - WebDepth, Left], [Mid, TopMid, Right], 0.22, 0.26);
    F.Beam('SteelDark', [Mid, TopMid - WebDepth, Left], [Mid, TopMid - WebDepth, Right], 0.24, 0.24);
  }
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Assembly
//------------------------------------------------------------------------------------------------------------------------------------------

/**
 * Build the whole bridge. Returns the root node, the layout it came from, the movable deck sections and a
 * tally of what it cost.
 *
 * `Options.GroundAt(x, z)` lets the terrain tell the piers and anchorages where the ground is; without it
 * everything founds on a flat bed well below the water.
 */
export function BuildBridge(Materials, Options = {}) {
  const Clock = typeof performance !== 'undefined' ? performance : Date;
  const Started = Clock.now();

  const L = Layout(Options);
  const Random = MakeRandom(L.O.Seed);
  const GroundAt = Options.GroundAt || (() => L.O.WaterLevel - 24);

  const Root = new THREE.Group();
  Root.name = 'Bridge';

  //  ---- Movable deck sections ------------------------------------------------------------------------
  const Sections = [];
  const LampEvery = 8;
  let StationIndex = 0;

  for (const Section of L.Sections) {
    const F = new Forge(`Section${Section.Index}`);
    const Suspended = Section.Kind === 'Suspended';

    for (const Panel of Section.Panels) {
      RoadSurface(F, L, Panel.A, Panel.B);
      Kerbs(F, L, Panel.A, Panel.B);
      MedianBarrier(F, L, Panel.A, Panel.B);
      Markings(F, L, Panel.A, Panel.B);
      Railings(F, L, Panel.A, Panel.B, Random);
      if (Suspended) TrussBay(F, L, Panel); else GirderBay(F, L, Panel);
    }

    //  A panel point belongs to the section that starts at it; the very last station is picked up by the
    //  last section, so nothing is drawn twice and nothing is missed.
    const Points = Section.Panels.map((Panel) => Panel.A);
    if (Section.Index === L.Sections.length - 1) Points.push(Section.To);

    for (const X of Points) {
      if (Suspended) {
        TrussNode(F, L, X);
        HangerSet(F, L, X);
      }
      if (L.O.Lights && StationIndex % LampEvery === 0) LampColumn(F, L, X);
      StationIndex += 1;
    }

    if (Suspended) CablePiece(F, L, Section.From, Section.To);

    const Group = F.Build(Materials);
    Recentre(Group, Section.Pivot);
    Group.userData.Section = {
      Index: Section.Index,
      From: Section.From,
      To: Section.To,
      Kind: Section.Kind,
      Pivot: Section.Pivot,
    };
    Root.add(Group);
    Sections.push(Group);
  }

  //  ---- Fixed structure ------------------------------------------------------------------------------
  const Fixed = new Forge('Fixed');
  for (const X of L.TowerX) {
    Tower(Fixed, L, X);
    TowerPier(Fixed, L, X, GroundAt);
    ExpansionJoint(Fixed, L, X);
  }
  for (const X of L.AnchorX) {
    Anchorage(Fixed, L, X, GroundAt);
    ExpansionJoint(Fixed, L, X);
  }
  if (L.HasApproach) {
    for (const Sign of [-1, 1]) {
      const Reach = L.Panels.filter((Panel) => Panel.Kind === 'Approach' && Math.sign(Panel.Mid) === Sign);
      for (let Index = L.O.PierEvery; Index < Reach.length; Index += L.O.PierEvery) {
        ApproachPier(Fixed, L, Reach[Index].A, GroundAt);
      }
      Abutment(Fixed, L, Sign * L.EndX, GroundAt);
    }
  }
  const FixedGroup = Fixed.Build(Materials);
  Root.add(FixedGroup);

  //  ---- Tally ----------------------------------------------------------------------------------------
  let Triangles = 0;
  let Draws = 0;
  Root.traverse((Child) => {
    if (!Child.isMesh) return;
    Draws += 1;
    Triangles += Child.geometry.getAttribute('position').count / 3;
  });
  let Pieces = 0;
  for (const Group of [...Sections, FixedGroup]) Pieces += Group.userData.Pieces || 0;

  return {
    Root,
    Layout: L,
    Sections,
    Fixed: FixedGroup,
    Stats: { ...L.Facts, Triangles, Pieces, Draws, BuildMs: Clock.now() - Started },
  };
}
