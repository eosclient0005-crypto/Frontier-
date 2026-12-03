//==========================================================================================================================================
//                                                           VIEWS.JS
//==========================================================================================================================================
// 🧩 The canonical camera positions for Level 1, shared by the live page and the offline previewer so the
//    two can never drift apart.
//
// 📝 Every view is expressed against the layout rather than in absolute metres: change the main span from
//    420 m to 2200 m and each view still frames the thing it is named after. Views that have to contain a
//    known width solve for their own distance from the camera aspect, so the framing survives a portrait
//    window just as well as a cinema-wide offline render.
//
//    Place(Layout, Ground, Aspect) -> { Eye, Aim, Fov }
//      Ground  optional Height(X, Z) from Terrain.js; views that want to stand on dry land use it.
//      Aspect  width / height of the target frame.
//      Frame   a per-view suggestion for the offline previewer only; the page always uses its window.

const Tau = Math.PI / 180;

//  Terrain height with a sane answer when no ground function was handed in.
function Land(Ground, X, Z, Fallback) {
  const Y = Ground ? Ground(X, Z) : NaN;
  return Number.isFinite(Y) ? Y : Fallback;
}

//------------------------------------------------------------------------------------------------------------------------------------------
//  Framing solver
//------------------------------------------------------------------------------------------------------------------------------------------
// 📝 A bridge is a 13:1 object. Pointing a camera at its mid-point and guessing a distance always wastes
//    most of the frame on sky and water, and from any three-quarter angle the near end falls out of shot
//    because the near end is four times closer than the far end. So instead of guessing, these two
//    helpers aim at the *angular* bisector of a set of landmarks and then solve for the distance at which
//    the whole bundle fits the frame.

//  Unit direction that bisects the bundle of rays from Eye to every landmark.
function Bisector(Eye, Points) {
  let Sx = 0; let Sy = 0; let Sz = 0;
  for (const P of Points) {
    const Dx = P[0] - Eye[0]; const Dy = P[1] - Eye[1]; const Dz = P[2] - Eye[2];
    const Length = Math.hypot(Dx, Dy, Dz) || 1;
    Sx += Dx / Length; Sy += Dy / Length; Sz += Dz / Length;
  }
  const Length = Math.hypot(Sx, Sy, Sz) || 1;
  return [Sx / Length, Sy / Length, Sz / Length];
}

//  Half-angles, across and up, of the cone that contains every landmark.
function Cone(Eye, Forward, Points) {
  let Rx = Forward[2]; let Ry = 0; let Rz = -Forward[0];     //  cross(Forward, worldUp)
  const Spread = Math.hypot(Rx, Ry, Rz) || 1;
  Rx /= Spread; Ry /= Spread; Rz /= Spread;
  const Ux = Ry * Forward[2] - Rz * Forward[1];              //  cross(Right, Forward)
  const Uy = Rz * Forward[0] - Rx * Forward[2];
  const Uz = Rx * Forward[1] - Ry * Forward[0];

  let Across = 0; let Up = 0;
  for (const P of Points) {
    const Dx = P[0] - Eye[0]; const Dy = P[1] - Eye[1]; const Dz = P[2] - Eye[2];
    const Ahead = Dx * Forward[0] + Dy * Forward[1] + Dz * Forward[2];
    if (Ahead <= 1) return { Across: Math.PI, Up: Math.PI };  //  something is behind us: too close
    Across = Math.max(Across, Math.abs(Math.atan2(Dx * Rx + Dy * Ry + Dz * Rz, Ahead)));
    Up = Math.max(Up, Math.abs(Math.atan2(Dx * Ux + Dy * Uy + Dz * Uz, Ahead)));
  }
  return { Across, Up };
}

//  Walk out along `Plan` (a unit vector in the x/z plane) until every landmark fits, then look at the
//  bisector. `Perch` lifts the camera above whatever it is standing on; `Fill` leaves a breathing margin.
function Compose(Points, Plan, Perch, Fov, Aspect, Ground, Fill = 0.88) {
  const HalfUp = (Fov * Tau) / 2;
  const HalfAcross = Math.atan(Math.tan(HalfUp) * Math.max(0.2, Aspect));

  let Cx = 0; let Cy = 0; let Cz = 0;
  for (const P of Points) { Cx += P[0]; Cy += P[1]; Cz += P[2]; }
  Cx /= Points.length; Cy /= Points.length; Cz /= Points.length;

  let Radius = 1;
  for (const P of Points) Radius = Math.max(Radius, Math.hypot(P[0] - Cx, P[1] - Cy, P[2] - Cz));

  const Stand = (Distance) => {
    const X = Cx + Plan[0] * Distance;
    const Z = Cz + Plan[1] * Distance;
    const Y = Land(Ground, X, Z, Cy) + Perch;
    const Eye = [X, Math.max(Y, Cy * 0.25 + Perch * 0.5), Z];
    const Forward = Bisector(Eye, Points);
    return { Eye, Forward, Fit: Cone(Eye, Forward, Points) };
  };

  const Fits = (Shot) => Shot.Fit.Across <= HalfAcross * Fill && Shot.Fit.Up <= HalfUp * Fill;

  let Near = Radius * 0.20;
  let Far = Radius * 12;
  if (!Fits(Stand(Far))) Far = Radius * 60;
  for (let Pass = 0; Pass < 40; Pass++) {
    const Middle = (Near + Far) / 2;
    if (Fits(Stand(Middle))) Far = Middle; else Near = Middle;
  }

  const Shot = Stand(Far);
  const Reach = Math.max(Radius, Far);
  return {
    Eye: Shot.Eye,
    Aim: [
      Shot.Eye[0] + Shot.Forward[0] * Reach,
      Shot.Eye[1] + Shot.Forward[1] * Reach,
      Shot.Eye[2] + Shot.Forward[2] * Reach,
    ],
    Fov,
  };
}

//  The suspended structure alone: anchorage to anchorage. A hero shot crops the approaches.
function Core(L) {
  return [
    [-L.SuspendedHalf, L.CableY(-L.SuspendedHalf), 0],
    [L.SuspendedHalf, L.CableY(L.SuspendedHalf), 0],
    [-L.HalfMain, L.SaddleY + 8, -L.CableHalf],
    [L.HalfMain, L.SaddleY + 8, L.CableHalf],
    [-L.HalfMain, L.O.WaterLevel - 2, 0],
    [L.HalfMain, L.O.WaterLevel - 2, 0],
    [0, L.CableY(0), 0],
  ];
}

//  The handful of points that have to stay inside a whole-bridge shot.
function Landmarks(L) {
  const Water = L.O.WaterLevel;
  return [
    [-L.EndX, L.RoadY(-L.EndX), 0],
    [L.EndX, L.RoadY(L.EndX), 0],
    [-L.SuspendedHalf, L.CableY(-L.SuspendedHalf), 0],
    [L.SuspendedHalf, L.CableY(L.SuspendedHalf), 0],
    [-L.HalfMain, L.SaddleY + 6, -L.CableHalf],
    [L.HalfMain, L.SaddleY + 6, L.CableHalf],
    [-L.HalfMain, Water, 0],
    [L.HalfMain, Water, 0],
    [0, L.CableY(0), 0],
  ];
}

export const Views = {
  //  The money shot: stood on the headland above one abutment, the strait below, the whole crossing
  //  laid out left to right. The camera solves its own distance so the far abutment always lands inside
  //  the frame, and it climbs the real hillside so there is land in the foreground.
  Postcard: {
    Label: 'Postcard',
    Frame: 2.35,
    Place: (L, Ground, Aspect = 1.78) => Compose(
      Core(L), [-0.52, 0.854], Math.max(26, L.SaddleY * 0.11), 40, Aspect, Ground, 0.94,
    ),
  },

  //  A drawing-sheet elevation: dead side on, the whole structure edge to edge.
  Elevation: {
    Label: 'Elevation',
    Frame: 4.2,
    Place: (L, Ground, Aspect = 1.78) => Compose(
      Landmarks(L), [0, 1], 0, 26, Aspect, null, 0.94,
    ),
  },

  //  Eye height of a driver in the outside lane, a third of the way into the main span.
  Deck: {
    Label: 'On the deck',
    Frame: 1.78,
    Place: (L) => ({
      Eye: [-L.HalfMain * 0.88, L.RoadY(-L.HalfMain * 0.88) + 2.3, L.CarriageHalf * 0.52],
      Aim: [L.HalfMain * 0.55, L.O.DeckHeight + 14, L.CarriageHalf * 0.1],
      Fov: 58,
    }),
  },

  //  Underneath, looking up the truss at the stiffening girder and the tower pier.
  Soffit: {
    Label: 'Soffit',
    Frame: 1.78,
    Place: (L) => ({
      Eye: [-L.HalfMain * 0.30, L.O.DeckHeight - L.O.TrussDepth - 17, L.DeckHalf * 1.15],
      Aim: [L.HalfMain * 0.30, L.O.DeckHeight - L.O.TrussDepth - 3, 0],
      Fov: 60,
    }),
  },

  //  One tower, base to saddle, from out on the water. Solved for height, not width.
  Tower: {
    Label: 'Tower',
    Frame: 0.70,
    Place: (L, Ground, Aspect = 0.70) => {
      const Head = L.SaddleY + 10;
      const Posts = [
        [L.HalfMain, L.O.WaterLevel - 4, -L.CableHalf * 1.4],
        [L.HalfMain, L.O.WaterLevel - 4, L.CableHalf * 1.4],
        [L.HalfMain, Head, -L.CableHalf * 1.4],
        [L.HalfMain, Head, L.CableHalf * 1.4],
        [L.HalfMain - L.O.MainSpan * 0.09, L.CableY(L.HalfMain - L.O.MainSpan * 0.09), 0],
      ];
      return Compose(Posts, [-0.34, 0.94], 0, 44, Aspect, null, 0.86);
    },
  },

  //  Close on the cable saddle, where the main and side spans roll over the tower head.
  Saddle: {
    Label: 'Saddle',
    Frame: 1.4,
    Place: (L) => ({
      Eye: [L.HalfMain + Math.max(34, L.SaddleRadius * 7), L.SaddleY + 16, L.CableHalf * 3.1],
      Aim: [L.HalfMain - 2, L.SaddleY - 14, L.CableHalf * 0.9],
      Fov: 42,
    }),
  },

  //  The anchorage block where the cable dives into the ground, with the approach viaduct behind it.
  Anchorage: {
    Label: 'Anchorage',
    Frame: 1.6,
    Place: (L, Ground) => {
      const X = L.SuspendedHalf + 150;
      const Z = 150;
      const Stand = Land(Ground, X, Z, L.O.WaterLevel) + 46;
      return {
        Eye: [X, Math.max(Stand, L.RoadY(L.SuspendedHalf) + 26), Z],
        Aim: [L.SuspendedHalf - 30, L.RoadY(L.SuspendedHalf) - 4, 14],
        Fov: 46,
      };
    },
  },

  //  Low over the handrail at mid-span, looking along the cable to the tower.
  Midspan: {
    Label: 'Midspan',
    Frame: 1.78,
    Place: (L) => ({
      Eye: [-L.HalfMain * 0.16, L.O.DeckHeight + 7, L.CableHalf * 1.5],
      Aim: [L.HalfMain * 0.80, L.O.DeckHeight + 58, L.CableHalf * 0.4],
      Fov: 54,
    }),
  },
};

export const ViewOrder = Object.keys(Views);
