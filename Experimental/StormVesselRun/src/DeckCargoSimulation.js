// DeckCargoSimulation.js — High-detail maritime deck cargo rigid-body dynamics across the 306m x 68m deck:
// 20ft/40ft corrugated ISO containers with locking bars & reefer units, ISO tanktainers, generator skids,
// steel pipe bundles, rolling cable spools, timber crates, and drums tossing & falling overboard.

import * as THREE from 'three';
import {
  LOWER_DECK_Y,
  DECK_Y,
  UPPER_DECK_Y,
  DECK_MIN_Z,
  DECK_MAX_Z,
  DECK_OBSTACLES,
  evaluateDeckLocalBounds,
  evaluateDeckElevation,
  queryBulwarkAt,
} from './CargoVesselWorld.js';
import { evaluateOceanHeight } from './OceanShader.js';

const GRAVITY = 15.6;

function createContainerVisual(cargoType, liveryTex, containerTexSuite, reeferDetail) {
  const length = cargoType === 'container40' ? 11.8 : 6.1;
  const width = 2.48;
  const height = 2.68;

  const mat = new THREE.MeshStandardMaterial({
    map: liveryTex,
    bumpMap: containerTexSuite.bump,
    bumpScale: 0.09,
    roughnessMap: containerTexSuite.roughness,
    roughness: 0.85,
    metalness: 0.44,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), mat);
  body.castShadow = true;
  body.receiveShadow = true;

  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2328, roughness: 0.48, metalness: 0.76 });
  const roofRib = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.14, length + 0.08), trimMat);
  roofRib.position.y = height * 0.5 - 0.05;
  body.add(roofRib);

  const bottomRail = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.14, length + 0.08), trimMat);
  bottomRail.position.y = -height * 0.5 + 0.06;
  body.add(bottomRail);

  // 3D steel end-door vertical locking rods
  const rodMat = new THREE.MeshStandardMaterial({ color: 0x76828e, roughness: 0.32, metalness: 0.85 });
  for (const rx of [-0.62, -0.24, 0.24, 0.62]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, height - 0.24, 6), rodMat);
    rod.position.set(rx, 0, length * 0.5 + 0.03);
    body.add(rod);
  }

  // Optional Refrigerated Reefer condenser grille on opposite bulkhead
  if (reeferDetail) {
    const unitMat = new THREE.MeshStandardMaterial({ color: 0xd0d8de, roughness: 0.35, metalness: 0.65 });
    const grilleMat = new THREE.MeshStandardMaterial({ color: 0x182026, roughness: 0.6, metalness: 0.4 });
    const condenser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, height * 0.76, 0.28), unitMat);
    condenser.position.set(0, 0.08, -length * 0.5 - 0.12);
    const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12), grilleMat);
    fan.rotation.x = Math.PI / 2;
    fan.position.set(-0.45, 0.35, -length * 0.5 - 0.22);
    body.add(condenser, fan);
  }

  return { group: body, hx: width * 0.5, hy: height * 0.5, hz: length * 0.5, mass: cargoType === 'container40' ? 9.8 : 5.8 };
}

function createTanktainerVisual() {
  const group = new THREE.Group();
  const width = 2.45;
  const height = 2.55;
  const length = 6.0;

  const cageMat = new THREE.MeshStandardMaterial({ color: 0xd28b1a, roughness: 0.42, metalness: 0.62 });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0xbac4cc, roughness: 0.24, metalness: 0.82 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x242a30, roughness: 0.45, metalness: 0.75 });

  // Cylindrical pressurized stainless tank
  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.04, 1.04, length - 0.45, 18), tankMat);
  tank.rotation.x = Math.PI / 2;
  tank.castShadow = true;
  group.add(tank);

  // Top manway dome hatch
  const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.22, 12), bandMat);
  hatch.position.set(0, 1.08, 0.4);
  group.add(hatch);

  // Structural corner posts & end cages
  for (const sx of [-width * 0.46, width * 0.46]) {
    for (const sz of [-length * 0.47, length * 0.47]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, 0.18), cageMat);
      post.position.set(sx, 0, sz);
      post.castShadow = true;
      group.add(post);
    }
    const topLong = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, length), cageMat);
    topLong.position.set(sx, height * 0.48, 0);
    const botLong = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, length), cageMat);
    botLong.position.set(sx, -height * 0.48, 0);
    group.add(topLong, botLong);
  }
  for (const sz of [-length * 0.47, length * 0.47]) {
    const topCross = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, 0.18), cageMat);
    topCross.position.set(0, height * 0.48, sz);
    const botCross = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, 0.18), cageMat);
    botCross.position.set(0, -height * 0.48, sz);
    group.add(topCross, botCross);
  }

  return { group, hx: width * 0.5, hy: height * 0.5, hz: length * 0.5, mass: 6.4 };
}

function createGeneratorSkidVisual() {
  const group = new THREE.Group();
  const width = 2.0;
  const height = 1.95;
  const length = 3.8;

  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xc28a1d, roughness: 0.42, metalness: 0.52 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1d2329, roughness: 0.52, metalness: 0.72 });

  const skid = new THREE.Mesh(new THREE.BoxGeometry(width + 0.15, 0.25, length + 0.2), darkMat);
  skid.position.y = -height * 0.5 + 0.125;
  group.add(skid);

  const housing = new THREE.Mesh(new THREE.BoxGeometry(width, height - 0.35, length), yellowMat);
  housing.position.y = 0.08;
  housing.castShadow = true;
  housing.receiveShadow = true;
  group.add(housing);

  // Louver vents & exhaust muffler pipe
  for (const side of [-1, 1]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.85, 2.2), darkMat);
    vent.position.set(side * (width * 0.5 + 0.02), 0.15, 0);
    group.add(vent);
  }
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 8), darkMat);
  exhaust.position.set(0.35, height * 0.5 + 0.22, -1.1);
  group.add(exhaust);

  return { group, hx: width * 0.5, hy: height * 0.5, hz: length * 0.5, mass: 3.1 };
}

function createPipeBundleVisual() {
  const group = new THREE.Group();
  const length = 6.2;
  const radius = 0.28;
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x4b5661, roughness: 0.36, metalness: 0.78 });
  const strapMat = new THREE.MeshStandardMaterial({ color: 0xd99b22, roughness: 0.45, metalness: 0.35 });

  const offsets = [
    [-0.58, -0.26], [0, -0.26], [0.58, -0.26],
    [-0.29, 0.24], [0.29, 0.24],
  ];
  for (const [ox, oy] of offsets) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), pipeMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(ox, oy, 0);
    pipe.castShadow = true;
    group.add(pipe);
  }
  for (const sz of [-1.8, 0, 1.8]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.08, 0.14), strapMat);
    strap.position.z = sz;
    group.add(strap);
  }

  return { group, hx: 0.92, hy: 0.56, hz: length * 0.5, mass: 2.8 };
}

function createCrateVisual(propsTex) {
  const size = 2.2;
  const mat = new THREE.MeshStandardMaterial({
    map: propsTex.crateAlbedo,
    bumpMap: propsTex.crateBump,
    bumpScale: 0.06,
    roughness: 0.78,
    metalness: 0.08,
  });
  const crate = new THREE.Mesh(new THREE.BoxGeometry(size, 1.85, size), mat);
  crate.castShadow = true;
  crate.receiveShadow = true;
  return { group: crate, hx: size * 0.5, hy: 0.925, hz: size * 0.5, mass: 1.5 };
}

function createSpoolVisual(propsTex) {
  const group = new THREE.Group();
  const radius = 1.28;
  const width = 1.65;

  const flangeMat = new THREE.MeshStandardMaterial({
    map: propsTex.crateAlbedo,
    bumpMap: propsTex.crateBump,
    bumpScale: 0.05,
    roughness: 0.65,
    metalness: 0.25,
  });
  const wireMat = new THREE.MeshStandardMaterial({ color: 0x3b444d, roughness: 0.35, metalness: 0.78 });

  const innerDrum = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.74, radius * 0.74, width - 0.22, 16), wireMat);
  innerDrum.rotation.z = Math.PI / 2;
  innerDrum.castShadow = true;
  group.add(innerDrum);

  for (const side of [-1, 1]) {
    const flange = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.14, 18), flangeMat);
    flange.rotation.z = Math.PI / 2;
    flange.position.x = side * (width * 0.5 - 0.07);
    flange.castShadow = true;
    group.add(flange);
  }

  return { group, hx: width * 0.5, hy: radius, hz: radius, mass: 2.4 };
}

function createDrumVisual(colorHex) {
  const radius = 0.50;
  const height = 1.18;
  const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.36, metalness: 0.58 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.4, metalness: 0.8 });

  const drum = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 14), mat);
  drum.castShadow = true;
  drum.receiveShadow = true;
  for (const yOff of [-0.28, 0.28]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(radius + 0.015, 0.025, 6, 14), bandMat);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = yOff;
    drum.add(rib);
  }
  return { group: drum, hx: radius, hy: height * 0.5, hz: radius, mass: 0.58 };
}

export class DeckCargoSimulation {
  constructor(scene, vesselWorld, textures, effectCallbacks = {}) {
    this.scene = scene;
    this.vesselWorld = vesselWorld;
    this.vesselGroup = vesselWorld.vesselGroup;
    this.textures = textures;
    this.spawnSplash = effectCallbacks.spawnSplash || (() => {});
    this.triggerOceanRing = effectCallbacks.triggerOceanRing || (() => {});
    this.playImpactSound = effectCallbacks.playImpactSound || (() => {});

    this.deckBodies = [];
    this.overboardBodies = [];
    this.respawnQueue = [];
    this.prevRoll = 0;
    this.prevPitch = 0;
    this.prevRollVel = 0;
    this.prevPitchVel = 0;

    this.populateDeckCargo();
  }

  spawnDeckCargoEntry(spec) {
    let visual;
    if (spec.cargoType === 'container20' || spec.cargoType === 'container40') {
      const lIdx = (spec.liveryIdx || 0) % this.textures.container.liveries.length;
      const livery = this.textures.container.liveries[lIdx];
      visual = createContainerVisual(spec.cargoType, livery, this.textures.container, lIdx === 6);
    } else if (spec.cargoType === 'tankContainer') {
      visual = createTanktainerVisual();
    } else if (spec.cargoType === 'generatorSkid') {
      visual = createGeneratorSkidVisual();
    } else if (spec.cargoType === 'pipeBundle') {
      visual = createPipeBundleVisual();
    } else if (spec.cargoType === 'woodCrate') {
      visual = createCrateVisual(this.textures.props);
    } else if (spec.cargoType === 'cableSpool') {
      visual = createSpoolVisual(this.textures.props);
    } else {
      const colorList = [0xb93124, 0xd49622, 0x265d8c];
      visual = createDrumVisual(colorList[(spec.liveryIdx || 0) % colorList.length]);
    }

    const rotatedQuarter = spec.crossDeck ? true : false;
    const effHx = rotatedQuarter ? visual.hz : visual.hx;
    const effHz = rotatedQuarter ? visual.hx : visual.hz;

    const deckLevel =
      spec.levelY !== undefined
        ? spec.levelY
        : evaluateDeckElevation(spec.x, spec.z, spec.y !== undefined ? spec.y : null);
    const body = {
      id: this.deckBodies.length + 1,
      cargoType: spec.cargoType,
      liveryIdx: spec.liveryIdx || 0,
      crossDeck: rotatedQuarter,
      anchored: Boolean(spec.anchored),
      group: visual.group,
      hx: effHx,
      hy: visual.hy,
      hz: effHz,
      mass: visual.mass,
      x: spec.x,
      y: spec.y !== undefined ? spec.y : deckLevel + visual.hy,
      z: spec.z,
      vx: spec.vx || 0,
      vy: 0,
      vz: spec.vz || 0,
      yaw: rotatedQuarter ? Math.PI / 2 : 0,
      angYaw: 0,
      rollSpin: 0,
      tiltZ: 0,
      frictionStatic: spec.cargoType === 'cableSpool' ? 0.025 : spec.cargoType === 'steelDrum' ? 0.045 : 0.066,
      frictionKinetic: spec.cargoType === 'cableSpool' ? 0.014 : spec.cargoType === 'steelDrum' ? 0.028 : 0.038,
      overboard: false,
    };

    body.group.position.set(body.x, body.y, body.z);
    body.group.rotation.order = 'YXZ';
    body.group.rotation.y = body.yaw;
    this.vesselGroup.add(body.group);
    this.deckBodies.push(body);
    return body;
  }

  populateDeckCargo() {
    // Rich 644m x 68m cargo manifest across Main Deck (keeping ramp shafts clear!),
    // 260m Below Deck Cargo Hold (y=6.2), and 420m Above Deck Twin Skyways & Crosswalks (y=21.8).
    const containerSpecs = [
      // Bay 1 (z = 294..274) — near aft spawn
      { cargoType: 'container40', x: -24.5, z: 292, crossDeck: false, anchored: true, liveryIdx: 0 },
      { cargoType: 'container40', x: -24.5, z: 292, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 6 },
      { cargoType: 'container40', x: 24.5, z: 292, crossDeck: false, anchored: true, liveryIdx: 1 },
      { cargoType: 'container20', x: 24.5, z: 292, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 2 },
      { cargoType: 'container20', x: -5.5, z: 288, crossDeck: true, anchored: false, liveryIdx: 5 },
      { cargoType: 'tankContainer', x: 12.0, z: 286, crossDeck: true, anchored: false, liveryIdx: 0 },

      // Bay 2 (z = 264..240)
      { cargoType: 'container40', x: -6.0, z: 264, crossDeck: true, anchored: false, liveryIdx: 3 },
      { cargoType: 'container20', x: 16.5, z: 262, crossDeck: true, anchored: false, liveryIdx: 4 },
      { cargoType: 'container40', x: -25.5, z: 248, crossDeck: false, anchored: true, liveryIdx: 7 },
      { cargoType: 'container40', x: 25.5, z: 248, crossDeck: false, anchored: true, liveryIdx: 0 },

      // Bay 3 (z = 216..182) — outer wings clear of center Aft Down-Ramp (|x|<7.5)
      { cargoType: 'container40', x: -16.5, z: 210, crossDeck: true, anchored: false, liveryIdx: 7 },
      { cargoType: 'container20', x: 16.5, z: 204, crossDeck: true, anchored: false, liveryIdx: 3 },
      { cargoType: 'container20', x: -25.5, z: 196, crossDeck: false, anchored: true, liveryIdx: 4 },
      { cargoType: 'container20', x: 25.5, z: 196, crossDeck: false, anchored: true, liveryIdx: 0 },
      { cargoType: 'container20', x: 25.5, z: 196, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 6 },

      // Bay 4 (z = 166..140)
      { cargoType: 'container40', x: 4.5, z: 164, crossDeck: true, anchored: false, liveryIdx: 2 },
      { cargoType: 'tankContainer', x: -18.5, z: 158, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container20', x: -25.5, z: 152, crossDeck: false, anchored: false, liveryIdx: 5 },
      { cargoType: 'container40', x: 25.0, z: 152, crossDeck: false, anchored: true, liveryIdx: 3 },
      { cargoType: 'container20', x: 25.0, z: 152, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 1 },

      // Bay 5 (z = 122..96)
      { cargoType: 'container40', x: -8.0, z: 118, crossDeck: true, anchored: false, liveryIdx: 1 },
      { cargoType: 'container20', x: 14.5, z: 102, crossDeck: true, anchored: false, liveryIdx: 6 },
      { cargoType: 'container40', x: -25.5, z: 100, crossDeck: false, anchored: true, liveryIdx: 2 },
      { cargoType: 'tankContainer', x: 24.5, z: 98, crossDeck: false, anchored: false, liveryIdx: 0 },

      // Bay 6 (z = 64..28) — overboard spillway at z=46
      { cargoType: 'container40', x: -12.0, z: 44, crossDeck: true, anchored: false, liveryIdx: 6 },
      { cargoType: 'container20', x: 14.0, z: 36, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container40', x: -25.5, z: 32, crossDeck: false, anchored: true, liveryIdx: 1 },
      { cargoType: 'container20', x: -25.5, z: 32, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 7 },
      { cargoType: 'tankContainer', x: 24.5, z: 30, crossDeck: false, anchored: false, liveryIdx: 0 },

      // Bay 7 (z = 16..-16) — midship cross-slide arena & breach at z=-10
      { cargoType: 'container40', x: 3.0, z: 12, crossDeck: true, anchored: false, liveryIdx: 4 },
      { cargoType: 'container20', x: -25.5, z: 6, crossDeck: false, anchored: false, liveryIdx: 2 },
      { cargoType: 'container20', x: 25.5, z: 6, crossDeck: false, anchored: true, liveryIdx: 5 },
      { cargoType: 'container20', x: 25.5, z: 6, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 0 },
      { cargoType: 'container40', x: -4.5, z: -10, crossDeck: true, anchored: false, liveryIdx: 1 },
      { cargoType: 'tankContainer', x: 16.5, z: -12, crossDeck: true, anchored: false, liveryIdx: 0 },

      // Bay 8 (z = -28..-66)
      { cargoType: 'container20', x: -25.5, z: -36, crossDeck: false, anchored: true, liveryIdx: 3 },
      { cargoType: 'container20', x: -25.5, z: -36, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 6 },
      { cargoType: 'container40', x: 14.5, z: -42, crossDeck: true, anchored: false, liveryIdx: 7 },
      { cargoType: 'container20', x: -16.0, z: -56, crossDeck: true, anchored: false, liveryIdx: 2 },
      { cargoType: 'container40', x: 25.5, z: -58, crossDeck: false, anchored: true, liveryIdx: 0 },
      { cargoType: 'container20', x: 25.5, z: -58, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 5 },

      // Bay 9 (z = -84..-116) — outer wings clear of Forward Up-Ramp (|x|<7.5)
      { cargoType: 'tankContainer', x: -18.5, z: -92, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container20', x: 25.5, z: -98, crossDeck: false, anchored: false, liveryIdx: 4 },
      { cargoType: 'container20', x: -25.5, z: -104, crossDeck: false, anchored: true, liveryIdx: 6 },
      { cargoType: 'container20', x: -25.5, z: -104, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 3 },
      { cargoType: 'container20', x: 16.5, z: -108, crossDeck: true, anchored: false, liveryIdx: 0 },

      // Bay 10 (z = -128..-176)
      { cargoType: 'container40', x: -10.0, z: -136, crossDeck: true, anchored: false, liveryIdx: 2 },
      { cargoType: 'container20', x: 24.5, z: -144, crossDeck: false, anchored: false, liveryIdx: 7 },
      { cargoType: 'tankContainer', x: 6.5, z: -164, crossDeck: true, anchored: false, liveryIdx: 0 },
      { cargoType: 'container40', x: -24.5, z: -168, crossDeck: false, anchored: true, liveryIdx: 5 },
      { cargoType: 'container20', x: -24.5, z: -168, y: DECK_Y + 2.68 + 1.34, crossDeck: false, anchored: false, liveryIdx: 1 },

      // Bay 11 (z = -196..-248)
      { cargoType: 'container40', x: 2.0, z: -206, crossDeck: true, anchored: false, liveryIdx: 4 },
      { cargoType: 'container20', x: -16.5, z: -222, crossDeck: true, anchored: false, liveryIdx: 1 },
      { cargoType: 'container40', x: -24.5, z: -236, crossDeck: false, anchored: true, liveryIdx: 3 },
      { cargoType: 'container40', x: 24.5, z: -236, crossDeck: false, anchored: true, liveryIdx: 2 },
      { cargoType: 'tankContainer', x: 8.0, z: -248, crossDeck: true, anchored: false, liveryIdx: 0 },

      // Bay 12 (z = -268..-314) — final gauntlet before Bow Forecastle Ramp
      { cargoType: 'container40', x: -11.5, z: -272, crossDeck: true, anchored: false, liveryIdx: 5 },
      { cargoType: 'container20', x: 24.5, z: -280, crossDeck: false, anchored: false, liveryIdx: 7 },
      { cargoType: 'container20', x: 14.0, z: -294, crossDeck: true, anchored: false, liveryIdx: 6 },
      { cargoType: 'container20', x: -7.0, z: -312, crossDeck: true, anchored: false, liveryIdx: 0 },
    ];

    for (const spec of containerSpecs) {
      this.spawnDeckCargoEntry(spec);
    }

    // Industrial deck props across Main Deck, 260m Below Deck Cargo Hold, & 420m Above Deck Skyways
    const looseSpecs = [
      // Main Deck industrial props across 644m
      { cargoType: 'generatorSkid', x: -14.0, z: 298 },
      { cargoType: 'generatorSkid', x: 16.0, z: 224 },
      { cargoType: 'generatorSkid', x: -15.5, z: 132 },
      { cargoType: 'generatorSkid', x: 16.0, z: 54 },
      { cargoType: 'generatorSkid', x: -15.5, z: -22 },
      { cargoType: 'generatorSkid', x: 15.0, z: -124 },
      { cargoType: 'generatorSkid', x: -14.5, z: -214 },
      { cargoType: 'generatorSkid', x: 13.0, z: -296 },

      { cargoType: 'pipeBundle', x: 12.0, z: 274, crossDeck: true },
      { cargoType: 'pipeBundle', x: -14.0, z: 172, crossDeck: true },
      { cargoType: 'pipeBundle', x: 12.0, z: 112, crossDeck: true },
      { cargoType: 'pipeBundle', x: -14.0, z: 22, crossDeck: true },
      { cargoType: 'pipeBundle', x: 16.5, z: -64, crossDeck: true },
      { cargoType: 'pipeBundle', x: -12.0, z: -154, crossDeck: true },
      { cargoType: 'pipeBundle', x: 11.0, z: -260, crossDeck: true },
      { cargoType: 'pipeBundle', x: -11.0, z: -308, crossDeck: true },

      { cargoType: 'cableSpool', x: 8.5, z: 292 },
      { cargoType: 'cableSpool', x: -14.5, z: 236 },
      { cargoType: 'cableSpool', x: 8.5, z: 146 },
      { cargoType: 'cableSpool', x: -14.5, z: 86 },
      { cargoType: 'cableSpool', x: 10.5, z: 26 },
      { cargoType: 'cableSpool', x: -10.5, z: -38 },
      { cargoType: 'cableSpool', x: 9.0, z: -132 },
      { cargoType: 'cableSpool', x: -11.5, z: -194 },
      { cargoType: 'cableSpool', x: 10.0, z: -252 },
      { cargoType: 'cableSpool', x: -8.5, z: -300 },

      { cargoType: 'woodCrate', x: -7.5, z: 294 },
      { cargoType: 'woodCrate', x: 15.5, z: 244 },
      { cargoType: 'woodCrate', x: -12.0, z: 174 },
      { cargoType: 'woodCrate', x: 15.5, z: 76 },
      { cargoType: 'woodCrate', x: -13.0, z: 48 },
      { cargoType: 'woodCrate', x: 11.5, z: -4 },
      { cargoType: 'woodCrate', x: -15.5, z: -68 },
      { cargoType: 'woodCrate', x: 10.5, z: -148 },
      { cargoType: 'woodCrate', x: -12.5, z: -230 },
      { cargoType: 'woodCrate', x: -5.5, z: -310 },

      { cargoType: 'steelDrum', x: 5.5, z: 296, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 6.9, z: 295, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -15.2, z: 206, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: 14.5, z: 142, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: -16.6, z: 95, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 14.5, z: 48, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -15.5, z: 16, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: 3.5, z: -18, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: -14.5, z: -66, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: 9.0, z: -156, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: -7.0, z: -224, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: 6.5, z: -306, liveryIdx: 2 },

      // 260m Below Deck Hold Cargo (y = 6.2, z = -80..180)
      { cargoType: 'container20', x: -16.5, z: 154, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 0 },
      { cargoType: 'container20', x: 16.5, z: 154, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 3 },
      { cargoType: 'container20', x: -16.5, z: 92, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 4 },
      { cargoType: 'container20', x: 16.5, z: 92, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 2 },
      { cargoType: 'container20', x: -16.5, z: 32, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 6 },
      { cargoType: 'container20', x: 16.5, z: 32, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 1 },
      { cargoType: 'container20', x: -16.5, z: -34, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 5 },
      { cargoType: 'container20', x: 16.5, z: -34, levelY: LOWER_DECK_Y, anchored: true, liveryIdx: 7 },
      { cargoType: 'generatorSkid', x: -11.5, z: 120, levelY: LOWER_DECK_Y },
      { cargoType: 'pipeBundle', x: 11.0, z: 62, levelY: LOWER_DECK_Y, crossDeck: true },
      { cargoType: 'cableSpool', x: -4.5, z: 108, levelY: LOWER_DECK_Y },
      { cargoType: 'cableSpool', x: 5.5, z: 8, levelY: LOWER_DECK_Y },
      { cargoType: 'woodCrate', x: -9.5, z: -56, levelY: LOWER_DECK_Y },
      { cargoType: 'woodCrate', x: 10.5, z: 138, levelY: LOWER_DECK_Y },
      { cargoType: 'steelDrum', x: -7.5, z: 74, levelY: LOWER_DECK_Y, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 7.5, z: -48, levelY: LOWER_DECK_Y, liveryIdx: 1 },

      // 420m Above Deck Twin Skyways & Crosswalks Cargo (y = 21.8)
      { cargoType: 'generatorSkid', x: -16.5, z: 186, levelY: UPPER_DECK_Y },
      { cargoType: 'generatorSkid', x: 16.5, z: 84, levelY: UPPER_DECK_Y },
      { cargoType: 'generatorSkid', x: -16.5, z: -20, levelY: UPPER_DECK_Y },
      { cargoType: 'generatorSkid', x: 16.5, z: -158, levelY: UPPER_DECK_Y },
      { cargoType: 'woodCrate', x: -4.5, z: 130, levelY: UPPER_DECK_Y },
      { cargoType: 'woodCrate', x: 5.5, z: 45, levelY: UPPER_DECK_Y },
      { cargoType: 'woodCrate', x: -4.5, z: -45, levelY: UPPER_DECK_Y },
      { cargoType: 'woodCrate', x: 5.5, z: -130, levelY: UPPER_DECK_Y },
      { cargoType: 'cableSpool', x: 16.5, z: 12, levelY: UPPER_DECK_Y },
      { cargoType: 'cableSpool', x: -16.5, z: -102, levelY: UPPER_DECK_Y },
      { cargoType: 'steelDrum', x: 14.5, z: 170, levelY: UPPER_DECK_Y, liveryIdx: 2 },
      { cargoType: 'steelDrum', x: -14.5, z: 70, levelY: UPPER_DECK_Y, liveryIdx: 0 },
      { cargoType: 'steelDrum', x: 3.5, z: -42, levelY: UPPER_DECK_Y, liveryIdx: 1 },
      { cargoType: 'steelDrum', x: -4.0, z: -128, levelY: UPPER_DECK_Y, liveryIdx: 2 },
    ];

    for (const spec of looseSpecs) {
      this.spawnDeckCargoEntry(spec);
    }
  }

  sendOverboard(body, worldPos, worldQuat, localVx, localVz) {
    body.overboard = true;
    this.vesselGroup.remove(body.group);
    this.scene.add(body.group);

    body.group.position.copy(worldPos);
    body.group.quaternion.copy(worldQuat);

    const worldVel = new THREE.Vector3(localVx, -1.4, localVz).applyQuaternion(this.vesselGroup.quaternion);
    body.wPos = worldPos.clone();
    body.wVel = worldVel;
    body.wAng = new THREE.Vector3(
      (Math.random() - 0.5) * 1.8,
      (Math.random() - 0.5) * 1.4,
      -Math.sign(body.x || 1) * (1.3 + Math.random() * 1.5)
    );
    body.splashed = false;
    body.seaAge = 0;

    this.overboardBodies.push(body);
    this.respawnQueue.push({
      cargoType: body.cargoType,
      liveryIdx: body.liveryIdx,
      crossDeck: body.crossDeck,
      timer: 4.5 + Math.random() * 3.5,
    });
  }

  recycleCargo(dt) {
    for (let i = this.respawnQueue.length - 1; i >= 0; i--) {
      const q = this.respawnQueue[i];
      q.timer -= dt;
      if (q.timer <= 0 && this.deckBodies.length < 138) {
        const dropZ = 280 - Math.floor(Math.random() * 14) * 40 + (Math.random() - 0.5) * 12;
        let dropX = (Math.random() - 0.5) * 24;
        if (Math.abs(dropX) < 9.0 && ((dropZ > 176 && dropZ < 220) || (dropZ > -120 && dropZ < -76))) {
          dropX = (dropX >= 0 ? 1 : -1) * 18.0;
        }
        const spawned = this.spawnDeckCargoEntry({
          cargoType: q.cargoType,
          liveryIdx: q.liveryIdx,
          crossDeck: q.crossDeck,
          x: dropX,
          y: DECK_Y + 11.0,
          z: dropZ,
          anchored: false,
        });
        spawned.vy = -3.5;
        this.respawnQueue.splice(i, 1);
      }
    }
  }

  update(dt, time, buoyancy, deckWater, rogue) {
    const rollVel = (buoyancy.roll - this.prevRoll) / Math.max(dt, 0.004);
    const pitchVel = (buoyancy.pitch - this.prevPitch) / Math.max(dt, 0.004);
    const rollAccel = buoyancy.rollAccel !== undefined && buoyancy.rollAccel !== 0
      ? buoyancy.rollAccel
      : THREE.MathUtils.clamp((rollVel - this.prevRollVel) / Math.max(dt, 0.004), -2.5, 2.5);
    const pitchAccel = buoyancy.pitchAccel !== undefined && buoyancy.pitchAccel !== 0
      ? buoyancy.pitchAccel
      : THREE.MathUtils.clamp((pitchVel - this.prevPitchVel) / Math.max(dt, 0.004), -1.8, 1.8);

    this.prevRoll = buoyancy.roll;
    this.prevPitch = buoyancy.pitch;
    this.prevRollVel = rollVel;
    this.prevPitchVel = pitchVel;

    const swayAccelX = buoyancy.swayAccelX || 0;
    const swayAccelZ = buoyancy.swayAccelZ || 0;

    // Coupled inertial gravity + ship sway + angular acceleration in deck frame
    const deckGravX = -GRAVITY * Math.sin(buoyancy.roll) - rollAccel * 2.8 - swayAccelX * 0.85;
    const deckGravZ = GRAVITY * Math.sin(buoyancy.pitch) + pitchAccel * 1.8 - swayAccelZ * 0.85;

    this.vesselGroup.updateMatrixWorld();

    for (let i = this.deckBodies.length - 1; i >= 0; i--) {
      const b = this.deckBodies[i];
      if (b.anchored) {
        b.group.position.set(b.x, b.y, b.z);
        continue;
      }

      let supportY = evaluateDeckElevation(b.x, b.z, b.y - b.hy) + b.hy;
      for (let j = 0; j < this.deckBodies.length; j++) {
        if (i === j) continue;
        const other = this.deckBodies[j];
        if (other.y < b.y - 0.5 && Math.abs(b.y - other.y) < 4.5) {
          if (Math.abs(b.x - other.x) < b.hx + other.hx - 0.35 && Math.abs(b.z - other.z) < b.hz + other.hz - 0.35) {
            supportY = Math.max(supportY, other.y + other.hy + b.hy);
          }
        }
      }

      const grounded = b.y <= supportY + 0.08;
      if (!grounded) {
        b.vy -= 18.5 * dt;
        b.y += b.vy * dt;
        if (b.y <= supportY) {
          if (b.vy < -3.5) {
            this.playImpactSound(b.mass, Math.abs(b.vy));
          }
          b.y = supportY;
          b.vy = 0;
        }
      } else {
        b.y = supportY;
        b.vy = 0;
      }

      let washAccelX = 0;
      let washAccelZ = 0;
      let wetLubrication = 1.0;
      if (
        deckWater &&
        typeof deckWater.sampleDeckWater === 'function' &&
        b.y - b.hy > DECK_Y - 1.5 &&
        b.y - b.hy < UPPER_DECK_Y - 1.5
      ) {
        const sw = deckWater.sampleDeckWater(b.x, b.z);
        if (sw.depth > 0.06) {
          const dragCoupling = (Math.min(1.6, sw.depth) * 14.0) / (0.65 + b.mass * 0.16);
          washAccelX = (sw.vx - b.vx) * dragCoupling;
          washAccelZ = (sw.vz - b.vz) * dragCoupling;
        }
        wetLubrication = 1.0 - Math.min(0.45, sw.wetness * 0.30 + sw.depth * 0.25);
      }

      if (grounded) {
        const forceX = deckGravX + washAccelX;
        const forceZ = deckGravZ + washAccelZ;
        const speedSq = b.vx * b.vx + b.vz * b.vz;

        if (speedSq < 0.04) {
          const forceMag = Math.hypot(forceX, forceZ);
          const staticThreshold = GRAVITY * b.frictionStatic * wetLubrication;
          if (forceMag > staticThreshold) {
            b.vx += (forceX / forceMag) * (forceMag - staticThreshold) * dt * 1.45;
            b.vz += (forceZ / forceMag) * (forceMag - staticThreshold) * dt * 1.45;
          }
        } else {
          b.vx += forceX * dt;
          b.vz += forceZ * dt;
          const speed = Math.hypot(b.vx, b.vz);
          const kineticDecel = GRAVITY * b.frictionKinetic * wetLubrication;
          const nextSpeed = Math.max(0, speed - kineticDecel * dt);
          const scale = nextSpeed / speed;
          b.vx *= scale;
          b.vz *= scale;
        }
      }

      const maxVel = b.cargoType === 'cableSpool' ? 18.0 : 14.5;
      const curSpd = Math.hypot(b.vx, b.vz);
      if (curSpd > maxVel) {
        b.vx = (b.vx / curSpd) * maxVel;
        b.vz = (b.vz / curSpd) * maxVel;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.yaw += b.angYaw * dt;
      b.angYaw *= Math.exp(-3.2 * dt);

      if (b.z - b.hz < DECK_MIN_Z + 2.5) {
        b.z = DECK_MIN_Z + 2.5 + b.hz;
        b.vz = Math.abs(b.vz) * 0.35;
      }
      if (b.z + b.hz > DECK_MAX_Z - 2.5) {
        b.z = DECK_MAX_Z - 2.5 - b.hz;
        b.vz = -Math.abs(b.vz) * 0.35;
      }

      for (const obs of DECK_OBSTACLES) {
        if (b.y - b.hy >= obs.topY || b.y + b.hy <= (obs.minY ?? -99)) continue;
        const cx = THREE.MathUtils.clamp(b.x, obs.x0, obs.x1);
        const cz = THREE.MathUtils.clamp(b.z, obs.z0, obs.z1);
        const dx = b.x - cx;
        const dz = b.z - cz;
        const penX = b.hx - Math.abs(dx);
        const penZ = b.hz - Math.abs(dz);
        if (penX > 0 && penZ > 0) {
          if (penX < penZ) {
            const sgn = dx >= 0 ? 1 : -1;
            b.x += sgn * penX;
            b.vx = -b.vx * 0.32;
          } else {
            const sgn = dz >= 0 ? 1 : -1;
            b.z += sgn * penZ;
            b.vz = -b.vz * 0.32;
          }
        }
      }

      const deckHalf = evaluateDeckLocalBounds(b.z);
      if (b.y - b.hy >= DECK_Y - 1.5 && Math.abs(b.x) + b.hx > deckHalf - 0.4) {
        const side = Math.sign(b.x);
        const lowCenter = b.y - b.hy < DECK_Y + 1.55;
        if (queryBulwarkAt(b.z) && lowCenter) {
          const impactVel = Math.abs(b.vx);
          b.x = side * (deckHalf - 0.4 - b.hx);
          b.vx = -b.vx * 0.38;
          if (impactVel > 3.2) {
            this.playImpactSound(b.mass, impactVel);
          }
        } else if (Math.abs(b.x) > deckHalf + 0.5) {
          const worldPos = new THREE.Vector3(b.x, b.y, b.z).applyMatrix4(this.vesselGroup.matrixWorld);
          const worldQuat = new THREE.Quaternion().setFromEuler(b.group.rotation);
          worldQuat.premultiply(this.vesselGroup.quaternion);
          this.sendOverboard(b, worldPos, worldQuat, b.vx, b.vz);
          this.deckBodies.splice(i, 1);
          continue;
        }
      }

      if (b.cargoType === 'cableSpool') {
        b.rollSpin -= (b.vx / b.hy) * dt;
        b.group.rotation.set(0, 0, b.rollSpin);
      } else {
        const targetTilt = THREE.MathUtils.clamp(-b.vx * 0.015, -0.09, 0.09);
        b.tiltZ += (targetTilt - b.tiltZ) * Math.min(1, dt * 8);
        b.group.rotation.set(0, b.yaw, b.tiltZ);
      }
      b.group.position.set(b.x, b.y, b.z);
    }

    // Dynamic cargo-to-cargo impacts across the 68m deck
    for (let i = 0; i < this.deckBodies.length; i++) {
      const a = this.deckBodies[i];
      for (let j = i + 1; j < this.deckBodies.length; j++) {
        const b = this.deckBodies[j];
        if (a.anchored && b.anchored) continue;
        if (Math.abs(a.y - b.y) >= a.hy + b.hy - 0.25) continue;

        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const ox = a.hx + b.hx - Math.abs(dx);
        const oz = a.hz + b.hz - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          const invMassA = a.anchored ? 0 : 1 / a.mass;
          const invMassB = b.anchored ? 0 : 1 / b.mass;
          const invSum = invMassA + invMassB;
          if (invSum <= 0) continue;

          if (ox < oz) {
            const nx = dx >= 0 ? 1 : -1;
            const sep = ox / invSum;
            a.x -= nx * sep * invMassA;
            b.x += nx * sep * invMassB;
            const relVx = b.vx - a.vx;
            if (relVx * nx < 0) {
              const jImp = (-(1 + 0.30) * (relVx * nx)) / invSum;
              a.vx -= nx * jImp * invMassA;
              b.vx += nx * jImp * invMassB;
              if (Math.abs(relVx) > 2.5) this.playImpactSound(Math.min(a.mass, b.mass), Math.abs(relVx));
            }
          } else {
            const nz = dz >= 0 ? 1 : -1;
            const sep = oz / invSum;
            a.z -= nz * sep * invMassA;
            b.z += nz * sep * invMassB;
            const relVz = b.vz - a.vz;
            if (relVz * nz < 0) {
              const jImp = (-(1 + 0.30) * (relVz * nz)) / invSum;
              a.vz -= nz * jImp * invMassA;
              b.vz += nz * jImp * invMassB;
              if (!a.anchored) a.angYaw += (Math.random() - 0.5) * 0.24;
              if (!b.anchored) b.angYaw += (Math.random() - 0.5) * 0.24;
            }
          }
        }
      }
    }

    // Overboard tumbling -> sea impact 2.5D splash geyser -> sinking
    for (let i = this.overboardBodies.length - 1; i >= 0; i--) {
      const ob = this.overboardBodies[i];
      ob.wVel.y -= 16.5 * dt;
      ob.wPos.addScaledVector(ob.wVel, dt);

      const rotStep = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(ob.wAng.x * dt, ob.wAng.y * dt, ob.wAng.z * dt)
      );
      ob.group.quaternion.premultiply(rotStep);

      const seaY = evaluateOceanHeight(ob.wPos.x, ob.wPos.z, time, rogue);
      if (!ob.splashed && ob.wPos.y <= seaY + ob.hy * 0.5) {
        ob.splashed = true;
        this.spawnSplash(ob.wPos.x, seaY, ob.wPos.z, Math.min(2.5, 0.8 + ob.mass * 0.16), 36);
        this.triggerOceanRing(ob.wPos.x, ob.wPos.z, Math.min(1.7, 0.8 + ob.mass * 0.1));
        this.playImpactSound(ob.mass * 1.4, 8.5);
        ob.wVel.y *= -0.15;
        ob.wVel.x *= 0.35;
        ob.wVel.z *= 0.35;
        ob.wAng.multiplyScalar(0.35);
      }

      if (ob.splashed) {
        ob.seaAge += dt;
        const targetFloat = seaY - Math.max(0, ob.seaAge - 1.4) * 2.4;
        ob.wVel.y += (targetFloat - ob.wPos.y) * 5.2 * dt;
        ob.wVel.multiplyScalar(Math.exp(-2.4 * dt));
        ob.wAng.multiplyScalar(Math.exp(-1.8 * dt));
        if (ob.seaAge > 6.5) {
          this.scene.remove(ob.group);
          this.overboardBodies.splice(i, 1);
          continue;
        }
      }

      ob.group.position.copy(ob.wPos);
    }

    this.recycleCargo(dt);
  }

  resolveVehicleCollisions(vehicle) {
    for (const obs of DECK_OBSTACLES) {
      if (vehicle.y > obs.topY - 0.15 || vehicle.y + 1.9 < (obs.minY ?? -99)) continue;
      for (const sphere of vehicle.spheres) {
        const cx = THREE.MathUtils.clamp(sphere.x, obs.x0, obs.x1);
        const cz = THREE.MathUtils.clamp(sphere.z, obs.z0, obs.z1);
        const dx = sphere.x - cx;
        const dz = sphere.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < sphere.r * sphere.r) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dx / dist;
          const nz = dz / dist;
          const push = sphere.r - dist;
          vehicle.x += nx * push;
          vehicle.z += nz * push;
          const vn = vehicle.vx * nx + vehicle.vz * nz;
          if (vn < 0) {
            vehicle.vx -= nx * vn * 1.25;
            vehicle.vz -= nz * vn * 1.25;
          }
          vehicle.syncSpheres();
        }
      }
    }

    for (const b of this.deckBodies) {
      if (vehicle.y > b.y + b.hy + 0.25 || vehicle.y + 1.8 < b.y - b.hy) continue;
      for (const sphere of vehicle.spheres) {
        const cx = THREE.MathUtils.clamp(sphere.x, b.x - b.hx, b.x + b.hx);
        const cz = THREE.MathUtils.clamp(sphere.z, b.z - b.hz, b.z + b.hz);
        const dx = sphere.x - cx;
        const dz = sphere.z - cz;
        const distSq = dx * dx + dz * dz;
        if (distSq < sphere.r * sphere.r) {
          const dist = Math.sqrt(distSq) || 0.001;
          const nx = dist > 0.001 ? dx / dist : Math.sign(vehicle.x - b.x) || 1;
          const nz = dist > 0.001 ? dz / dist : 0;
          const push = sphere.r - dist;

          const vehMass = 2.1;
          const invB = b.anchored ? 0 : 1 / b.mass;
          const invV = 1 / vehMass;
          const ratioV = invV / (invV + invB);
          const ratioB = invB / (invV + invB);

          vehicle.x += nx * push * ratioV;
          vehicle.z += nz * push * ratioV;
          b.x -= nx * push * ratioB;
          b.z -= nz * push * ratioB;

          const relVx = vehicle.vx - b.vx;
          const relVz = vehicle.vz - b.vz;
          const relVn = relVx * nx + relVz * nz;
          if (relVn < 0) {
            const jImp = (-(1 + 0.35) * relVn) / (invV + invB);
            vehicle.vx += nx * jImp * invV;
            vehicle.vz += nz * jImp * invV;
            if (!b.anchored) {
              b.vx -= nx * jImp * invB;
              b.vz -= nz * jImp * invB;
            }
            if (Math.abs(relVn) > 3.5) {
              this.playImpactSound(1.2, Math.abs(relVn));
            }
          }
          vehicle.syncSpheres();
        }
      }
    }
  }
}
