#==========================================================================================================================================
#                                                         MECHACOMBAT.PY
#==========================================================================================================================================
# Hard-surface combat mechas authored as parametric SolidArc feature trees with full multi-axis rigs and
# floor-verified motion clips:
#   1. Mk107SiegeStrider      - Reverse-jointed olive/slate assault strider armed with an underslung 150 mm
#                               autocannon, sweeping 18-link curved ammunition feed belt, towering beveled
#                               right wing-shield, left ballistic hex shield, and twin 4-cell missile bays.
#   2. BastionHeavyJuggernaut - Layered chamfered desert-bronze/gunmetal heavy combat mech featuring a sunken
#                               3-tier arrowhead crimson visor helmet, rotating green tri-optic chest sphere,
#                               tight multi-tier winged shoulder pauldrons over colossal rotary drums, and
#                               underslung sliding twin forearm rail blasters.

import math

from Assembly import Part
from Geometry import (Add, Cross, FrameAt, Length, Normalize, PolygonLoop, Scale, SignedArea, Subtract)
from Parts.Common import Lathe
from Parts.Robots import Barrel, BoltRing, Spindle

BearGap = 0.0008    # 0.8 mm flat bearing face separation: < 1.5 mm audit touch tolerance, zero overlap


#------------------------------------------------------------------------------------------------------------------------
#                                                HARD-SURFACE GEOMETRY HELPERS
#------------------------------------------------------------------------------------------------------------------------

def ChamferRectLoop(Width, Depth, Chamfer):
    """Counter-clockwise 8-vertex octagonal armor cross-section with crisp 45-degree beveled corners."""
    HalfW, HalfD = 0.5 * Width, 0.5 * Depth
    Cut = min(Chamfer, 0.42 * min(Width, Depth))
    if Cut <= 1.0e-5:
        return PolygonLoop([(-HalfW, -HalfD), (HalfW, -HalfD), (HalfW, HalfD), (-HalfW, HalfD)])
    return PolygonLoop([
        (-HalfW + Cut, -HalfD),
        (HalfW - Cut, -HalfD),
        (HalfW, -HalfD + Cut),
        (HalfW, HalfD - Cut),
        (HalfW - Cut, HalfD),
        (-HalfW + Cut, HalfD),
        (-HalfW, HalfD - Cut),
        (-HalfW, -HalfD + Cut),
    ])


def ScaleLoopPoints(Points, Ratio):
    """Shrink or expand a 2D polygon cleanly about its centroid so beveled loft stations stay convex."""
    Count = len(Points)
    Cx = sum(P[0] for P in Points) / Count
    Cy = sum(P[1] for P in Points) / Count
    return [(Cx + (P[0] - Cx) * Ratio, Cy + (P[1] - Cy) * Ratio) for P in Points]


def OrientedCarrier(Centre, ForwardHint, NormalAxis):
    """Right-handed local carrier centred in plane with local +z running along NormalAxis."""
    UnitZ = Normalize(NormalAxis)
    Hint = Normalize(ForwardHint)
    if abs(sum(UnitZ[I] * Hint[I] for I in range(3))) > 0.90:
        Hint = (1.0, 0.0, 0.0) if abs(UnitZ[0]) < 0.85 else (0.0, 0.0, 1.0)
    return FrameAt(Centre, UnitZ, Hint)


def ChamferArmorBox(Target, Caption, Material, Centre, Width, Depth, Height, Bevel=0.012,
                    CornerCut=0.014, XHint=(1.0, 0.0, 0.0), ZAxis=(0.0, 0.0, 1.0)):
    """Closed 4-station lofted armor plate with 45-degree chamfered edges on all faces."""
    SafeBevel = min(Bevel, 0.34 * min(Width, Depth, Height))
    OriginPt = Add(Centre, Scale(Normalize(ZAxis), -0.5 * Height))
    Carrier = OrientedCarrier(OriginPt, XHint, ZAxis)
    InnerW = max(0.010, Width - 2.0 * SafeBevel)
    InnerD = max(0.010, Depth - 2.0 * SafeBevel)
    InnerCut = max(0.002, CornerCut - 0.5 * SafeBevel)
    Sections = [
        (ChamferRectLoop(InnerW, InnerD, InnerCut), 0.0),
        (ChamferRectLoop(Width, Depth, CornerCut), SafeBevel),
        (ChamferRectLoop(Width, Depth, CornerCut), Height - SafeBevel),
        (ChamferRectLoop(InnerW, InnerD, InnerCut), Height),
    ]
    return Target.Loft(Caption, Material, Carrier, Sections, ArcSegments=4)


def BeveledPlateLoft(Target, Caption, Material, Origin, ZAxis, XHint, Points, Thickness,
                     Bevel=0.010, FirstRatio=0.92, CrownRatio=0.88):
    """Closed sculpted hard-surface armor plate lofted from a custom 2D contour with beveled crown."""
    Pts = list(Points)
    if SignedArea(Pts) < 0.0:
        Pts.reverse()
    SafeBevel = min(Bevel, 0.35 * Thickness)
    StartInset = ScaleLoopPoints(Pts, FirstRatio)
    CrownInset = ScaleLoopPoints(Pts, CrownRatio)
    CrownShoulder = ScaleLoopPoints(Pts, min(1.0, (1.0 + CrownRatio) * 0.52))
    Carrier = OrientedCarrier(Origin, XHint, ZAxis)
    Sections = [
        (PolygonLoop(StartInset), 0.0),
        (PolygonLoop(Pts), SafeBevel),
        (PolygonLoop(CrownShoulder), Thickness - SafeBevel),
        (PolygonLoop(CrownInset), Thickness),
    ]
    return Target.Loft(Caption, Material, Carrier, Sections, ArcSegments=4)


def ArmorLimb(Target, Caption, Material, Start, End, SizeNear, SizeFar, Hint=None,
              CornerCut=0.016, MidSection=None):
    """Tapered chamfered-octagonal structural beam: Hint defaults to (1,0,0) for steep runs."""
    Run = Subtract(End, Start)
    Span = Length(Run)
    UnitRun = Normalize(Run)
    if Hint is None:
        Hint = (1.0, 0.0, 0.0) if abs(UnitRun[0]) < 0.85 else (0.0, 0.0, 1.0)
    Sections = [
        (ChamferRectLoop(SizeNear[0], SizeNear[1], min(CornerCut, 0.35 * min(SizeNear))), 0.0),
    ]
    if MidSection is not None:
        Frac, Mw, Md = MidSection
        Sections.append((ChamferRectLoop(Mw, Md, min(CornerCut, 0.35 * min(Mw, Md))), Span * Frac))
    Sections.append((ChamferRectLoop(SizeFar[0], SizeFar[1], min(CornerCut, 0.35 * min(SizeFar))), Span))
    return Target.Loft(Caption, Material, OrientedCarrier(Start, Hint, Run), Sections, ArcSegments=4)


def BearingFaceDrum(Target, Caption, BodyMat, TrimMat, PlanePt, OutwardDir, Radius, Width,
                    Bolts=0, Segments=26):
    """Coaxial rotary bearing drum whose mating flat disk ends strictly 0.4 mm short of PlanePt."""
    Unit = Normalize(OutwardDir)
    Mid = Add(PlanePt, Scale(Unit, -(0.5 * BearGap + 0.5 * Width)))
    Barrel(Target, Caption, BodyMat, Mid, Unit, Radius, Width, Segments=Segments)
    if TrimMat and Width > 0.028:
        FlangeW = min(0.022, 0.36 * Width)
        FlangeMid = Add(PlanePt, Scale(Unit, -(0.5 * BearGap + 0.52 * Width)))
        Barrel(Target, '%s.Flange' % Caption, TrimMat, FlangeMid, Unit, Radius * 1.07, FlangeW,
               Segments=Segments)
    if Bolts > 0:
        BoltSpot = Add(PlanePt, Scale(Unit, -(0.5 * BearGap + Width - 0.002)))
        BoltRing(Target, '%s.Bolt' % Caption, 'BrushedSteel', BoltSpot, Scale(Unit, -1.0),
                 Radius * 0.68, Bolts, Head=max(0.0055, Radius * 0.080), Thick=0.0065)


def DamperStrut(Target, Caption, Start, End, BarrelR=0.020, RodR=0.011, SleeveFrac=0.56,
                BodyMat='MechaChassis', RodMat='PolishedChrome'):
    """Two-piece hydraulic shock strut mounted cleanly half-proud of its carrier spine (zero burial)."""
    Run = Subtract(End, Start)
    Span = Length(Run)
    Unit = Normalize(Run)
    SleeveLen = Span * SleeveFrac
    RodStart = Add(Start, Scale(Unit, SleeveLen * 0.72))
    RodLen = Span - SleeveLen * 0.72
    Target.Cylinder('%s.Jacket' % Caption, BodyMat, Spindle(Start, Unit), BarrelR, SleeveLen,
                    Inner=RodR + 0.0022, Segments=16)
    Target.Cylinder('%s.Head' % Caption, 'MechaGunmetal', Spindle(Add(Start, Scale(Unit, -0.010)), Unit),
                    BarrelR * 1.18, 0.024, Segments=16)
    Target.Cylinder('%s.Rod' % Caption, RodMat, Spindle(RodStart, Unit), RodR, RodLen + 0.004, Segments=14)
    Target.Cylinder('%s.Plug' % Caption, BodyMat, Spindle(Add(Start, Scale(Unit, SleeveLen * 0.62)), Unit),
                    BarrelR * 0.96, SleeveLen * 0.14, Segments=14)
    Target.Cylinder('%s.Lug' % Caption, BodyMat, Spindle(Add(End, Scale(Unit, -0.018)), Unit),
                    RodR * 1.48, 0.028, Segments=14)


def CubicBezierPoint(P0, P1, P2, P3, T):
    U = 1.0 - T
    W0, W1, W2, W3 = U * U * U, 3.0 * U * U * T, 3.0 * U * T * T, T * T * T
    return (
        W0 * P0[0] + W1 * P1[0] + W2 * P2[0] + W3 * P3[0],
        W0 * P0[1] + W1 * P1[1] + W2 * P2[1] + W3 * P3[1],
        W0 * P0[2] + W1 * P1[2] + W2 * P2[2] + W3 * P3[2],
    )


def CubicBezierTangent(P0, P1, P2, P3, T):
    U = 1.0 - T
    D0, D1, D2 = Subtract(P1, P0), Subtract(P2, P1), Subtract(P3, P2)
    return Normalize((
        3.0 * (U * U * D0[0] + 2.0 * U * T * D1[0] + T * T * D2[0]),
        3.0 * (U * U * D0[1] + 2.0 * U * T * D1[1] + T * T * D2[1]),
        3.0 * (U * U * D0[2] + 2.0 * U * T * D1[2] + T * T * D2[2]),
    ))


def ArmouredLouverBank(Target, Caption, Material, Origin, StackAxis, WidthAxis, Width, Depth,
                       Count=5, Step=0.028, FinThick=0.008):
    """Bank of cooling slats along StackAxis using a live LinearPattern."""
    UnitS = Normalize(StackAxis)
    UnitW = Normalize(WidthAxis)
    One = Target.Block(Caption, Material, OrientedCarrier(Origin, UnitW, UnitS),
                       Width, Depth, FinThick, Round=0.002)
    return Target.Linear(One, Count, UnitS, Step)


def OpticLensPod(Target, Caption, HousingMat, OpticMat, Origin, AimAxis, LensR, BezelR, Depth=0.026):
    """Proud machined optical bezel ring cradling a glowing convex optical lens."""
    Unit = Normalize(AimAxis)
    Back = Add(Origin, Scale(Unit, -0.40 * Depth))
    Target.Cylinder('%s.Bezel' % Caption, HousingMat, Spindle(Back, Unit), BezelR, Depth * 0.90,
                    Inner=LensR + 0.0010, Segments=18)
    Target.Cylinder('%s.Stub' % Caption, HousingMat, Spindle(Back, Unit), LensR + 0.0012, Depth * 0.55,
                    Segments=16)
    Target.Revolve('%s.Lens' % Caption, OpticMat, Spindle(Add(Back, Scale(Unit, Depth * 0.50)), Unit),
                   Lathe([(0.0, 0.0), (LensR, 0.0), (LensR, Depth * 0.42),
                          (LensR * 0.72, Depth * 0.68), (0.0, Depth * 0.70)]), 18)


def HandGripRig(Target, Caption, GripCentre, GripAxis, PalmNormal, WristCentre,
                ArmMat='MechaOlive', JointMat='MechaChassis'):
    """Articulated mechanical hand clasping a pipe handle cleanly with zero overlap and welded fingertips."""
    UnitG = Normalize(GripAxis)
    UnitP = Normalize(PalmNormal)
    PalmDir = Normalize(Cross(UnitG, UnitP))
    if Length(PalmDir) < 0.1:
        PalmDir = (0.0, 1.0, 0.0)
    ThumbDir = Normalize(Cross(PalmDir, UnitG))
    # Pipe radius <= 0.019; inner finger/palm/tip planes sit >= 0.022 from pipe axis (zero cut!)
    PalmPos = Add(GripCentre, Scale(PalmDir, 0.056))
    ArmorLimb(Target, '%s.WristLink' % Caption, JointMat, WristCentre, PalmPos,
              (0.068, 0.064), (0.080, 0.056), Hint=UnitG, CornerCut=0.010)
    ChamferArmorBox(Target, '%s.Palm' % Caption, ArmMat, PalmPos, 0.112, 0.068, 0.050,
                    Bevel=0.006, CornerCut=0.008, XHint=UnitG, ZAxis=PalmDir)
    GuardCenter = Add(GripCentre, Scale(ThumbDir, 0.048))
    ChamferArmorBox(Target, '%s.KnuckleSpan' % Caption, JointMat,
                    Add(GuardCenter, Scale(PalmDir, 0.022)), 0.104, 0.052, 0.042,
                    Bevel=0.004, CornerCut=0.006, XHint=UnitG, ZAxis=PalmDir)
    for Index, Off in enumerate((-0.036, -0.012, 0.012, 0.036)):
        FingPt = Add(Add(GripCentre, Scale(UnitG, Off)), Scale(ThumbDir, 0.048))
        ChamferArmorBox(Target, '%s.Finger%d' % (Caption, Index + 1), ArmMat, FingPt,
                        0.020, 0.036, 0.048, Bevel=0.003, CornerCut=0.004, XHint=UnitG, ZAxis=PalmDir)
        TipPt = Add(Add(GripCentre, Scale(UnitG, Off)),
                    Add(Scale(PalmDir, -0.036), Scale(ThumbDir, 0.038)))
        ChamferArmorBox(Target, '%s.Tip%d' % (Caption, Index + 1), JointMat, TipPt,
                        0.020, 0.028, 0.032, Bevel=0.003, CornerCut=0.004, XHint=UnitG, ZAxis=PalmDir)
    ThumbPt = Add(Add(GripCentre, Scale(UnitG, 0.046)),
                  Add(Scale(PalmDir, 0.022), Scale(ThumbDir, -0.048)))
    ChamferArmorBox(Target, '%s.Thumb' % Caption, ArmMat, ThumbPt, 0.028, 0.034, 0.050,
                    Bevel=0.004, CornerCut=0.005, XHint=UnitG, ZAxis=PalmDir)


#========================================================================================================================
#                                            1 · MK 107 SIEGE STRIDER (HASF-HF STYLE)
#========================================================================================================================

def ConstructStriderFoot(Target, Side, Sign, FootX, FootY):
    """Wide 3-pad armored digitigrade foot seated strictly flat on z = 0.000, strictly |Y| <= AnkleSplitY."""
    AnkleSplitY = Sign * 0.700
    BearingFaceDrum(Target, '%sFoot.AnkleBoss' % Side, 'MechaChassis', None,
                    (FootX, AnkleSplitY, 0.140), (0.0, Sign, 0.0), 0.056, 0.088)
    ChamferArmorBox(Target, '%sFoot.BootHull' % Side, 'MechaChassis',
                    (FootX - 0.01, FootY, 0.064), 0.24, 0.16, 0.100, Bevel=0.010, CornerCut=0.016)
    ChamferArmorBox(Target, '%sFoot.BootCap' % Side, 'MechaOlive',
                    (FootX + 0.03, FootY, 0.106), 0.19, 0.14, 0.048, Bevel=0.010, CornerCut=0.016)
    for ToeName, Lateral in (('Out', Sign * 0.108), ('In', -Sign * 0.102)):
        Ty = FootY + Lateral
        ChamferArmorBox(Target, '%sFoot.Toe%sSole' % (Side, ToeName), 'MechaChassis',
                        (FootX + 0.18, Ty, 0.020), 0.23, 0.086, 0.040, Bevel=0.005, CornerCut=0.010)
        ChamferArmorBox(Target, '%sFoot.Toe%sPlate' % (Side, ToeName), 'MechaOlive',
                        (FootX + 0.19, Ty, 0.052), 0.18, 0.076, 0.038, Bevel=0.008, CornerCut=0.012)
        ChamferArmorBox(Target, '%sFoot.Toe%sTip' % (Side, ToeName), 'MechaHazard',
                        (FootX + 0.26, Ty, 0.042), 0.048, 0.072, 0.032, Bevel=0.004, CornerCut=0.006)
        ArmorLimb(Target, '%sFoot.Toe%sArm' % (Side, ToeName), 'MechaChassis',
                  (FootX + 0.04, FootY, 0.042), (FootX + 0.11, Ty, 0.038),
                  (0.048, 0.050), (0.044, 0.046), Hint=(0.0, 0.0, 1.0), CornerCut=0.008)
    ChamferArmorBox(Target, '%sFoot.FrontBeak' % Side, 'MechaSlate', (FootX + 0.15, FootY, 0.034),
                    0.16, 0.076, 0.068, Bevel=0.008, CornerCut=0.012)
    ChamferArmorBox(Target, '%sFoot.HeelSole' % Side, 'MechaChassis', (FootX - 0.18, FootY, 0.022),
                    0.18, 0.115, 0.044, Bevel=0.006, CornerCut=0.012)
    ChamferArmorBox(Target, '%sFoot.HeelHood' % Side, 'MechaOlive', (FootX - 0.16, FootY, 0.058),
                    0.12, 0.098, 0.048, Bevel=0.008, CornerCut=0.012)
    Target.Weld('%sFoot.BootHull' % Side, '%sFoot.*' % Side)


def ConstructStriderLeg(Target, Side, Sign, FootY, HipPos, KneePos, HockPos, AnklePos):
    """Monotonic-stepped 4-link reverse-jointed leg with disjoint Y slabs (ZERO overlap across all poses!)."""
    HipSplitY = Sign * 0.440      # Pelvis <= 0.4396; Thigh strictly in [0.4404 .. 0.5796]
    KneeSplitY = Sign * 0.580     # Shin strictly in [0.5804 .. 0.6996]
    HockSplitY = Sign * 0.700     # Hock strictly in [0.7004 .. 0.7896]
    AnkleSplitY = Sign * 0.700    # Boot strictly <= 0.6996 (Z <= 0.18 -> clear of Shin Z >= 0.36!)

    #-- 1. Thigh (strictly |Y| in [0.4404 .. 0.5796], Y = 0.510) ---------------------------------------------
    with Target.On('%sHip' % Side):
        ThighY = Sign * 0.510
        BearingFaceDrum(Target, '%sThigh.HipBearing' % Side, 'MechaSlate', None,
                        (HipPos[0], HipSplitY, HipPos[2]), (0.0, -Sign, 0.0), 0.104, 0.095)
        ArmorLimb(Target, '%sThigh.Beam' % Side, 'MechaChassis',
                  (HipPos[0], ThighY, HipPos[2]), (KneePos[0], ThighY, KneePos[2]),
                  (0.130, 0.060), (0.110, 0.056), CornerCut=0.012)
        ThighMid = (0.5 * (HipPos[0] + KneePos[0]) + 0.032, ThighY, 0.5 * (HipPos[2] + KneePos[2]) + 0.010)
        ThighDir = Subtract((HipPos[0], ThighY, HipPos[2]), (KneePos[0], ThighY, KneePos[2]))
        ChamferArmorBox(Target, '%sThigh.Armor' % Side, 'MechaOlive', ThighMid,
                        0.20, 0.078, 0.34, Bevel=0.014, CornerCut=0.020, ZAxis=ThighDir)
        ChamferArmorBox(Target, '%sThigh.Stripe' % Side, 'MechaHazard',
                        Add(ThighMid, (0.092, 0.0, 0.035)), 0.036, 0.058, 0.13,
                        Bevel=0.005, CornerCut=0.008, ZAxis=ThighDir)
        DamperStrut(Target, '%sThigh.Piston' % Side,
                    (HipPos[0] - 0.102, ThighY, HipPos[2] - 0.05),
                    (KneePos[0] - 0.088, ThighY, KneePos[2] + 0.05),
                    BarrelR=0.017, RodR=0.010)
        BearingFaceDrum(Target, '%sThigh.KneeBearing' % Side, 'MechaSlate', None,
                        (KneePos[0], KneeSplitY, KneePos[2]), (0.0, Sign, 0.0), 0.090, 0.095)
        Target.Weld('%sThigh.HipBearing' % Side, '%sThigh.*' % Side)

    #-- 2. Reverse Upper Shin (strictly |Y| in [0.5804 .. 0.6996], Y = 0.640) --------------------------------
    with Target.On('%sKnee' % Side):
        ShinY = Sign * 0.640
        BearingFaceDrum(Target, '%sShin.KneeBearing' % Side, 'MechaOlive', None,
                        (KneePos[0], KneeSplitY, KneePos[2]), (0.0, -Sign, 0.0), 0.090, 0.085)
        ArmorLimb(Target, '%sShin.Beam' % Side, 'MechaChassis',
                  (KneePos[0], ShinY, KneePos[2]), (HockPos[0], ShinY, HockPos[2]),
                  (0.112, 0.052), (0.088, 0.048), CornerCut=0.010)
        ShinMid = (0.5 * (KneePos[0] + HockPos[0]) + 0.052, ShinY, 0.5 * (KneePos[2] + HockPos[2]) + 0.022)
        ShinDir = Subtract((KneePos[0], ShinY, KneePos[2]), (HockPos[0], ShinY, HockPos[2]))
        ChamferArmorBox(Target, '%sShin.Armor' % Side, 'MechaOlive', ShinMid,
                        0.155, 0.068, 0.34, Bevel=0.010, CornerCut=0.016, ZAxis=ShinDir)
        ChamferArmorBox(Target, '%sShin.KneeCap' % Side, 'MechaSlate',
                        Add((KneePos[0], ShinY, KneePos[2]), (0.095, 0.0, 0.032)),
                        0.120, 0.064, 0.15, Bevel=0.008, CornerCut=0.014, ZAxis=ShinDir)
        DamperStrut(Target, '%sShin.Damper' % Side,
                    (KneePos[0] - 0.092, ShinY, KneePos[2] - 0.04),
                    (HockPos[0] - 0.072, ShinY, HockPos[2] + 0.05),
                    BarrelR=0.017, RodR=0.010)
        BearingFaceDrum(Target, '%sShin.HockBearing' % Side, 'MechaSlate', None,
                        (HockPos[0], HockSplitY, HockPos[2]), (0.0, Sign, 0.0), 0.072, 0.082)
        Target.Weld('%sShin.KneeBearing' % Side, '%sShin.*' % Side)

    #-- 3. Lower Hock (strictly outboard |Y| in [0.7004 .. 0.785], Y = 0.742!) -------------------------------
    with Target.On('%sHock' % Side):
        HockY = Sign * 0.742
        BearingFaceDrum(Target, '%sHock.TopBearing' % Side, 'MechaChassis', None,
                        (HockPos[0], HockSplitY, HockPos[2]), (0.0, -Sign, 0.0), 0.072, 0.064)
        ArmorLimb(Target, '%sHock.Beam' % Side, 'MechaChassis',
                  (HockPos[0], HockY, HockPos[2]), (AnklePos[0], HockY, AnklePos[2]),
                  (0.082, 0.046), (0.068, 0.044), CornerCut=0.010)
        HockMid = (0.5 * (HockPos[0] + AnklePos[0]) + 0.036, HockY, 0.5 * (HockPos[2] + AnklePos[2]) + 0.022)
        HockDir = Subtract(HockPos, AnklePos)
        ChamferArmorBox(Target, '%sHock.Guard' % Side, 'MechaOlive', HockMid, 0.112, 0.058, 0.21,
                        Bevel=0.008, CornerCut=0.012, ZAxis=HockDir)
        ChamferArmorBox(Target, '%sHock.Cap' % Side, 'MechaSlate',
                        (HockPos[0] + 0.036, HockY, HockPos[2] - 0.020), 0.085, 0.056, 0.085,
                        Bevel=0.006, CornerCut=0.010, ZAxis=HockDir)
        DamperStrut(Target, '%sHock.Strut' % Side,
                    (HockPos[0] - 0.064, HockY, HockPos[2] - 0.020),
                    (AnklePos[0] - 0.056, HockY, AnklePos[2] + 0.032),
                    BarrelR=0.014, RodR=0.008)
        BearingFaceDrum(Target, '%sHock.AnkleBearing' % Side, 'MechaSlate', None,
                        (AnklePos[0], AnkleSplitY, AnklePos[2]), (0.0, -Sign, 0.0), 0.056, 0.064)
        Target.Weld('%sHock.TopBearing' % Side, '%sHock.*' % Side)

    with Target.On('%sAnkle' % Side):
        ConstructStriderFoot(Target, Side, Sign, AnklePos[0], FootY)


def ConstructStriderCannon(Target, Aim):
    """MK-107 150 mm Siege Autocannon elevated clear of RightThigh & engineered for full -175 mm recoil travel."""
    Breech = (0.34, -0.68, 1.44)
    Unit = Normalize(Aim)
    RightAxis = Normalize(Cross((0.0, 0.0, 1.0), Unit))
    UpAxis = Normalize(Cross(Unit, RightAxis))

    DrumPivot = Add(Add(Breech, Scale(Unit, 0.46)), Scale(UpAxis, -0.155))
    DrumSplit = Add(DrumPivot, Scale(RightAxis, -0.145))
    SlideRailZ = -0.244     # Strictly clear of BufferBand (-0.204) and RecoilRod (-0.169) across full recoil!

    with Target.On('TorsoPitch'):
        ShoulderAnchor = (0.04, -0.355, 1.78)
        CradleAnchor = Add(Add(Breech, Scale(Unit, 0.32)), Scale(UpAxis, 0.02))
        ArmorLimb(Target, 'Cannon.SlingArm', 'MechaChassis', ShoulderAnchor, CradleAnchor,
                  (0.080, 0.066), (0.076, 0.062), Hint=(1.0, 0.0, 0.0), CornerCut=0.010)
        BearingFaceDrum(Target, 'Cannon.SlingJoint', 'MechaSlate', None,
                        CradleAnchor, Scale(RightAxis, -1.0), 0.070, 0.064)
        RecStart = Breech
        RecEnd = Add(Breech, Scale(Unit, 0.76))
        ArmorLimb(Target, 'Cannon.Receiver', 'MechaSlate', RecStart, RecEnd,
                  (0.20, 0.18), (0.17, 0.16), Hint=UpAxis, CornerCut=0.020, MidSection=(0.55, 0.22, 0.20))
        TopPlate = Add(Add(Breech, Scale(Unit, 0.37)), Scale(UpAxis, 0.114))
        ChamferArmorBox(Target, 'Cannon.TopCowl', 'MechaOlive', TopPlate,
                        0.56, 0.165, 0.064, Bevel=0.008, CornerCut=0.012, XHint=Unit, ZAxis=UpAxis)
        BufStart = Add(Add(Breech, Scale(Unit, 0.12)), Scale(UpAxis, -0.146))
        Target.Cylinder('Cannon.BufferJacket', 'MechaChassis', Spindle(BufStart, Unit),
                        0.048, 0.58, Inner=0.031, Segments=20)
        Target.Cylinder('Cannon.BufferBand', 'MechaHazard', Spindle(Add(BufStart, Scale(Unit, 0.49)), Unit),
                        0.058, 0.060, Inner=0.049, Segments=20)
        CarryOut = Scale(RightAxis, -0.115)
        CarryRear = Add(Add(Add(Breech, Scale(Unit, 0.12)), Scale(UpAxis, 0.220)), CarryOut)
        CarryFront = Add(Add(Add(Breech, Scale(Unit, 0.40)), Scale(UpAxis, 0.255)), CarryOut)
        RightGripPt = Scale(Add(CarryRear, CarryFront), 0.5)
        RightGripAxis = Normalize(Subtract(CarryFront, CarryRear))
        Target.Pipe('Cannon.RearCarryBar', 'MechaGunmetal', [
            Add(Add(Breech, Scale(Unit, 0.12)), Scale(UpAxis, 0.105)),
            CarryRear,
            CarryFront,
            Add(Add(Breech, Scale(Unit, 0.40)), Scale(UpAxis, 0.105)),
        ], 0.018, Segments=14)
        FrontStem = Add(Add(Breech, Scale(Unit, 0.66)), Scale(UpAxis, 0.110))
        FrontCorner = Add(FrontStem, Scale(UpAxis, 0.195))
        LeftGripEnd = Add(FrontCorner, Scale(RightAxis, -0.18))
        LeftGripPt = Scale(Add(FrontCorner, LeftGripEnd), 0.5)
        LeftGripAxis = Normalize(Subtract(LeftGripEnd, FrontCorner))
        Target.Pipe('Cannon.FrontHandleBar', 'MechaChassis', [
            FrontStem,
            FrontCorner,
            LeftGripEnd,
            Add(Add(Breech, Scale(Unit, 0.54)), Scale(UpAxis, 0.095)),
        ], 0.017, Segments=14)
        TargetPos = Add(Add(Breech, Scale(Unit, 0.65)), Scale(UpAxis, 0.200))
        ChamferArmorBox(Target, 'Cannon.Designator', 'MechaOlive', TargetPos, 0.15, 0.078, 0.066,
                        Bevel=0.008, CornerCut=0.010, XHint=Unit, ZAxis=UpAxis)
        OpticLensPod(Target, 'Cannon.Optic', 'MechaChassis', 'OpticGreen',
                     Add(TargetPos, Scale(Unit, 0.080)), Unit, 0.020, 0.028, 0.022)
        BracketPos = Add(Add(Breech, Scale(Unit, 0.38)), Scale(UpAxis, -0.208))
        ChamferArmorBox(Target, 'Cannon.SlideBracket', 'MechaChassis', BracketPos, 0.12, 0.070, 0.064,
                        Bevel=0.004, CornerCut=0.006, XHint=Unit, ZAxis=UpAxis)
        SlideSeat = Add(Add(Breech, Scale(Unit, 0.60)), Scale(UpAxis, SlideRailZ))
        ChamferArmorBox(Target, 'Cannon.SlideTrack', 'BrushedSteel', SlideSeat, 0.52, 0.076, 0.024,
                        Bevel=0.003, CornerCut=0.004, XHint=Unit, ZAxis=UpAxis)
        # Side ammo feed chute dock on Cannon breech cleanly receives AmmoBelt!
        FeedBoot = Add(Add(Breech, Scale(Unit, 0.12)), Scale(RightAxis, -0.115))
        ChamferArmorBox(Target, 'Cannon.FeedBoot', 'MechaChassis', FeedBoot, 0.14, 0.092, 0.095,
                        Bevel=0.008, CornerCut=0.010, XHint=Unit, ZAxis=UpAxis)
        BearingFaceDrum(Target, 'Cannon.MagAxle', 'MechaChassis', None,
                        DrumSplit, Scale(RightAxis, -1.0), 0.088, 0.075)

    Target.Joint('AmmoDrum', DrumSplit, RightAxis, 'TorsoPitch', 'Revolute', (-3600.0, 3600.0),
                 '150 mm rotary magazine feed drum')
    with Target.On('AmmoDrum'):
        DrumCentre = Add(DrumSplit, Scale(RightAxis, -(0.5 * BearGap + 0.060)))
        Barrel(Target, 'AmmoDrum.Shell', 'MechaSlate', DrumCentre, RightAxis, 0.175, 0.120, Segments=26)
        Barrel(Target, 'AmmoDrum.Flange', 'MechaHazard', Add(DrumCentre, Scale(RightAxis, -0.068)),
               RightAxis, 0.090, 0.022, Segments=20)
        BoltRing(Target, 'AmmoDrum.Bolt', 'BrushedSteel', Add(DrumCentre, Scale(RightAxis, -0.078)),
                 Scale(RightAxis, -1.0), 0.068, 6)
        Target.Weld('AmmoDrum.Shell', 'AmmoDrum.*')

    BarrelStart = Add(Breech, Scale(Unit, 0.990))
    Target.Joint('BarrelRecoil', BarrelStart, Unit, 'TorsoPitch', 'Prismatic', (-0.210, 0.015),
                 'hydraulic main barrel recoil travel')
    with Target.On('BarrelRecoil'):
        ShoeSpot = Add(Add(Breech, Scale(Unit, 0.88)), Scale(UpAxis, SlideRailZ + 0.024 + BearGap))
        ChamferArmorBox(Target, 'Barrel.SlideShoe', 'MechaChassis', ShoeSpot, 0.30, 0.084, 0.024,
                        Bevel=0.003, CornerCut=0.004, XHint=Unit, ZAxis=UpAxis)
        ChamferArmorBox(Target, 'Barrel.YokeClamp', 'MechaChassis',
                        Add(Add(BarrelStart, Scale(Unit, 0.04)), Scale(UpAxis, -0.110)),
                        0.125, 0.096, 0.215, Bevel=0.008, CornerCut=0.010, XHint=Unit, ZAxis=UpAxis)
        Target.Cylinder('Barrel.Shroud', 'MechaSlate', Spindle(BarrelStart, Unit), 0.072, 0.42, Segments=24)
        Target.Cylinder('Barrel.OliveCollar', 'MechaOlive', Spindle(Add(BarrelStart, Scale(Unit, 0.12)), Unit),
                        0.084, 0.17, Segments=24)
        Target.Cylinder('Barrel.Stripe', 'MechaHazard', Spindle(Add(BarrelStart, Scale(Unit, 0.29)), Unit),
                        0.080, 0.052, Segments=24)
        Target.Cylinder('Barrel.Tube', 'MechaGunmetal', Spindle(Add(BarrelStart, Scale(Unit, 0.40)), Unit),
                        0.048, 1.38, Segments=22)
        Target.Cylinder('Barrel.BandA', 'MechaHazard',
                        Spindle(Add(BarrelStart, Scale(Unit, 1.48)), Unit), 0.056, 0.048, Segments=22)
        Target.Cylinder('Barrel.BandB', 'MechaMarkWhite',
                        Spindle(Add(BarrelStart, Scale(Unit, 1.54)), Unit), 0.056, 0.036, Segments=22)
        Target.Revolve('Barrel.MuzzleBrake', 'MechaSlate', Spindle(Add(BarrelStart, Scale(Unit, 1.72)), Unit),
                       Lathe([
                           (0.035, 0.000), (0.064, 0.000), (0.082, 0.035), (0.082, 0.095),
                           (0.068, 0.125), (0.090, 0.165), (0.090, 0.210), (0.060, 0.220),
                           (0.035, 0.215),
                       ]), 24)
        RodRear = Add(Add(Breech, Scale(Unit, 0.64)), Scale(UpAxis, -0.146))
        RodFront = Add(BarrelStart, Scale(UpAxis, -0.146))
        Target.Cylinder('Barrel.RecoilRod', 'PolishedChrome', Spindle(RodRear, Unit),
                        0.023, Length(Subtract(RodFront, RodRear)), Segments=16)
        Target.Cylinder('Barrel.RecoilRing', 'MechaGunmetal', Spindle(Add(BarrelStart, Scale(Unit, -0.025)), Unit),
                        0.036, 0.048, Segments=16)
        Target.Weld('Barrel.Tube', 'Barrel.*')

    return Add(FeedBoot, Scale(RightAxis, -0.025)), RightGripPt, RightGripAxis, LeftGripPt, LeftGripAxis


def ConstructStriderAmmoBelt(Target, StartPort, EndPort):
    """18-link curved metallic ammunition feed belt arcing cleanly between Hopper dock and Cannon chute."""
    P0 = StartPort
    P1 = (-0.54, -1.24, 1.54)
    P2 = (-0.02, -1.24, 0.98)
    P3 = EndPort
    SpinePts = [CubicBezierPoint(P0, P1, P2, P3, Step / 26.0) for Step in range(27)]
    Target.Pipe('AmmoBelt.Spine', 'MechaChassis', SpinePts, 0.024, Segments=12)
    LinkCount = 18
    for Index in range(LinkCount):
        T = (Index + 0.5) / LinkCount
        Pos = CubicBezierPoint(P0, P1, P2, P3, T)
        Tan = CubicBezierTangent(P0, P1, P2, P3, T)
        Radial = Normalize(Cross(Tan, (0.0, 1.0, 0.0)))
        if Length(Radial) < 0.1:
            Radial = (0.0, 0.0, 1.0)
        ChamferArmorBox(Target, 'AmmoBelt.Tray%02d' % (Index + 1), 'MechaSlate', Pos,
                        0.175, 0.068, 0.036, Bevel=0.004, CornerCut=0.006, XHint=Tan, ZAxis=Radial)
        CartAxis = Normalize(Cross(Tan, Radial))
        CartCentre = Add(Pos, Scale(Radial, 0.020))
        Barrel(Target, 'AmmoBelt.Shell%02d' % (Index + 1), 'TurnedBrass', CartCentre,
               CartAxis, 0.013, 0.120, Segments=10)


def BuildMk107SiegeStrider():
    """Reverse-jointed olive/slate heavy siege walker with 150 mm autocannon and dual sculpted shields."""
    Kit = Part(
        'Mk107SiegeStrider',
        'MK-107 Siege Strider',
        'Reverse-jointed armored assault strider · 150 mm siege autocannon with 18-link curved feed belt · '
        'towering sculpted right wing-shield and left ballistic hex shield · dual 4-cell chest missile bays · 17 joints',
        'Olive-and-slate reverse-jointed military walker bracing an underslung 150 mm autocannon.')

    StandHeight = Kit.Parameter('Stance.Height', 1.380, 1.240, 1.480, 'hip pivot elevation at combat brace')
    GunAngle = Kit.Parameter('Gun.Yaw', 58.0, 24.0, 74.0, 'cross-body cannon sweep angle in degrees')
    WingAngle = Kit.Parameter('Shield.Flare', 38.0, 24.0, 52.0, 'right wing-shield elevation angle')

    HipZ = StandHeight.Current
    FootY = 0.620
    LeftHipPos = (-0.06, 0.440, HipZ)
    RightHipPos = (-0.06, -0.440, HipZ)
    LeftKneePos = (0.18, 0.580, 0.88)
    RightKneePos = (0.18, -0.580, 0.88)
    LeftHockPos = (-0.24, 0.700, 0.38)
    RightHockPos = (-0.24, -0.700, 0.38)
    LeftAnklePos = (0.02, 0.700, 0.140)
    RightAnklePos = (0.02, -0.700, 0.140)

    WaistSplitZ = HipZ + 0.145
    TorsoPivot = (0.0, 0.0, HipZ + 0.285)
    NeckSplitZ = HipZ + 0.940
    HeadPivot = (0.11, 0.0, NeckSplitZ + 0.098)
    WingSplitX = -0.175
    WingPivot = (WingSplitX, -0.390, HipZ + 0.890)
    LeftShieldSplitZ = HipZ + 0.460
    LeftShieldPivot = (0.34, 0.590, LeftShieldSplitZ)
    HatchSplitZ = HipZ + 0.560

    AimRad = math.radians(GunAngle.Current)
    AimVec = Normalize((math.cos(AimRad), math.sin(AimRad), 0.035))

    #-- Full Kinematic Rig ------------------------------------------------------------------------------------
    Kit.Joint('PelvisLift', (0.0, 0.0, HipZ), (0.0, 0.0, 1.0), None, 'Prismatic', (-0.040, 0.320),
              'vertical suspension crouch and lift')
    for Side, Sign, HPos, KPos, HkPos, APos in (
            ('Left', 1.0, LeftHipPos, LeftKneePos, LeftHockPos, LeftAnklePos),
            ('Right', -1.0, RightHipPos, RightKneePos, RightHockPos, RightAnklePos)):
        Kit.Joint('%sHip' % Side, HPos, (0.0, 1.0, 0.0), 'PelvisLift', 'Revolute', (-55.0, 45.0),
                  '%s hip pitch' % Side.lower())
        Kit.Joint('%sKnee' % Side, KPos, (0.0, 1.0, 0.0), '%sHip' % Side, 'Revolute', (-45.0, 65.0),
                  '%s reverse-knee pitch' % Side.lower())
        Kit.Joint('%sHock' % Side, HkPos, (0.0, 1.0, 0.0), '%sKnee' % Side, 'Revolute', (-65.0, 55.0),
                  '%s hock articulation' % Side.lower())
        Kit.Joint('%sAnkle' % Side, APos, (0.0, 1.0, 0.0), '%sHock' % Side, 'Revolute', (-50.0, 50.0),
                  '%s ankle level pitch' % Side.lower())

    Kit.Joint('WaistYaw', (0.0, 0.0, WaistSplitZ), (0.0, 0.0, 1.0), 'PelvisLift', 'Revolute', (-48.0, 48.0),
              'upper hull turntable azimuth')
    Kit.Joint('TorsoPitch', TorsoPivot, (0.0, 1.0, 0.0), 'WaistYaw', 'Revolute', (-16.0, 20.0),
              'combat hull & gun elevation pitch')
    Kit.Joint('NeckYaw', (0.10, 0.0, NeckSplitZ), (0.0, 0.0, 1.0), 'TorsoPitch', 'Revolute', (-65.0, 65.0),
              'sensor turret pan')
    Kit.Joint('HeadPitch', HeadPivot, (0.0, 1.0, 0.0), 'NeckYaw', 'Revolute', (-28.0, 32.0),
              'sensor turret elevation')
    Kit.Joint('RightWing', WingPivot, (-1.0, 0.0, 0.0), 'TorsoPitch', 'Revolute', (-16.0, 34.0),
              'right wing-shield tactical flare')
    Kit.Joint('LeftShield', LeftShieldPivot, (0.0, 0.0, 1.0), 'TorsoPitch', 'Revolute', (-22.0, 38.0),
              'left forearm ballistic shield angle')
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        Kit.Joint('%sMissileHatch' % Side, (0.375, Sign * 0.365, HatchSplitZ), (0.0, 0.0, Sign),
                  'TorsoPitch', 'Revolute', (-8.0, 88.0), 'chest missile bay cover')
        Kit.Joint('%sMissileRack' % Side, (0.26, Sign * 0.25, HipZ + 0.56), (1.0, 0.0, 0.0),
                  'TorsoPitch', 'Prismatic', (-0.010, 0.095), '4-tube micro-missile tray extend')
        Kit.Joint('%sThruster' % Side, (-0.42, Sign * 0.275, HipZ + 0.78), (0.0, 1.0, 0.0),
                  'TorsoPitch', 'Revolute', (-24.0, 30.0), 'dorsal vernier thruster vectoring')

    #-- Pelvis & Hip Gimbal Yoke ------------------------------------------------------------------------------
    with Kit.On('PelvisLift'):
        ChamferArmorBox(Kit, 'Pelvis.Block', 'MechaSlate', (-0.06, 0.0, HipZ),
                        0.28, 0.74, 0.21, Bevel=0.016, CornerCut=0.024)
        BeveledPlateLoft(Kit, 'Pelvis.Codpiece', 'MechaOlive', (0.06, 0.0, HipZ - 0.13),
                         (0.0, 0.0, 1.0), (1.0, 0.0, 0.0),
                         [(-0.08, -0.14), (0.12, -0.10), (0.12, 0.10), (-0.08, 0.14)],
                         0.20, Bevel=0.014, FirstRatio=0.88, CrownRatio=0.92)
        ChamferArmorBox(Kit, 'Pelvis.Stripe', 'MechaHazard', (0.184, 0.0, HipZ - 0.02),
                        0.022, 0.17, 0.068, Bevel=0.004, CornerCut=0.006)
        ChamferArmorBox(Kit, 'Pelvis.Tail', 'MechaSlate', (-0.21, 0.0, HipZ + 0.02),
                        0.10, 0.34, 0.17, Bevel=0.012, CornerCut=0.018)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Pelvis.HipSide%s' % Side, 'MechaChassis', None,
                            (-0.06, Sign * 0.440, HipZ), (0.0, Sign, 0.0), 0.104, 0.078)
        BearingFaceDrum(Kit, 'Pelvis.WaistRing', 'MechaChassis', None,
                        (0.0, 0.0, WaistSplitZ), (0.0, 0.0, 1.0), 0.180, 0.044)
        Kit.Weld('Pelvis.Block', 'Pelvis.*')

    ConstructStriderLeg(Kit, 'Left', 1.0, FootY, LeftHipPos, LeftKneePos, LeftHockPos, LeftAnklePos)
    ConstructStriderLeg(Kit, 'Right', -1.0, -FootY, RightHipPos, RightKneePos, RightHockPos, RightAnklePos)

    #-- Waist Turntable ---------------------------------------------------------------------------------------
    with Kit.On('WaistYaw'):
        BearingFaceDrum(Kit, 'Waist.Ring', 'MechaSlate', None,
                        (0.0, 0.0, WaistSplitZ), (0.0, 0.0, -1.0), 0.180, 0.046)
        ChamferArmorBox(Kit, 'Waist.SpineBlock', 'MechaChassis', (0.0, 0.0, HipZ + 0.235),
                        0.16, 0.22, 0.088, Bevel=0.008, CornerCut=0.012)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Waist.Pitch%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.145, TorsoPivot[2]), (0.0, Sign, 0.0), 0.086, 0.056)
        Kit.Weld('Waist.Ring', 'Waist.*')

    #-- Torso + Backpack + Cannon + Both Arms -----------------------------------------------------------------
    with Kit.On('TorsoPitch'):
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Torso.WaistBoss%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.145, TorsoPivot[2]), (0.0, -Sign, 0.0), 0.086, 0.048)
            ArmorLimb(Kit, 'Torso.WaistStrut%s' % Side, 'MechaChassis',
                      (0.0, Sign * 0.172, TorsoPivot[2]), (0.0, Sign * 0.172, TorsoPivot[2] + 0.125),
                      (0.11, 0.048), (0.13, 0.056), CornerCut=0.010)
        ArmorLimb(Kit, 'Torso.Hull', 'MechaOlive', (-0.04, 0.0, HipZ + 0.390),
                  (0.02, 0.0, HipZ + 0.90), (0.36, 0.42), (0.44, 0.50), Hint=(1.0, 0.0, 0.0),
                  CornerCut=0.040, MidSection=(0.55, 0.50, 0.54))
        BeveledPlateLoft(Kit, 'Torso.ChestGlacis', 'MechaSlate', (0.18, 0.0, HipZ + 0.42),
                         (1.0, 0.0, 0.28), (0.0, 0.0, 1.0),
                         [(-0.12, -0.17), (0.17, -0.14), (0.17, 0.14), (-0.12, 0.17)],
                         0.11, Bevel=0.014, FirstRatio=0.92, CrownRatio=0.84)
        ChamferArmorBox(Kit, 'Torso.HazardCollar', 'MechaHazard', (0.265, 0.0, HipZ + 0.78),
                        0.056, 0.34, 0.056, Bevel=0.008, CornerCut=0.012)
        ChamferArmorBox(Kit, 'Torso.Pack', 'MechaSlate', (-0.30, 0.0, HipZ + 0.64),
                        0.28, 0.48, 0.42, Bevel=0.020, CornerCut=0.028)
        ChamferArmorBox(Kit, 'Torso.Hopper', 'MechaOlive', (-0.36, -0.14, HipZ + 0.38),
                        0.22, 0.34, 0.28, Bevel=0.016, CornerCut=0.024)
        ChamferArmorBox(Kit, 'Torso.HopperBand', 'MechaHazard', (-0.475, -0.14, HipZ + 0.44),
                        0.026, 0.28, 0.056, Bevel=0.004, CornerCut=0.006)
        ArmouredLouverBank(Kit, 'Torso.RearLouvers', 'MechaChassis', (-0.445, 0.13, HipZ + 0.52),
                           (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.17, 0.04, Count=5, Step=0.042)
        BearingFaceDrum(Kit, 'Torso.NeckCollar', 'MechaChassis', None,
                        (0.10, 0.0, NeckSplitZ), (0.0, 0.0, 1.0), 0.102, 0.042)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            ChamferArmorBox(Kit, 'Torso.Bay%s' % Side, 'MechaChassis', (0.18, Sign * 0.25, HipZ + 0.550),
                            0.14, 0.180, 0.210, Bevel=0.008, CornerCut=0.010)
            ChamferArmorBox(Kit, 'Torso.BaySlide%s' % Side, 'BrushedSteel', (0.255, Sign * 0.25, HipZ + 0.445),
                            0.18, 0.088, 0.016, Bevel=0.002, CornerCut=0.004)
            # Coaxial Z-axis piano hinge pin + bracket arm strictly below HatchSplitZ = HipZ + 0.560!
            BearingFaceDrum(Kit, 'Torso.BayHingePin%s' % Side, 'MechaChassis', None,
                            (0.375, Sign * 0.365, HatchSplitZ), (0.0, 0.0, 1.0), 0.022, 0.095)
            ChamferArmorBox(Kit, 'Torso.BayHingeArm%s' % Side, 'MechaChassis',
                            (0.295, Sign * 0.348, HatchSplitZ - 0.055), 0.175, 0.036, 0.042,
                            Bevel=0.004, CornerCut=0.006)
            BearingFaceDrum(Kit, 'Torso.ThrusterBoss%s' % Side, 'MechaChassis', None,
                            (-0.42, Sign * 0.275, HipZ + 0.78), (0.0, Sign, 0.0), 0.068, 0.060)
        # +1.0 faces +X so WingRoot lives strictly X <= WingSplitX, and WingShield lives strictly X >= WingSplitX!
        BearingFaceDrum(Kit, 'Torso.WingRoot', 'MechaSlate', None,
                        WingPivot, (1.0, 0.0, 0.0), 0.092, 0.080)
        ArmorLimb(Kit, 'Torso.WingRootStrut', 'MechaChassis',
                  (-0.225, -0.22, WingPivot[2]), (-0.225, -0.39, WingPivot[2]),
                  (0.085, 0.095), (0.085, 0.095), Hint=(0.0, 0.0, 1.0), CornerCut=0.012)

    BreechPt, RightGripPt, RightGripAxis, LeftGripPt, LeftGripAxis = ConstructStriderCannon(Kit, AimVec)

    with Kit.On('TorsoPitch'):
        # Outboard shoulder sockets at X = +0.025, Y = ±0.355 clear of WingPivot (-0.175), Hull (±0.27) & Bay!
        RShoulder = (0.025, -0.355, HipZ + 0.750)
        RElbow = (0.06, -0.580, HipZ + 0.32)
        RWrist = Add(RightGripPt, (-0.06, -0.10, 0.04))
        BearingFaceDrum(Kit, 'RightArm.Shoulder', 'MechaOlive', None,
                        (RShoulder[0], -0.22, RShoulder[2]), (0.0, 1.0, 0.0), 0.095, 0.145)
        ArmorLimb(Kit, 'RightArm.Bicep', 'MechaOlive', RShoulder, RElbow,
                  (0.132, 0.118), (0.112, 0.106), CornerCut=0.018)
        BearingFaceDrum(Kit, 'RightArm.Elbow', 'MechaChassis', None,
                        RElbow, (0.0, -1.0, 0.0), 0.082, 0.10)
        ArmorLimb(Kit, 'RightArm.Forearm', 'MechaOlive', RElbow, RWrist,
                  (0.114, 0.104), (0.092, 0.084), CornerCut=0.016)
        ChamferArmorBox(Kit, 'RightArm.Stripe', 'MechaHazard',
                        Scale(Add(RElbow, RWrist), 0.5), 0.062, 0.118, 0.118,
                        Bevel=0.006, CornerCut=0.008, ZAxis=Subtract(RWrist, RElbow))
        HandGripRig(Kit, 'RightArm.Hand', RightGripPt, RightGripAxis, (0.0, -1.0, 0.0),
                    RWrist, 'MechaOlive', 'MechaChassis')

        LShoulder = (0.025, 0.355, HipZ + 0.750)
        LElbow = (0.14, 0.520, HipZ + 0.42)
        LWrist = Add(LeftGripPt, (-0.06, 0.12, -0.01))
        BearingFaceDrum(Kit, 'LeftArm.Shoulder', 'MechaOlive', None,
                        (LShoulder[0], 0.22, LShoulder[2]), (0.0, -1.0, 0.0), 0.095, 0.145)
        ChamferArmorBox(Kit, 'LeftArm.Cuff', 'MechaHazard', Add(LShoulder, (0.02, 0.06, -0.06)),
                        0.145, 0.048, 0.145, Bevel=0.006, CornerCut=0.008)
        ArmorLimb(Kit, 'LeftArm.Bicep', 'MechaOlive', LShoulder, LElbow,
                  (0.132, 0.118), (0.112, 0.106), CornerCut=0.018)
        BearingFaceDrum(Kit, 'LeftArm.Elbow', 'MechaChassis', None,
                        LElbow, (0.0, 1.0, 0.0), 0.082, 0.10)
        ArmorLimb(Kit, 'LeftArm.Forearm', 'MechaOlive', LElbow, LWrist,
                  (0.116, 0.108), (0.094, 0.088), CornerCut=0.016)
        ArmShieldMount = Scale(Add(LElbow, LWrist), 0.50)
        # Hint=(1,0,0) keeps Z thickness slim (±0.015) so ShieldMount ends strictly below LeftShieldSplitZ!
        ArmorLimb(Kit, 'LeftArm.ShieldMount', 'MechaChassis', ArmShieldMount,
                  (LeftShieldPivot[0], LeftShieldPivot[1], LeftShieldSplitZ - 0.022),
                  (0.074, 0.032), (0.074, 0.030), Hint=(1.0, 0.0, 0.0), CornerCut=0.008)
        BearingFaceDrum(Kit, 'LeftArm.ShieldSwivel', 'MechaChassis', None,
                        LeftShieldPivot, (0.0, 0.0, 1.0), 0.074, 0.032)
        HandGripRig(Kit, 'LeftArm.Hand', LeftGripPt, LeftGripAxis, (0.0, 1.0, 0.0),
                    LWrist, 'MechaOlive', 'MechaChassis')

        HopperOutlet = (-0.46, -0.28, HipZ + 0.36)
        FeedInlet = BreechPt
        ConstructStriderAmmoBelt(Kit, HopperOutlet, FeedInlet)
        Kit.Weld('Torso.Hull', 'Torso.*', 'Cannon.*', 'RightArm.*', 'LeftArm.*', 'AmmoBelt.*')

    #-- Left Forearm Sculpted Hex Ballistic Shield ------------------------------------------------------------
    with Kit.On('LeftShield'):
        BearingFaceDrum(Kit, 'BallisticShield.SwivelTop', 'MechaSlate', None,
                        LeftShieldPivot, (0.0, 0.0, -1.0), 0.074, 0.032)
        ShieldCenter = (LeftShieldPivot[0] + 0.02, LeftShieldPivot[1] + 0.145, LeftShieldPivot[2] + 0.065)
        ShieldNormal = Normalize((0.28, 0.96, 0.0))
        # Slim vertical profile at pivot keeps Strut strictly above LeftShieldSplitZ while overlapping SwivelTop!
        ArmorLimb(Kit, 'BallisticShield.Strut', 'MechaChassis',
                  (LeftShieldPivot[0], LeftShieldPivot[1], LeftShieldPivot[2] + 0.024),
                  ShieldCenter, (0.036, 0.082), (0.095, 0.120), Hint=(0.0, 0.0, 1.0), CornerCut=0.010)
        BeveledPlateLoft(Kit, 'BallisticShield.Main', 'MechaSlate',
                         Add(ShieldCenter, Scale(ShieldNormal, -0.044)),
                         ShieldNormal, (0.96, -0.28, 0.0),
                         [(-0.22, -0.46), (0.20, -0.46), (0.28, -0.22), (0.28, 0.32),
                          (0.10, 0.50), (-0.22, 0.44)],
                         0.092, Bevel=0.016, FirstRatio=0.92, CrownRatio=0.88)
        OuterShield = Add(ShieldCenter, Scale(ShieldNormal, 0.045))
        ChamferArmorBox(Kit, 'BallisticShield.OliveUpper', 'MechaOlive',
                        Add(OuterShield, (0.0, 0.0, 0.28)), 0.36, 0.20, 0.024,
                        Bevel=0.005, CornerCut=0.018, XHint=(0.96, -0.28, 0.0), ZAxis=ShieldNormal)
        ChamferArmorBox(Kit, 'BallisticShield.HazardBand', 'MechaHazard',
                        Add(OuterShield, (0.0, 0.0, -0.31)), 0.36, 0.082, 0.020,
                        Bevel=0.004, CornerCut=0.006, XHint=(0.96, -0.28, 0.0), ZAxis=ShieldNormal)
        ChamferArmorBox(Kit, 'BallisticShield.MarkPanel', 'MechaMarkWhite',
                        Add(OuterShield, (0.0, 0.0, 0.02)), 0.26, 0.14, 0.018,
                        Bevel=0.004, CornerCut=0.008, XHint=(0.96, -0.28, 0.0), ZAxis=ShieldNormal)
        ChamferArmorBox(Kit, 'BallisticShield.Viewport', 'SensorGlass',
                        Add(OuterShield, (0.0, 0.0, 0.18)), 0.22, 0.044, 0.022,
                        Bevel=0.003, CornerCut=0.005, XHint=(0.96, -0.28, 0.0), ZAxis=ShieldNormal)
        Kit.Weld('BallisticShield.Main', 'BallisticShield.*')

    #-- Towering Sculpted Trapezoidal Right Shoulder Wing-Shield Pylon ----------------------------------------
    with Kit.On('RightWing'):
        BearingFaceDrum(Kit, 'WingShield.Pivot', 'MechaChassis', None,
                        WingPivot, (-1.0, 0.0, 0.0), 0.092, 0.072)
        WAngle = math.radians(WingAngle.Current)
        WingOut = Normalize((0.12, -math.cos(WAngle), math.sin(WAngle)))
        WingFaceNormal = Normalize(Cross(WingOut, (1.0, 0.0, 0.0)))
        WingAnchor = (WingPivot[0] + 0.058, WingPivot[1], WingPivot[2])
        WingRootCenter = Add(WingAnchor, Scale(WingOut, 0.05))
        ArmorLimb(Kit, 'WingShield.Spar', 'MechaChassis',
                  WingAnchor,
                  Add(WingAnchor, Scale(WingOut, 0.98)),
                  (0.13, 0.074), (0.11, 0.074), Hint=WingFaceNormal, CornerCut=0.012)
        BeveledPlateLoft(Kit, 'WingShield.Canopy', 'MechaOlive',
                         Add(WingRootCenter, Scale(WingFaceNormal, 0.032)),
                         WingFaceNormal, WingOut,
                         [(0.04, -0.23), (1.08, -0.18), (1.14, 0.20), (0.02, 0.23)],
                         0.095, Bevel=0.016, FirstRatio=0.92, CrownRatio=0.88)
        OuterSurf = Add(Add(WingAnchor, Scale(WingOut, 0.56)),
                        Scale(WingFaceNormal, 0.124))
        ChamferArmorBox(Kit, 'WingShield.TopLip', 'MechaSlate',
                        Add(Add(WingAnchor, Scale(WingOut, 1.09)),
                            Scale(WingFaceNormal, 0.080)),
                        0.46, 0.125, 0.15, Bevel=0.010, CornerCut=0.016, XHint=(1.0, 0.0, 0.0), ZAxis=WingOut)
        ChamferArmorBox(Kit, 'WingShield.HazardTrim', 'MechaHazard',
                        Add(OuterSurf, Scale(WingOut, 0.24)), 0.34, 0.085, 0.020,
                        Bevel=0.004, CornerCut=0.006, XHint=WingOut, ZAxis=WingFaceNormal)
        ChamferArmorBox(Kit, 'WingShield.MarkBar', 'MechaMarkWhite',
                        Add(OuterSurf, Scale(WingOut, 0.02)), 0.22, 0.145, 0.018,
                        Bevel=0.004, CornerCut=0.006, XHint=WingOut, ZAxis=WingFaceNormal)
        Kit.Weld('WingShield.Canopy', 'WingShield.*')

    #-- Chest Micro-Missile Bays (Shoe at X=0.255..0.315 clears Bay X<=0.250 and overlaps BaySlide/Plate!) ---
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        with Kit.On('%sMissileRack' % Side):
            ChamferArmorBox(Kit, '%sMissiles.Shoe' % Side, 'MechaChassis',
                            (0.285, Sign * 0.25, HipZ + 0.4738), 0.060, 0.082, 0.040, Bevel=0.002, CornerCut=0.004)
            ChamferArmorBox(Kit, '%sMissiles.Plate' % Side, 'MechaSlate',
                            (0.290, Sign * 0.25, HipZ + 0.56), 0.050, 0.130, 0.158, Bevel=0.005, CornerCut=0.008)
            for RIdx, Dz in enumerate((-0.038, 0.038)):
                for CIdx, Dy in enumerate((-0.034, 0.034)):
                    MPos = (0.305, Sign * 0.25 + Dy, HipZ + 0.56 + Dz)
                    Kit.Cylinder('%sMissiles.Tube%d%d' % (Side, RIdx, CIdx), 'SatinAluminium',
                                 Spindle(MPos, (1.0, 0.0, 0.0)), 0.018, 0.050, Segments=14)
                    Kit.Cylinder('%sMissiles.Cone%d%d' % (Side, RIdx, CIdx), 'OpticCrimson',
                                 Spindle(Add(MPos, (0.048, 0.0, 0.0)), (1.0, 0.0, 0.0)),
                                 0.016, 0.016, Segments=14)
            Kit.Weld('%sMissiles.Plate' % Side, '%sMissiles.*' % Side)

        with Kit.On('%sMissileHatch' % Side):
            BearingFaceDrum(Kit, '%sHatch.HingePin' % Side, 'MechaChassis', None,
                            (0.375, Sign * 0.365, HatchSplitZ), (0.0, 0.0, -1.0), 0.022, 0.095)
            ChamferArmorBox(Kit, '%sHatch.HingeBracket' % Side, 'MechaChassis',
                            (0.392, Sign * 0.348, HatchSplitZ + 0.055), 0.042, 0.054, 0.068,
                            Bevel=0.004, CornerCut=0.005)
            ChamferArmorBox(Kit, '%sHatch.Door' % Side, 'MechaOlive',
                            (0.408, Sign * 0.245, HipZ + 0.56), 0.024, 0.175, 0.195, Bevel=0.005, CornerCut=0.008)
            ChamferArmorBox(Kit, '%sHatch.Stripe' % Side, 'MechaHazard',
                            (0.425, Sign * 0.245, HipZ + 0.62), 0.012, 0.125, 0.032, Bevel=0.002, CornerCut=0.004)
            Kit.Weld('%sHatch.Door' % Side, '%sHatch.*' % Side)

    #-- Dorsal Vectoring Thrusters ----------------------------------------------------------------------------
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        with Kit.On('%sThruster' % Side):
            MountPos = (-0.42, Sign * 0.275, HipZ + 0.78)
            BearingFaceDrum(Kit, '%sThruster.Mount' % Side, 'MechaSlate', None,
                            MountPos, (0.0, -Sign, 0.0), 0.068, 0.055)
            ChamferArmorBox(Kit, '%sThruster.Cowl' % Side, 'MechaOlive',
                            Add(MountPos, (-0.11, Sign * 0.095, 0.04)), 0.21, 0.14, 0.175,
                            Bevel=0.012, CornerCut=0.016)
            BellPos = Add(MountPos, (-0.19, Sign * 0.095, -0.02))
            BellDir = Normalize((-0.82, 0.0, -0.57))
            Kit.Revolve('%sThruster.Nozzle' % Side, 'MechaChassis', Spindle(BellPos, BellDir),
                        Lathe([(0.026, 0.000), (0.054, 0.000), (0.072, 0.110), (0.058, 0.113), (0.026, 0.018)]),
                        20)
            Kit.Cylinder('%sThruster.Glow' % Side, 'OpticAmber', Spindle(BellPos, BellDir),
                         0.032, 0.062, Segments=16)
            Kit.Weld('%sThruster.Mount' % Side, '%sThruster.*' % Side)

    #-- Articulated Neck & Tri-Optic Head ---------------------------------------------------------------------
    with Kit.On('NeckYaw'):
        BearingFaceDrum(Kit, 'Neck.Turntable', 'MechaChassis', None,
                        (0.10, 0.0, NeckSplitZ), (0.0, 0.0, -1.0), 0.102, 0.042)
        ChamferArmorBox(Kit, 'Neck.Stalk', 'MechaChassis', (0.11, 0.0, NeckSplitZ + 0.072),
                        0.10, 0.090, 0.088, Bevel=0.006, CornerCut=0.010)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Neck.HeadAxis%s' % Side, 'MechaSlate', None,
                            (HeadPivot[0], Sign * 0.065, HeadPivot[2]), (0.0, Sign, 0.0),
                            0.050, 0.032)
        Kit.Weld('Neck.Turntable', 'Neck.*')

    with Kit.On('HeadPitch'):
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Head.CheekDrum%s' % Side, 'MechaSlate', None,
                            (HeadPivot[0], Sign * 0.065, HeadPivot[2]), (0.0, -Sign, 0.0),
                            0.050, 0.034)
            ArmorLimb(Kit, 'Head.CheekStrut%s' % Side, 'MechaChassis',
                      (HeadPivot[0], Sign * 0.084, HeadPivot[2]),
                      (HeadPivot[0], Sign * 0.084, HeadPivot[2] + 0.070),
                      (0.064, 0.030), (0.072, 0.040), CornerCut=0.006)
        ChamferArmorBox(Kit, 'Head.Skull', 'MechaOlive', (0.16, 0.0, HeadPivot[2] + 0.145),
                        0.28, 0.34, 0.175, Bevel=0.018, CornerCut=0.024)
        ChamferArmorBox(Kit, 'Head.Cap', 'MechaHazard', (0.15, 0.0, HeadPivot[2] + 0.238),
                        0.21, 0.24, 0.034, Bevel=0.005, CornerCut=0.008)
        ChamferArmorBox(Kit, 'Head.VisorBezel', 'MechaChassis', (0.300, 0.0, HeadPivot[2] + 0.140),
                        0.032, 0.26, 0.115, Bevel=0.005, CornerCut=0.008)
        OpticLensPod(Kit, 'Head.OpticLeft', 'MechaSlate', 'OpticGreen',
                     (0.322, 0.068, HeadPivot[2] + 0.155), (1.0, 0.0, 0.0), 0.024, 0.034, 0.020)
        OpticLensPod(Kit, 'Head.OpticRight', 'MechaSlate', 'OpticGreen',
                     (0.322, -0.068, HeadPivot[2] + 0.155), (1.0, 0.0, 0.0), 0.024, 0.034, 0.020)
        OpticLensPod(Kit, 'Head.OpticCenter', 'MechaSlate', 'OpticGreen',
                     (0.322, 0.000, HeadPivot[2] + 0.106), (1.0, 0.0, 0.0), 0.022, 0.030, 0.020)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            ChamferArmorBox(Kit, 'Head.Ear%s' % Side, 'MechaSlate', (0.14, Sign * 0.186, HeadPivot[2] + 0.14),
                            0.18, 0.038, 0.10, Bevel=0.006, CornerCut=0.010)
        AntPos = (0.06, -0.10, HeadPivot[2] + 0.230)
        Barrel(Kit, 'Head.AntMount', 'MechaChassis', AntPos, (0.0, 0.0, 1.0), 0.024, 0.048, Segments=14)
        Kit.Cylinder('Head.AntWhip', 'MechaChassis', Spindle(AntPos, Normalize((-0.28, -0.08, 0.96))),
                     0.0075, 0.64, Segments=10)
        Kit.Weld('Head.Skull', 'Head.*')

    #-- Motion Clips ------------------------------------------------------------------------------------------
    Scan = Kit.Motion('CombatScan', 8.0, True, 'upper torso sweep, sensor head lock-on and shield brace')
    Scan.Track('WaistYaw', [(0.0, 0.0), (2.0, -24.0), (4.5, 22.0), (6.5, 10.0), (8.0, 0.0)])
    Scan.Track('TorsoPitch', [(0.0, 0.0), (2.0, -4.0), (5.0, 5.0), (8.0, 0.0)])
    Scan.Track('NeckYaw', [(0.0, 0.0), (1.5, -36.0), (4.5, 38.0), (6.5, -12.0), (8.0, 0.0)])
    Scan.Track('HeadPitch', [(0.0, 0.0), (2.0, -10.0), (5.0, 14.0), (8.0, 0.0)])
    Scan.Track('RightWing', [(0.0, 0.0), (2.5, 18.0), (5.5, 6.0), (8.0, 0.0)])
    Scan.Track('LeftShield', [(0.0, 0.0), (2.0, 16.0), (5.0, -8.0), (8.0, 0.0)])
    Scan.Track('LeftThruster', [(0.0, 0.0), (2.5, 14.0), (5.5, -6.0), (8.0, 0.0)])
    Scan.Track('RightThruster', [(0.0, 0.0), (2.5, 14.0), (5.5, -6.0), (8.0, 0.0)])

    Salvo = Kit.Motion('AutocannonSalvo', 6.0, True, 'three-round 150 mm burst with barrel recoil and drum spin')
    Salvo.Track('WaistYaw', [(0.0, 0.0), (1.0, -14.0), (3.5, 14.0), (6.0, 0.0)])
    Salvo.Track('TorsoPitch', [(0.0, 0.0), (1.0, 5.0), (3.5, 6.0), (6.0, 0.0)])
    Salvo.Track('RightWing', [(0.0, 0.0), (0.8, 20.0), (4.8, 18.0), (6.0, 0.0)])
    Salvo.Track('LeftShield', [(0.0, 0.0), (0.8, 24.0), (4.8, 22.0), (6.0, 0.0)])
    Salvo.Track('BarrelRecoil', [
        (0.0, 0.0), (0.95, 0.0), (1.05, -0.175), (1.55, 0.0),
        (2.45, 0.0), (2.55, -0.175), (3.05, 0.0),
        (3.95, 0.0), (4.05, -0.175), (4.65, 0.0), (6.0, 0.0),
    ])
    Salvo.Track('AmmoDrum', [(0.0, 0.0), (6.0, 720.0)], Interpolation='Linear')
    Salvo.Track('LeftThruster', [(0.0, 0.0), (1.05, 22.0), (2.55, 24.0), (4.05, 22.0), (6.0, 0.0)])
    Salvo.Track('RightThruster', [(0.0, 0.0), (1.05, 22.0), (2.55, 24.0), (4.05, 22.0), (6.0, 0.0)])

    Barrage = Kit.Motion('MissileSalvo', 7.0, True, 'chest hatch deployment and dual 4-tube missile slide')
    Barrage.Track('TorsoPitch', [(0.0, 0.0), (1.2, -9.0), (5.4, -9.0), (7.0, 0.0)])
    Barrage.Track('HeadPitch', [(0.0, 0.0), (1.2, 16.0), (5.4, 16.0), (7.0, 0.0)])
    Barrage.Track('LeftMissileHatch', [(0.0, 0.0), (1.2, 78.0), (5.4, 78.0), (7.0, 0.0)])
    Barrage.Track('RightMissileHatch', [(0.0, 0.0), (1.2, 78.0), (5.4, 78.0), (7.0, 0.0)])
    Barrage.Track('LeftMissileRack', [(0.0, 0.0), (0.9, 0.0), (1.7, 0.075), (5.0, 0.075), (5.8, 0.0), (7.0, 0.0)])
    Barrage.Track('RightMissileRack', [(0.0, 0.0), (0.9, 0.0), (1.7, 0.075), (5.0, 0.075), (5.8, 0.0), (7.0, 0.0)])
    Barrage.Track('RightWing', [(0.0, 0.0), (1.4, -10.0), (5.2, -10.0), (7.0, 0.0)])

    Stomp = Kit.Motion('HydraulicStride', 8.0, True,
                       'alternating heavy hydraulic leg lift and upper-hull stabilization')
    Stomp.Track('PelvisLift', [(0.0, 0.0), (0.8, 0.14), (3.2, 0.14), (4.0, 0.0),
                               (4.8, 0.14), (7.2, 0.14), (8.0, 0.0)])
    Stomp.Track('LeftHip', [(0.0, 0.0), (1.0, -24.0), (2.2, -28.0), (3.2, -14.0), (4.0, 0.0), (8.0, 0.0)])
    Stomp.Track('LeftKnee', [(0.0, 0.0), (1.0, 42.0), (2.2, 48.0), (3.2, 24.0), (4.0, 0.0), (8.0, 0.0)])
    Stomp.Track('LeftHock', [(0.0, 0.0), (1.0, -28.0), (2.2, -30.0), (3.2, -16.0), (4.0, 0.0), (8.0, 0.0)])
    Stomp.Track('LeftAnkle', [(0.0, 0.0), (1.0, 10.0), (2.2, 10.0), (3.2, 6.0), (4.0, 0.0), (8.0, 0.0)])
    Stomp.Track('RightHip', [(0.0, 0.0), (4.0, 0.0), (5.0, -24.0), (6.2, -28.0), (7.2, -14.0), (8.0, 0.0)])
    Stomp.Track('RightKnee', [(0.0, 0.0), (4.0, 0.0), (5.0, 42.0), (6.2, 48.0), (7.2, 24.0), (8.0, 0.0)])
    Stomp.Track('RightHock', [(0.0, 0.0), (4.0, 0.0), (5.0, -28.0), (6.2, -30.0), (7.2, -16.0), (8.0, 0.0)])
    Stomp.Track('RightAnkle', [(0.0, 0.0), (4.0, 0.0), (5.0, 10.0), (6.2, 10.0), (7.2, 6.0), (8.0, 0.0)])
    Stomp.Track('WaistYaw', [(0.0, 0.0), (2.0, 14.0), (4.0, 0.0), (6.0, -14.0), (8.0, 0.0)])
    Stomp.Track('NeckYaw', [(0.0, 0.0), (2.0, -14.0), (4.0, 0.0), (6.0, 14.0), (8.0, 0.0)])

    Kit.Note('Monotonic Y-slab legs, proud underslung recoil slide, and 0.8 mm flat rotary bearing clearances.')
    return Kit


#========================================================================================================================
#                                       2 · BASTION HEAVY JUGGERNAUT (COLOSO HARD-SURFACE STYLE)
#========================================================================================================================

def ConstructBastionLeg(Target, Side, Sign, HipPos, KneePos, AnklePos):
    """Muscular chamfered bronze 3-link heavy combat leg separated across strict 0.8 mm Y planes."""
    HipSplitY = Sign * 0.440
    KneeSplitY = Sign * 0.565     # Thigh strictly in [0.4404 .. 0.5646]
    AnkleSplitY = Sign * 0.565    # Boot strictly <= 0.5646; Greave strictly >= 0.5654!

    with Target.On('%sHip' % Side):
        BearingFaceDrum(Target, '%sLegHip.HipBearing' % Side, 'MechaChassis', None,
                        (HipPos[0], HipSplitY, HipPos[2]), (0.0, -Sign, 0.0), 0.130, 0.058)
        ThighY = Sign * 0.502
        ArmorLimb(Target, '%sLegHip.Column' % Side, 'MechaChassis',
                  (HipPos[0], ThighY, HipPos[2]), (KneePos[0], ThighY, KneePos[2]),
                  (0.21, 0.095), (0.18, 0.088), CornerCut=0.018)
        ThighMid = (0.5 * (HipPos[0] + KneePos[0]), ThighY, 0.5 * (HipPos[2] + KneePos[2]))
        ThighAxis = Subtract((HipPos[0], ThighY, HipPos[2]), (KneePos[0], ThighY, KneePos[2]))
        ChamferArmorBox(Target, '%sLegHip.FrontShell' % Side, 'MechaBronze',
                        Add(ThighMid, (0.105, 0.0, 0.01)), 0.22, 0.118, 0.42,
                        Bevel=0.016, CornerCut=0.024, ZAxis=ThighAxis)
        ChamferArmorBox(Target, '%sLegHip.OuterArmor' % Side, 'MechaBronzeDark',
                        Add(ThighMid, (0.01, Sign * 0.036, 0.0)), 0.24, 0.048, 0.36,
                        Bevel=0.010, CornerCut=0.016, ZAxis=ThighAxis)
        ChamferArmorBox(Target, '%sLegHip.RearPlate' % Side, 'MechaBronzeDark',
                        Add(ThighMid, (-0.100, 0.0, 0.0)), 0.12, 0.112, 0.32,
                        Bevel=0.010, CornerCut=0.016, ZAxis=ThighAxis)
        BearingFaceDrum(Target, '%sLegHip.KneeBearing' % Side, 'MechaChassis', None,
                        (KneePos[0], KneeSplitY, KneePos[2]), (0.0, Sign, 0.0), 0.112, 0.062)
        Target.Weld('%sLegHip.HipBearing' % Side, '%sLegHip.*' % Side)

    with Target.On('%sKnee' % Side):
        BearingFaceDrum(Target, '%sGreave.KneeBearing' % Side, 'MechaChassis', None,
                        (KneePos[0], KneeSplitY, KneePos[2]), (0.0, -Sign, 0.0), 0.112, 0.056)
        ShinY = Sign * 0.645
        ArmorLimb(Target, '%sGreave.Spine' % Side, 'MechaChassis',
                  (KneePos[0], ShinY, KneePos[2]), (AnklePos[0], ShinY, AnklePos[2]),
                  (0.19, 0.110), (0.16, 0.100), CornerCut=0.018)
        ShinMid = (0.5 * (KneePos[0] + AnklePos[0]), ShinY, 0.5 * (KneePos[2] + AnklePos[2]))
        ShinDir = Subtract((KneePos[0], ShinY, KneePos[2]), (AnklePos[0], ShinY, AnklePos[2]))
        ChamferArmorBox(Target, '%sGreave.FrontArmor' % Side, 'MechaBronze',
                        Add(ShinMid, (0.115, 0.0, -0.02)), 0.23, 0.160, 0.45,
                        Bevel=0.018, CornerCut=0.028, ZAxis=ShinDir)
        ChamferArmorBox(Target, '%sGreave.KneeShield' % Side, 'MechaBronze',
                        (KneePos[0] + 0.160, ShinY, KneePos[2] + 0.075), 0.15, 0.155, 0.26,
                        Bevel=0.016, CornerCut=0.024)
        ChamferArmorBox(Target, '%sGreave.SideGuard' % Side, 'MechaBronzeDark',
                        Add(ShinMid, (0.0, Sign * 0.076, -0.02)), 0.22, 0.072, 0.40,
                        Bevel=0.010, CornerCut=0.018, ZAxis=ShinDir)
        # RearPiston sits half-proud outside Spine rear edge (-0.092) -> ~40% welded, zero burial!
        DamperStrut(Target, '%sGreave.RearPiston' % Side,
                    (KneePos[0] - 0.090, ShinY, KneePos[2] - 0.06),
                    (AnklePos[0] - 0.086, ShinY, AnklePos[2] + 0.08),
                    BarrelR=0.024, RodR=0.013)
        BearingFaceDrum(Target, '%sGreave.AnkleBearing' % Side, 'MechaChassis', None,
                        (AnklePos[0], AnkleSplitY, AnklePos[2]), (0.0, -Sign, 0.0), 0.082, 0.056)
        Target.Weld('%sGreave.KneeBearing' % Side, '%sGreave.*' % Side)

    with Target.On('%sAnkle' % Side):
        Fx, Fy = AnklePos[0], Sign * 0.495
        BearingFaceDrum(Target, '%sBoot.AnkleBoss' % Side, 'MechaChassis', None,
                        (Fx, AnkleSplitY, AnklePos[2]), (0.0, Sign, 0.0), 0.082, 0.058)
        ChamferArmorBox(Target, '%sBoot.Chassis' % Side, 'MechaChassis', (Fx - 0.01, Fy, 0.072),
                        0.34, 0.135, 0.112, Bevel=0.012, CornerCut=0.020)
        ChamferArmorBox(Target, '%sBoot.Instep' % Side, 'MechaBronzeDark', (Fx + 0.03, Fy, 0.118),
                        0.26, 0.125, 0.056, Bevel=0.012, CornerCut=0.018)
        ChamferArmorBox(Target, '%sBoot.ToeBar' % Side, 'MechaChassis', (Fx + 0.16, Fy, 0.030),
                        0.12, 0.26, 0.058, Bevel=0.006, CornerCut=0.010)
        for ToeTag, Dy, ToeW, ToeD in (('Center', 0.0, 0.24, 0.105),
                                       ('Outer', Sign * 0.115, 0.21, 0.088),
                                       ('Inner', -Sign * 0.115, 0.21, 0.088)):
            ChamferArmorBox(Target, '%sBoot.Toe%sSole' % (Side, ToeTag), 'MechaChassis',
                            (Fx + 0.21, Fy + Dy, 0.028), ToeW, ToeD, 0.056, Bevel=0.006, CornerCut=0.012)
            ChamferArmorBox(Target, '%sBoot.Toe%sPlate' % (Side, ToeTag), 'MechaBronze',
                            (Fx + 0.20, Fy + Dy, 0.072), ToeW * 0.88, ToeD * 0.90, 0.054,
                            Bevel=0.010, CornerCut=0.014)
        ChamferArmorBox(Target, '%sBoot.HeelSole' % Side, 'MechaChassis', (Fx - 0.22, Fy, 0.028),
                        0.18, 0.150, 0.056, Bevel=0.008, CornerCut=0.014)
        ChamferArmorBox(Target, '%sBoot.HeelPlate' % Side, 'MechaBronze', (Fx - 0.20, Fy, 0.078),
                        0.15, 0.140, 0.065, Bevel=0.010, CornerCut=0.014)
        Target.Weld('%sBoot.Chassis' % Side, '%sBoot.*' % Side)


def ConstructBastionArm(Target, Side, Sign, ShPos, ElbPos, WrPos):
    """Coloso layered pauldrons, rotary shoulder drums, heavy gauntlets & underslung twin rail blasters."""
    ShSplitY = Sign * 0.525
    PodSplitX = ShPos[0] - 0.210     # ArmDrum stays strictly X <= -0.2104; OuterPod stays strictly X >= -0.2096!
    ElbSplitY = Sign * 0.720         # Shoulder <= 0.7196; Gauntlet strictly >= 0.7204!

    with Target.On('%sShoulder' % Side):
        BearingFaceDrum(Target, '%sArmDrum.ShBearing' % Side, 'MechaChassis', None,
                        (ShPos[0], ShSplitY, ShPos[2]), (0.0, -Sign, 0.0), 0.200, 0.072)
        Barrel(Target, '%sArmDrum.Rotor' % Side, 'MechaGunmetal',
               (ShPos[0], Sign * 0.630, ShPos[2]), (0.0, 1.0, 0.0), 0.220, 0.115, Segments=26)
        BoltRing(Target, '%sArmDrum.RotorBolt' % Side, 'BrushedSteel',
                 (ShPos[0], Sign * 0.686, ShPos[2]), (0.0, Sign, 0.0), 0.160, 8)
        ChamferArmorBox(Target, '%sArmDrum.PauldronLower' % Side, 'MechaBronzeDark',
                        (ShPos[0] + 0.01, Sign * 0.675, ShPos[2] + 0.19), 0.42, 0.26, 0.26,
                        Bevel=0.020, CornerCut=0.032)
        BeveledPlateLoft(Target, '%sArmDrum.PauldronRoof' % Side, 'MechaBronze',
                         (ShPos[0] + 0.02, Sign * 0.685, ShPos[2] + 0.29),
                         (0.0, -Sign * 0.18, 0.98), (1.0, 0.0, 0.0),
                         [(-0.23, -0.14), (0.25, -0.12), (0.25, 0.12), (-0.23, 0.14)],
                         0.115, Bevel=0.018, FirstRatio=0.94, CrownRatio=0.86)
        ChamferArmorBox(Target, '%sArmDrum.PauldronFront' % Side, 'MechaBronze',
                        (ShPos[0] + 0.19, Sign * 0.690, ShPos[2] + 0.14), 0.13, 0.24, 0.26,
                        Bevel=0.014, CornerCut=0.022)
        ChamferArmorBox(Target, '%sArmDrum.BeaconHousing' % Side, 'MechaChassis',
                        (ShPos[0] + 0.14, Sign * 0.67, ShPos[2] + 0.405), 0.110, 0.068, 0.030,
                        Bevel=0.004, CornerCut=0.006)
        ChamferArmorBox(Target, '%sArmDrum.BeaconLens' % Side, 'OpticCrimson',
                        (ShPos[0] + 0.14, Sign * 0.67, ShPos[2] + 0.422), 0.088, 0.036, 0.014,
                        Bevel=0.002, CornerCut=0.003)
        # Rear-bracket stays strictly behind PodSplitX (-0.255 <= -0.2104) while mating PauldronLower rear!
        ArmorLimb(Target, '%sArmDrum.PodRearStrut' % Side, 'MechaChassis',
                  (ShPos[0] - 0.15, Sign * 0.74, ShPos[2] + 0.20),
                  (PodSplitX - 0.045, Sign * 0.74, ShPos[2] + 0.20),
                  (0.09, 0.09), (0.09, 0.09), Hint=(0.0, 0.0, 1.0), CornerCut=0.012)
        ArmorLimb(Target, '%sArmDrum.PodArm' % Side, 'MechaChassis',
                  (PodSplitX - 0.045, Sign * 0.74, ShPos[2] + 0.20),
                  (PodSplitX - 0.045, Sign * 0.93, ShPos[2] + 0.20),
                  (0.09, 0.09), (0.09, 0.09), Hint=(0.0, 0.0, 1.0), CornerCut=0.012)
        BearingFaceDrum(Target, '%sArmDrum.PodSwivel' % Side, 'MechaChassis', None,
                        (PodSplitX, Sign * 0.93, ShPos[2] + 0.20), (1.0, 0.0, 0.0), 0.095, 0.060)
        ArmY = Sign * 0.635
        ArmorLimb(Target, '%sArmDrum.Humerus' % Side, 'MechaChassis',
                  (ShPos[0], ArmY, ShPos[2]), (ElbPos[0], ArmY, ElbPos[2]),
                  (0.148, 0.092), (0.130, 0.086), CornerCut=0.016)
        BicepMid = (0.5 * (ShPos[0] + ElbPos[0]), ArmY, 0.5 * (ShPos[2] + ElbPos[2]))
        ChamferArmorBox(Target, '%sArmDrum.BicepOuter' % Side, 'MechaBronze',
                        (BicepMid[0] + 0.02, ArmY + Sign * 0.018, BicepMid[2] - 0.02), 0.22, 0.092, 0.26,
                        Bevel=0.014, CornerCut=0.020)
        BearingFaceDrum(Target, '%sArmDrum.ElbowBearing' % Side, 'MechaChassis', None,
                        (ElbPos[0], ElbSplitY, ElbPos[2]), (0.0, Sign, 0.0), 0.094, 0.058)
        Target.Weld('%sArmDrum.ShBearing' % Side, '%sArmDrum.*' % Side)

    #-- Outboard Winged Shoulder Shield Pod (strictly X >= PodSplitX + 0.0004!) -------------------------------
    with Target.On('%sOuterPod' % Side):
        PodOrigin = (PodSplitX, Sign * 0.93, ShPos[2] + 0.20)
        BearingFaceDrum(Target, '%sPod.Hinge' % Side, 'MechaChassis', None,
                        PodOrigin, (-1.0, 0.0, 0.0), 0.095, 0.064)
        PodAngle = (0.0, -Sign * 0.20, 0.98)
        ChamferArmorBox(Target, '%sPod.InnerSlab' % Side, 'MechaBronzeDark',
                        (ShPos[0] + 0.04, Sign * 0.94, ShPos[2] + 0.22), 0.42, 0.14, 0.50,
                        Bevel=0.020, CornerCut=0.032, ZAxis=PodAngle)
        BeveledPlateLoft(Target, '%sPod.OuterWing' % Side, 'MechaBronze',
                         (ShPos[0] + 0.05, Sign * 1.09, ShPos[2] - 0.04),
                         PodAngle, (1.0, 0.0, 0.0),
                         [(-0.23, -0.095), (0.23, -0.085), (0.20, 0.095), (-0.21, 0.105)],
                         0.56, Bevel=0.022, FirstRatio=0.92, CrownRatio=0.86)
        ChamferArmorBox(Target, '%sPod.TopCrest' % Side, 'MechaBronze',
                        (ShPos[0] + 0.04, Sign * 1.03, ShPos[2] + 0.51), 0.34, 0.17, 0.10,
                        Bevel=0.014, CornerCut=0.020, ZAxis=PodAngle)
        ChamferArmorBox(Kit=Target, Caption='%sPod.SlitBeacon' % Side, Material='OpticCrimson',
                        Centre=(ShPos[0] + 0.255, Sign * 1.06, ShPos[2] + 0.34), Width=0.022, Depth=0.088, Height=0.036,
                        Bevel=0.004, CornerCut=0.004) if False else ChamferArmorBox(
                            Target, '%sPod.SlitBeacon' % Side, 'OpticCrimson',
                            (ShPos[0] + 0.255, Sign * 1.06, ShPos[2] + 0.34), 0.022, 0.088, 0.036,
                            Bevel=0.004, CornerCut=0.004)
        Target.Weld('%sPod.InnerSlab' % Side, '%sPod.*' % Side)

    #-- Heavy Gauntlet Forearm --------------------------------------------------------------------------------
    ForeOrigin = (ElbPos[0], ElbSplitY + Sign * 0.105, ElbPos[2])
    ForeEnd = (WrPos[0], ElbSplitY + Sign * 0.105, WrPos[2])
    ForeDir = Normalize(Subtract(ForeEnd, ForeOrigin))
    ForeMid = Scale(Add(ForeOrigin, ForeEnd), 0.5)
    DownArm = Normalize(Cross((0.0, 1.0, 0.0), ForeDir))
    with Target.On('%sElbow' % Side):
        BearingFaceDrum(Target, '%sGauntlet.ElbowBearing' % Side, 'MechaChassis', None,
                        (ElbPos[0], ElbSplitY, ElbPos[2]), (0.0, -Sign, 0.0), 0.094, 0.058)
        ArmorLimb(Target, '%sGauntlet.ElbowLink' % Side, 'MechaChassis',
                  (ElbPos[0], ElbSplitY + Sign * 0.045, ElbPos[2]), ForeOrigin,
                  (0.11, 0.08), (0.12, 0.09), Hint=(0.0, 0.0, 1.0), CornerCut=0.012)
        BeamEnd = Add(ForeEnd, Scale(ForeDir, 0.045))
        ArmorLimb(Target, '%sGauntlet.Beam' % Side, 'MechaChassis', ForeOrigin, BeamEnd,
                  (0.140, 0.100), (0.120, 0.095), CornerCut=0.016)
        ChamferArmorBox(Target, '%sGauntlet.Shell' % Side, 'MechaBronze',
                        Add(ForeMid, Scale(DownArm, -0.020)), 0.155, 0.165, 0.38,
                        Bevel=0.016, CornerCut=0.024, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        ChamferArmorBox(Target, '%sGauntlet.Vambrace' % Side, 'MechaBronzeDark',
                        Add(Add(ForeMid, (0.0, Sign * 0.078, 0.0)), Scale(DownArm, -0.020)),
                        0.072, 0.155, 0.32, Bevel=0.012, CornerCut=0.018, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        RailPos = Add(ForeMid, Scale(DownArm, 0.072))
        ChamferArmorBox(Target, '%sGauntlet.RailTrack' % Side, 'BrushedSteel', RailPos,
                        0.092, 0.036, 0.34, Bevel=0.003, CornerCut=0.005, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        PalmPos = Add(ForeEnd, Scale(ForeDir, 0.068))
        ChamferArmorBox(Target, '%sGauntlet.Palm' % Side, 'MechaChassis', PalmPos,
                        0.105, 0.130, 0.110, Bevel=0.010, CornerCut=0.014, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        for FIdx, FOff in enumerate((-0.036, 0.0, 0.036)):
            ChamferArmorBox(Target, '%sGauntlet.Claw%d' % (Side, FIdx + 1), 'MechaBronze',
                            Add(PalmPos, (0.032, FOff, -0.042)), 0.034, 0.078, 0.044,
                            Bevel=0.005, CornerCut=0.006)
        Target.Weld('%sGauntlet.ElbowBearing' % Side, '%sGauntlet.*' % Side)

    #-- Prismatic Sliding Twin-Barrel Forearm Rail Blaster (Shoe welds directly into Body!) ----------------
    Target.Joint('%sRailBlaster' % Side, ForeEnd, ForeDir, '%sElbow' % Side, 'Prismatic', (-0.010, 0.280),
                 '%s forearm rail cannon deployment' % Side.lower())
    with Target.On('%sRailBlaster' % Side):
        ShoePos = Add(ForeMid, Scale(DownArm, 0.1028))
        ChamferArmorBox(Target, '%sRail.Shoe' % Side, 'MechaChassis', ShoePos,
                        0.096, 0.024, 0.28, Bevel=0.003, CornerCut=0.004, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        BreechPos = Add(ForeMid, Scale(DownArm, 0.155))
        ChamferArmorBox(Target, '%sRail.Body' % Side, 'MechaBronzeDark', BreechPos,
                        0.145, 0.096, 0.38, Bevel=0.012, CornerCut=0.018, XHint=(0.0, 1.0, 0.0), ZAxis=ForeDir)
        for BIdx, BOff in enumerate((-0.036, 0.036)):
            BarStart = Add(BreechPos, Scale(ForeDir, 0.14))
            BarPos = Add(BarStart, (0.0, BOff, 0.0))
            Target.Cylinder('%sRail.Barrel%d' % (Side, BIdx + 1), 'MechaGunmetal',
                            Spindle(BarPos, ForeDir), 0.022, 0.46, Inner=0.011, Segments=16)
            Target.Cylinder('%sRail.Muzzle%d' % (Side, BIdx + 1), 'MechaSlate',
                            Spindle(Add(BarPos, Scale(ForeDir, 0.42)), ForeDir), 0.030, 0.082,
                            Inner=0.011, Segments=16)
        Target.Weld('%sRail.Shoe' % Side, '%sRail.*' % Side)


def BuildBastionHeavyJuggernaut():
    """Ultra-detailed layered beveled bronze/gunmetal heavy combat mech matching the Coloso concept render."""
    Kit = Part(
        'BastionHeavyJuggernaut',
        'Bastion Heavy Juggernaut',
        'Multi-layered chamfered heavy combat mech · sunken 3-tier arrowhead 6-lens crimson visor · '
        'rotating glowing green tri-optic chest sphere · concentric rotary shoulder drums with tight '
        'winged pauldrons · muscular beveled legs · underslung sliding twin forearm rail blasters · 18 joints',
        'Layered chamfered bronze-and-gunmetal heavy mech with glowing green chest optic sphere and multi-lens visor.')

    StandHeight = Kit.Parameter('Stance.Height', 1.440, 1.320, 1.520, 'hip bearing height above ground')
    _Flare = Kit.Parameter('Pauldron.Flare', 14.0, 0.0, 28.0, 'outboard shoulder pod flare angle')

    HipZ = StandHeight.Current
    LeftHipPos = (0.0, 0.440, HipZ)
    RightHipPos = (0.0, -0.440, HipZ)
    LeftKneePos = (0.08, 0.565, 0.84)
    RightKneePos = (0.08, -0.565, 0.84)
    LeftAnklePos = (-0.02, 0.565, 0.155)
    RightAnklePos = (-0.02, -0.565, 0.155)

    WaistSplitZ = HipZ + 0.145
    TorsoPivot = (0.0, 0.0, HipZ + 0.340)
    NeckSplitZ = HipZ + 1.015
    NeckPivot = (0.04, 0.0, NeckSplitZ)
    HeadPivot = (0.04, 0.0, HipZ + 1.132)
    ChestOpticSplitZ = HipZ + 0.525
    ChestOpticPivot = (0.34, 0.0, ChestOpticSplitZ)

    LShPos = (0.0, 0.525, HipZ + 0.88)
    RShPos = (0.0, -0.525, HipZ + 0.88)
    LElbPos = (0.02, 0.720, HipZ + 0.38)
    RElbPos = (0.02, -0.720, HipZ + 0.38)
    LWrPos = (0.46, 0.825, HipZ + 0.24)
    RWrPos = (0.46, -0.825, HipZ + 0.24)

    #-- Full Kinematic Rig ------------------------------------------------------------------------------------
    Kit.Joint('PelvisLift', (0.0, 0.0, HipZ), (0.0, 0.0, 1.0), None, 'Prismatic', (-0.040, 0.300),
              'vertical stride suspension lift')
    for Side, Sign, HPos, KPos, APos in (
            ('Left', 1.0, LeftHipPos, LeftKneePos, LeftAnklePos),
            ('Right', -1.0, RightHipPos, RightKneePos, RightAnklePos)):
        Kit.Joint('%sHip' % Side, HPos, (0.0, 1.0, 0.0), 'PelvisLift', 'Revolute', (-42.0, 38.0),
                  '%s hip pitch' % Side.lower())
        Kit.Joint('%sKnee' % Side, KPos, (0.0, 1.0, 0.0), '%sHip' % Side, 'Revolute', (-10.0, 72.0),
                  '%s knee bend' % Side.lower())
        Kit.Joint('%sAnkle' % Side, APos, (0.0, 1.0, 0.0), '%sKnee' % Side, 'Revolute', (-48.0, 48.0),
                  '%s foot level pitch' % Side.lower())

    Kit.Joint('WaistYaw', (0.0, 0.0, WaistSplitZ), (0.0, 0.0, 1.0), 'PelvisLift', 'Revolute', (-45.0, 45.0),
              'armored spine rotation')
    Kit.Joint('TorsoPitch', TorsoPivot, (0.0, 1.0, 0.0), 'WaistYaw', 'Revolute', (-16.0, 20.0),
              'upper chest forward pitch')
    Kit.Joint('NeckYaw', NeckPivot, (0.0, 0.0, 1.0), 'TorsoPitch', 'Revolute', (-55.0, 55.0),
              'helmet azimuth pan')
    Kit.Joint('HeadPitch', HeadPivot, (0.0, 1.0, 0.0), 'NeckYaw', 'Revolute', (-22.0, 26.0),
              'helmet tilt')
    Kit.Joint('ChestOptic', ChestOpticPivot, (0.0, 0.0, 1.0), 'TorsoPitch', 'Revolute', (-28.0, 28.0),
              'rotating sternum tri-optic sphere pod')

    for Side, Sign, ShPos, ElbPos in (('Left', 1.0, LShPos, LElbPos), ('Right', -1.0, RShPos, RElbPos)):
        Kit.Joint('%sShoulder' % Side, ShPos, (0.0, 1.0, 0.0), 'TorsoPitch', 'Revolute', (-58.0, 36.0),
                  '%s shoulder elevation' % Side.lower())
        Kit.Joint('%sOuterPod' % Side, (ShPos[0] - 0.210, Sign * 0.93, ShPos[2] + 0.20), (1.0, 0.0, 0.0),
                  '%sShoulder' % Side, 'Revolute', (-26.0, 26.0), '%s outer shoulder shield flare' % Side.lower())
        Kit.Joint('%sElbow' % Side, ElbPos, (0.0, 1.0, 0.0), '%sShoulder' % Side, 'Revolute', (-65.0, 22.0),
                  '%s gauntlet elbow bend' % Side.lower())
        Kit.Joint('%sThruster' % Side, (-0.42, Sign * 0.285, HipZ + 0.86), (0.0, 1.0, 0.0),
                  'TorsoPitch', 'Revolute', (-22.0, 28.0), 'rear thruster pod vector')

    #-- Pelvis & 5-Piece Chamfered Waist Armor Skirt ----------------------------------------------------------
    with Kit.On('PelvisLift'):
        ChamferArmorBox(Kit, 'Pelvis.Hull', 'MechaChassis', (0.0, 0.0, HipZ + 0.01),
                        0.40, 0.72, 0.22, Bevel=0.016, CornerCut=0.026)
        ChamferArmorBox(Kit, 'Pelvis.Codpiece', 'MechaBronze', (0.21, 0.0, HipZ - 0.04),
                        0.16, 0.24, 0.30, Bevel=0.018, CornerCut=0.026)
        ChamferArmorBox(Kit, 'Pelvis.BeltCrest', 'MechaBronzeDark', (0.26, 0.0, HipZ + 0.05),
                        0.095, 0.19, 0.11, Bevel=0.010, CornerCut=0.014)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            ChamferArmorBox(Kit, 'Pelvis.FrontSkirt%s' % Side, 'MechaBronze',
                            (0.21, Sign * 0.26, HipZ - 0.07), 0.12, 0.22, 0.26,
                            Bevel=0.016, CornerCut=0.022, ZAxis=(-0.22, 0.0, 0.98))
            ChamferArmorBox(Kit, 'Pelvis.SideSkirt%s' % Side, 'MechaBronzeDark',
                            (0.0, Sign * 0.35, HipZ + 0.10), 0.34, 0.075, 0.16,
                            Bevel=0.012, CornerCut=0.018)
            BearingFaceDrum(Kit, 'Pelvis.HipSocket%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.440, HipZ), (0.0, Sign, 0.0), 0.130, 0.088)
        BearingFaceDrum(Kit, 'Pelvis.WaistTurntable', 'MechaChassis', None,
                        (0.0, 0.0, WaistSplitZ), (0.0, 0.0, 1.0), 0.215, 0.042)
        Kit.Weld('Pelvis.Hull', 'Pelvis.*')

    ConstructBastionLeg(Kit, 'Left', 1.0, LeftHipPos, LeftKneePos, LeftAnklePos)
    ConstructBastionLeg(Kit, 'Right', -1.0, RightHipPos, RightKneePos, RightAnklePos)

    #-- Segmented Spine Abdomen -------------------------------------------------------------------------------
    with Kit.On('WaistYaw'):
        BearingFaceDrum(Kit, 'Abdomen.WaistRing', 'MechaChassis', None,
                        (0.0, 0.0, WaistSplitZ), (0.0, 0.0, -1.0), 0.215, 0.044)
        ChamferArmorBox(Kit, 'Abdomen.SpineLower', 'MechaChassis', (0.01, 0.0, HipZ + 0.220),
                        0.32, 0.28, 0.082, Bevel=0.010, CornerCut=0.016)
        ChamferArmorBox(Kit, 'Abdomen.SpineUpper', 'MechaBronzeDark', (0.01, 0.0, HipZ + 0.295),
                        0.30, 0.24, 0.068, Bevel=0.010, CornerCut=0.016)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Abdomen.TorsoBearing%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.165, TorsoPivot[2]), (0.0, Sign, 0.0), 0.110, 0.052)
        Kit.Weld('Abdomen.WaistRing', 'Abdomen.*')

    #-- Sculpted Forward-Thrust Chest Carapace & Open Pocket for Tri-Optic Sphere -----------------------------
    with Kit.On('TorsoPitch'):
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Chest.SpineBoss%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.165, TorsoPivot[2]), (0.0, -Sign, 0.0), 0.110, 0.052)
            ArmorLimb(Kit, 'Chest.SpineStrut%s' % Side, 'MechaChassis',
                      (0.0, Sign * 0.195, TorsoPivot[2]), (0.0, Sign * 0.195, TorsoPivot[2] + 0.140),
                      (0.12, 0.050), (0.14, 0.062), CornerCut=0.012)
        ChamferArmorBox(Kit, 'Chest.Chassis', 'MechaChassis', (-0.06, 0.0, HipZ + 0.74),
                        0.42, 0.80, 0.54, Bevel=0.022, CornerCut=0.036)
        BeveledPlateLoft(Kit, 'Chest.Breastplate', 'MechaBronze', (0.20, 0.0, HipZ + 0.40),
                         (0.24, 0.0, 0.97), (1.0, 0.0, 0.0),
                         [(-0.12, -0.26), (0.15, -0.22), (0.15, 0.22), (-0.12, 0.26)],
                         0.105, Bevel=0.016, FirstRatio=0.92, CrownRatio=0.88)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            ChamferArmorBox(Kit, 'Chest.Pectoral%s' % Side, 'MechaBronze',
                            (0.16, Sign * 0.315, HipZ + 0.74), 0.44, 0.27, 0.50,
                            Bevel=0.022, CornerCut=0.034)
            BeveledPlateLoft(Kit, 'Chest.CollarTower%s' % Side, 'MechaBronze',
                             (0.06, Sign * 0.31, HipZ + 0.96), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0),
                             [(-0.22, -0.14), (0.20, -0.13), (0.20, 0.13), (-0.22, 0.14)],
                             0.15, Bevel=0.016, FirstRatio=0.94, CrownRatio=0.86)
            OpticLensPod(Kit, 'Chest.MicroCam%s' % Side, 'MechaChassis', 'OpticGreen',
                         (0.376, Sign * 0.23, HipZ + 0.91), (1.0, 0.0, 0.0), 0.018, 0.026, 0.038)
            BearingFaceDrum(Kit, 'Chest.ShoulderMount%s' % Side, 'MechaChassis', None,
                            (0.0, Sign * 0.525, HipZ + 0.88), (0.0, Sign, 0.0), 0.200, 0.125)
            BearingFaceDrum(Kit, 'Chest.ThrusterMount%s' % Side, 'MechaChassis', None,
                            (-0.42, Sign * 0.285, HipZ + 0.86), (0.0, Sign, 0.0), 0.088, 0.095)
        Barrel(Kit, 'Chest.SphereBay', 'MechaChassis', (0.22, 0.0, ChestOpticSplitZ + 0.145),
               (1.0, 0.0, 0.0), 0.195, 0.12, Bore=0.165, Segments=26)
        ChamferArmorBox(Kit, 'Chest.OpticHood', 'MechaBronze', (0.31, 0.0, ChestOpticSplitZ + 0.34),
                        0.26, 0.24, 0.088, Bevel=0.012, CornerCut=0.018)
        ChamferArmorBox(Kit, 'Chest.OpticHoodSlit', 'OpticCrimson', (0.44, 0.0, ChestOpticSplitZ + 0.34),
                        0.022, 0.11, 0.024, Bevel=0.003, CornerCut=0.004)
        BearingFaceDrum(Kit, 'Chest.SphereSeat', 'MechaChassis', None,
                        ChestOpticPivot, (0.0, 0.0, 1.0), 0.072, 0.042)
        BearingFaceDrum(Kit, 'Chest.NeckRing', 'MechaChassis', None,
                        (NeckPivot[0], 0.0, NeckSplitZ), (0.0, 0.0, 1.0), 0.120, 0.044)
        ChamferArmorBox(Kit, 'Chest.Backpack', 'MechaBronzeDark', (-0.31, 0.0, HipZ + 0.72),
                        0.26, 0.55, 0.52, Bevel=0.020, CornerCut=0.030)
        ArmouredLouverBank(Kit, 'Chest.BackVents', 'MechaChassis', (-0.445, 0.0, HipZ + 0.62),
                           (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.34, 0.04, Count=6, Step=0.044)
        Kit.Weld('Chest.Chassis', 'Chest.*')

    #-- Rotating Glowing Green Tri-Optic Chest Sphere Pod -----------------------------------------------------
    with Kit.On('ChestOptic'):
        BearingFaceDrum(Kit, 'OpticPod.SeatPin', 'MechaChassis', None,
                        ChestOpticPivot, (0.0, 0.0, -1.0), 0.072, 0.042)
        SphereMidZ = ChestOpticSplitZ + 0.145
        Kit.Revolve('OpticPod.Sphere', 'MechaBronzeDark',
                    Spindle((ChestOpticPivot[0], 0.0, ChestOpticSplitZ + 0.005), (0.0, 0.0, 1.0)),
                    Lathe([(0.0, 0.0)] + [(0.140 * math.sin(math.pi * S / 16.0),
                                            0.140 * (1.0 - math.cos(math.pi * S / 16.0)))
                                           for S in range(1, 17)]), 28)
        OpticLensPod(Kit, 'OpticPod.RightRing', 'MechaChassis', 'OpticGreen',
                     (ChestOpticPivot[0] + 0.132, -0.056, SphereMidZ - 0.015), (0.94, -0.34, -0.04),
                     0.036, 0.046, 0.026)
        OpticLensPod(Kit, 'OpticPod.LeftUpper', 'MechaChassis', 'OpticGreen',
                     (ChestOpticPivot[0] + 0.128, 0.050, SphereMidZ + 0.040), (0.92, 0.34, 0.18),
                     0.026, 0.035, 0.024)
        OpticLensPod(Kit, 'OpticPod.LeftLower', 'MechaChassis', 'OpticGreen',
                     (ChestOpticPivot[0] + 0.128, 0.046, SphereMidZ - 0.044), (0.92, 0.34, -0.18),
                     0.026, 0.035, 0.024)
        Kit.Weld('OpticPod.Sphere', 'OpticPod.*')

    #-- Low-Slung 3-Tier Arrowhead Visor Helmet ---------------------------------------------------------------
    with Kit.On('NeckYaw'):
        BearingFaceDrum(Kit, 'Neck.Column', 'MechaChassis', None,
                        (NeckPivot[0], 0.0, NeckSplitZ), (0.0, 0.0, -1.0), 0.118, 0.040)
        ChamferArmorBox(Kit, 'Neck.Post', 'MechaChassis', (NeckPivot[0], 0.0, NeckSplitZ + 0.082),
                        0.11, 0.090, 0.105, Bevel=0.008, CornerCut=0.012)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Neck.HeadAxle%s' % Side, 'MechaChassis', None,
                            (HeadPivot[0], Sign * 0.068, HeadPivot[2]), (0.0, Sign, 0.0), 0.056, 0.038)
        Kit.Weld('Neck.Column', 'Neck.*')

    with Kit.On('HeadPitch'):
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            BearingFaceDrum(Kit, 'Helmet.CheekAxle%s' % Side, 'MechaChassis', None,
                            (HeadPivot[0], Sign * 0.068, HeadPivot[2]), (0.0, -Sign, 0.0), 0.056, 0.038)
            ArmorLimb(Kit, 'Helmet.CheekStrut%s' % Side, 'MechaChassis',
                      (HeadPivot[0], Sign * 0.088, HeadPivot[2]),
                      (HeadPivot[0], Sign * 0.088, HeadPivot[2] + 0.075),
                      (0.070, 0.032), (0.080, 0.040), CornerCut=0.008)
        ChamferArmorBox(Kit, 'Helmet.Cranium', 'MechaChassis', (0.05, 0.0, HeadPivot[2] + 0.132),
                        0.36, 0.32, 0.135, Bevel=0.016, CornerCut=0.024)
        ArrowPoly = [(0.27, 0.0), (0.08, 0.22), (-0.22, 0.19), (-0.26, 0.0), (-0.22, -0.19), (0.08, -0.22)]
        BeveledPlateLoft(Kit, 'Helmet.BrowLower', 'MechaBronze', (0.08, 0.0, HeadPivot[2] + 0.172),
                         (0.16, 0.0, 0.98), (1.0, 0.0, 0.0), ArrowPoly, 0.068,
                         Bevel=0.012, FirstRatio=0.92, CrownRatio=0.88)
        BeveledPlateLoft(Kit, 'Helmet.BrowMid', 'MechaBronze', (0.05, 0.0, HeadPivot[2] + 0.228),
                         (0.18, 0.0, 0.98), (1.0, 0.0, 0.0), ScaleLoopPoints(ArrowPoly, 0.86), 0.058,
                         Bevel=0.010, FirstRatio=0.92, CrownRatio=0.86)
        ChamferArmorBox(Kit, 'Helmet.BrowCrest', 'MechaBronzeDark', (0.02, 0.0, HeadPivot[2] + 0.282),
                        0.26, 0.16, 0.042, Bevel=0.008, CornerCut=0.014, ZAxis=(0.18, 0.0, 0.98))
        ChamferArmorBox(Kit, 'Helmet.NoseCrest', 'MechaChassis', (0.225, 0.0, HeadPivot[2] + 0.102),
                        0.09, 0.14, 0.085, Bevel=0.010, CornerCut=0.014)
        for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
            ChamferArmorBox(Kit, 'Helmet.Cheek%s' % Side, 'MechaBronzeDark',
                            (0.09, Sign * 0.175, HeadPivot[2] + 0.132), 0.30, 0.075, 0.092,
                            Bevel=0.010, CornerCut=0.014)
            OpticLensPod(Kit, 'Helmet.EyeA%s' % Side, 'MechaChassis', 'OpticCrimson',
                         (0.246, Sign * 0.052, HeadPivot[2] + 0.138), (0.98, Sign * 0.15, 0.0),
                         0.015, 0.022, 0.022)
            OpticLensPod(Kit, 'Helmet.EyeB%s' % Side, 'MechaChassis', 'OpticCrimson',
                         (0.232, Sign * 0.106, HeadPivot[2] + 0.148), (0.94, Sign * 0.32, 0.0),
                         0.015, 0.022, 0.022)
            OpticLensPod(Kit, 'Helmet.EyeC%s' % Side, 'MechaChassis', 'OpticCrimson',
                         (0.226, Sign * 0.096, HeadPivot[2] + 0.104), (0.94, Sign * 0.30, -0.10),
                         0.013, 0.019, 0.022)
        Kit.Weld('Helmet.Cranium', 'Helmet.*')

    ConstructBastionArm(Kit, 'Left', 1.0, LShPos, LElbPos, LWrPos)
    ConstructBastionArm(Kit, 'Right', -1.0, RShPos, RElbPos, RWrPos)

    #-- Rear Vectoring Thruster Pods --------------------------------------------------------------------------
    for Side, Sign in (('Left', 1.0), ('Right', -1.0)):
        with Kit.On('%sThruster' % Side):
            MPos = (-0.42, Sign * 0.285, HipZ + 0.86)
            BearingFaceDrum(Kit, '%sPack.Pivot' % Side, 'MechaChassis', None,
                            MPos, (0.0, -Sign, 0.0), 0.088, 0.058)
            ChamferArmorBox(Kit, '%sPack.Shroud' % Side, 'MechaBronze',
                            Add(MPos, (-0.15, Sign * 0.115, 0.02)), 0.26, 0.19, 0.30,
                            Bevel=0.016, CornerCut=0.024)
            for BNo, BOff in enumerate((-0.06, 0.06)):
                NozPt = Add(MPos, (-0.23, Sign * 0.115 + BOff * 0.8, -0.12))
                NozDir = Normalize((-0.55, 0.0, -0.84))
                Kit.Revolve('%sPack.Nozzle%d' % (Side, BNo + 1), 'MechaChassis', Spindle(NozPt, NozDir),
                            Lathe([(0.022, 0.0), (0.048, 0.0), (0.066, 0.110), (0.054, 0.113), (0.022, 0.018)]),
                            18)
                Kit.Cylinder('%sPack.Flame%d' % (Side, BNo + 1), 'OpticAmber', Spindle(NozPt, NozDir),
                             0.030, 0.058, Segments=14)
            Kit.Weld('%sPack.Pivot' % Side, '%sPack.*' % Side)

    #-- Motion Clips ------------------------------------------------------------------------------------------
    Deploy = Kit.Motion('ArmorDeploy', 8.0, True,
                        'shoulder pods flare open, chest tri-optic sphere scans, rail blasters extend')
    Deploy.Track('WaistYaw', [(0.0, 0.0), (2.2, -20.0), (5.2, 20.0), (8.0, 0.0)])
    Deploy.Track('ChestOptic', [(0.0, 0.0), (1.8, 22.0), (4.5, -24.0), (6.5, 14.0), (8.0, 0.0)])
    Deploy.Track('NeckYaw', [(0.0, 0.0), (2.0, -34.0), (5.0, 36.0), (8.0, 0.0)])
    Deploy.Track('HeadPitch', [(0.0, 0.0), (2.0, 12.0), (5.0, -8.0), (8.0, 0.0)])
    Deploy.Track('LeftOuterPod', [(0.0, 0.0), (1.6, -20.0), (6.0, -20.0), (8.0, 0.0)])
    Deploy.Track('RightOuterPod', [(0.0, 0.0), (1.6, 20.0), (6.0, 20.0), (8.0, 0.0)])
    Deploy.Track('LeftRailBlaster', [(0.0, 0.0), (1.2, 0.25), (6.0, 0.25), (8.0, 0.0)])
    Deploy.Track('RightRailBlaster', [(0.0, 0.0), (1.2, 0.25), (6.0, 0.25), (8.0, 0.0)])
    Deploy.Track('LeftThruster', [(0.0, 0.0), (1.8, 22.0), (5.8, 22.0), (8.0, 0.0)])
    Deploy.Track('RightThruster', [(0.0, 0.0), (1.8, 22.0), (5.8, 22.0), (8.0, 0.0)])

    RailSalvo = Kit.Motion('HeavyRailSalvo', 6.0, True,
                           'braced twin-arm raise and alternating heavy rail cannon firing')
    RailSalvo.Track('TorsoPitch', [(0.0, 0.0), (1.0, 7.0), (4.6, 7.0), (6.0, 0.0)])
    RailSalvo.Track('LeftShoulder', [(0.0, 0.0), (1.0, -32.0), (4.6, -32.0), (6.0, 0.0)])
    RailSalvo.Track('RightShoulder', [(0.0, 0.0), (1.0, -32.0), (4.6, -32.0), (6.0, 0.0)])
    RailSalvo.Track('LeftElbow', [(0.0, 0.0), (1.0, -18.0), (4.6, -18.0), (6.0, 0.0)])
    RailSalvo.Track('RightElbow', [(0.0, 0.0), (1.0, -18.0), (4.6, -18.0), (6.0, 0.0)])
    RailSalvo.Track('LeftRailBlaster', [
        (0.0, 0.0), (1.1, 0.26), (1.6, 0.08), (2.2, 0.26), (3.4, 0.08), (4.0, 0.26), (6.0, 0.0),
    ])
    RailSalvo.Track('RightRailBlaster', [
        (0.0, 0.0), (1.4, 0.26), (2.4, 0.08), (3.0, 0.26), (4.2, 0.08), (4.8, 0.26), (6.0, 0.0),
    ])
    RailSalvo.Track('ChestOptic', [(0.0, 0.0), (2.0, -18.0), (4.0, 18.0), (6.0, 0.0)])

    Sweep = Kit.Motion('SensorSweep', 8.0, True, 'precision head and green chest optic recon tracking')
    Sweep.Track('ChestOptic', [(0.0, 0.0), (2.0, 26.0), (6.0, -26.0), (8.0, 0.0)])
    Sweep.Track('NeckYaw', [(0.0, 0.0), (2.0, 44.0), (6.0, -44.0), (8.0, 0.0)])
    Sweep.Track('HeadPitch', [(0.0, 0.0), (2.0, 14.0), (4.0, -10.0), (6.0, 14.0), (8.0, 0.0)])
    Sweep.Track('LeftOuterPod', [(0.0, 0.0), (4.0, -10.0), (8.0, 0.0)])
    Sweep.Track('RightOuterPod', [(0.0, 0.0), (4.0, 10.0), (8.0, 0.0)])

    March = Kit.Motion('HeavyMarch', 8.0, True,
                       'alternating armored step cycle with coordinated torso swing and counterbalance arms')
    March.Track('PelvisLift', [(0.0, 0.0), (0.8, 0.14), (3.2, 0.14), (4.0, 0.0),
                               (4.8, 0.14), (7.2, 0.14), (8.0, 0.0)])
    March.Track('LeftHip', [(0.0, 0.0), (1.0, -26.0), (2.2, -32.0), (3.2, -14.0), (4.0, 0.0), (8.0, 0.0)])
    March.Track('LeftKnee', [(0.0, 0.0), (1.0, 44.0), (2.2, 52.0), (3.2, 26.0), (4.0, 0.0), (8.0, 0.0)])
    March.Track('LeftAnkle', [(0.0, 0.0), (1.0, -18.0), (2.2, -20.0), (3.2, -12.0), (4.0, 0.0), (8.0, 0.0)])
    March.Track('RightHip', [(0.0, 0.0), (4.0, 0.0), (5.0, -26.0), (6.2, -32.0), (7.2, -14.0), (8.0, 0.0)])
    March.Track('RightKnee', [(0.0, 0.0), (4.0, 0.0), (5.0, 44.0), (6.2, 52.0), (7.2, 26.0), (8.0, 0.0)])
    March.Track('RightAnkle', [(0.0, 0.0), (4.0, 0.0), (5.0, -18.0), (6.2, -20.0), (7.2, -12.0), (8.0, 0.0)])
    March.Track('WaistYaw', [(0.0, 0.0), (2.0, -12.0), (4.0, 0.0), (6.0, 12.0), (8.0, 0.0)])
    March.Track('LeftShoulder', [(0.0, 0.0), (2.0, 14.0), (4.0, 0.0), (6.0, -16.0), (8.0, 0.0)])
    March.Track('RightShoulder', [(0.0, 0.0), (2.0, -16.0), (4.0, 0.0), (6.0, 14.0), (8.0, 0.0)])

    Kit.Note('Every joint rotates across a strict 0.8 mm bearing face with zero interpenetrating armor clearances.')
    return Kit


MechaCombatBuilders = [
    BuildMk107SiegeStrider,
    BuildBastionHeavyJuggernaut,
]
