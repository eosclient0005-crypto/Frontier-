/* Input + camera rigs.
   Two ways to experience the level:
     · CINEMATIC — a slow dolly through the basin, framed like the concept art
     · WALK      — first-person stroll on the dry seabed (pointer lock + WASD)
   Toggle with F. */

import * as THREE from 'three';
import { heightAt } from '../world/terrain.js';

export class Input {
  constructor(el) {
    this.el = el;
    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0, down: false };
    this.locked = false;
    this.onLockChange = null;

    window.addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());

    el.addEventListener('mousedown', () => {
      this.mouse.down = true;
      if (this.wantLock) el.requestPointerLock?.();
    });
    window.addEventListener('mouseup', () => (this.mouse.down = false));
    window.addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.mouse.dx += e.movementX || 0;
        this.mouse.dy += e.movementY || 0;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === el;
      this.onLockChange?.(this.locked);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  consumeMouse() {
    const m = { dx: this.mouse.dx, dy: this.mouse.dy };
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return m;
  }
  axis() {
    const k = this.keys;
    return {
      f: (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0),
      r: (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0),
      sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
      up: (k.has('Space') ? 1 : 0) - (k.has('ControlLeft') ? 1 : 0),
    };
  }
}

/** Slow, art-directed tour around the basin. */
export class CinematicRig {
  constructor(camera) {
    this.camera = camera;
    this.t = 0;
    this.lookAt = new THREE.Vector3(0, 4, -20);
    this.pos = new THREE.Vector3(0, 3.2, 40);
    this.drift = 0;
  }
  update(dt) {
    this.t += dt;
    const t = this.t * 0.045;
    // a long elliptical promenade, rising and falling, always nudging inward
    const ang = t + 2.25;
    const rad = 56 - Math.sin(this.t * 0.07) * 12;
    const px = Math.sin(ang) * rad + Math.sin(this.t * 0.11) * 4;
    const pz = Math.cos(ang) * rad;
    const py = 2.4 + Math.sin(this.t * 0.09) * 1.5 + Math.sin(this.t * 0.21) * 0.4;
    this.pos.set(px, Math.max(py, heightAt(px, pz) + 1.6), pz);

    this.drift += dt;
    const look = new THREE.Vector3(
      Math.sin(this.t * 0.05) * 22,
      6 + Math.sin(this.t * 0.08) * 4,
      -46 + Math.cos(this.t * 0.037) * 18
    );

    // ease the camera through the water without jitter
    this.camera.position.lerp(this.pos, 1 - Math.pow(0.001, dt));
    this.lookAt.lerp(look, 1 - Math.pow(0.0025, dt));
    this.camera.lookAt(this.lookAt);
    this.camera.rotateZ(Math.sin(this.t * 0.13) * 0.012);
  }
}

/** First-person walker with gentle buoyancy, so it feels like thick water-air. */
export class WalkRig {
  constructor(camera, input) {
    this.camera = camera;
    this.input = input;
    this.yaw = 0;
    this.pitch = -0.04;
    this.vel = new THREE.Vector3();
    this.pos = new THREE.Vector3(0, 0, 34);
    this.bob = 0;
    this.switchTo(this.pos);
  }
  switchTo(p) {
    this.pos.set(p.x, heightAt(p.x, p.z) + 1.7, p.z);
    this.vel.set(0, 0, 0);
  }
  update(dt) {
    const { dx, dy } = this.input.consumeMouse();
    this.yaw -= dx * 0.0022;
    this.pitch -= dy * 0.0022;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.35, 1.2);

    const a = this.input.axis();
    const speed = a.sprint ? 13.5 : 6.2;
    const fwd = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3()
      .addScaledVector(fwd, a.f)
      .addScaledVector(right, a.r);
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

    // heavy, water-like acceleration
    const accel = 1 - Math.pow(0.0009, dt);
    this.vel.x += (wish.x - this.vel.x) * accel;
    this.vel.z += (wish.z - this.vel.z) * accel;

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const ground = heightAt(this.pos.x, this.pos.z) + 1.7;
    const eye = ground + Math.sin(this.bob) * 0.035;
    this.bob += (Math.hypot(this.vel.x, this.vel.z) * 0.9 + 0.6) * dt;
    this.pos.y += (eye - this.pos.y) * (1 - Math.pow(0.0002, dt));

    this.camera.position.copy(this.pos);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
    this.camera.rotateZ(Math.sin(this.bob * 0.5) * 0.006);
  }
}
