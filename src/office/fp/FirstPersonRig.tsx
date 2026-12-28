/**
 * First- and third-person camera + controls ("Entrar no escritório").
 *
 *  - Owns a perspective camera that becomes R3F's default camera while first person is on;
 *    the isometric orthographic camera (CameraRig) is restored when leaving.
 *  - WASD / arrows move and turn, Shift runs, Space jumps, mouse looks (Pointer Lock), Esc leaves.
 *  - C pulls the camera back behind the player (third person) or into its eyes again; the wheel
 *    sets the distance, and walls and tall props push the camera closer.
 *  - V near an agent: the camera moves into the agent's eyes, looking at its monitor
 *    (AgentMonitor draws the live task / tool / log there). V again returns to the player.
 *  - Every switch is a 0.5 s blend: overview ⇄ player eyes is a "dolly zoom" from the
 *    isometric framing down to eye level; player ⇄ agent is a position/rotation/FOV blend.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { canChatWith } from '../../../shared/chat.ts';
import { isTypingTarget } from '../../app/hooks.ts';
import { useOfficeStore, type TeleportTarget } from '../../state/store.ts';
import { cameraFree } from '../building/plan.ts';
import { building } from '../building/runtime.ts';
import { FLOOR } from '../layout.ts';
import { useScene } from '../runtime.ts';
import { damp } from '../util/random.ts';
import { agentLook, FALLBACK_EYE, type AgentLook } from './agentAnchor.ts';
import { buildingWorld, enterPlayer, playerLevel, settlePlayer, syncStorey, teleportPlayer, walkable } from './place.ts';
import { applyLook, EYE_HEIGHT, jump, pickNearby, stepPlayer, type MoveInput } from './player.ts';
import { BOOM, easeInOut, fp, TRANSITION_S } from './runtime.ts';

const FOV_PLAYER = 72;
const FOV_AGENT = 64;
/** Distance of the overview camera at the start of the dolly (meters). */
const OVERVIEW_DIST = 140;
/** Focus distance in front of the eyes at the end of the dolly. */
const EYE_FOCUS = 3;
const TURN_SPEED = 2.2; // rad/s with the arrow keys
const AGENT_LOOK_LIMIT = { yaw: 0.7, pitch: 0.45 };

interface Pose {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  fov: number;
}

const newPose = (): Pose => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: FOV_PLAYER });

/** Set by code that releases the mouse on purpose (e.g. to type in the chat) so the unlock doesn't exit. */
export const pointerLockGuard = { keepViewOnUnlock: false };

/** The rig on screen. A replaced canvas is torn down late: its cleanup must not touch the new one. */
let owner: symbol | null = null;

/** How far behind the head the camera can go along `back`, up to `want`. */
function boomLength(head: THREE.Vector3, back: THREE.Vector3, want: number): number {
  const p = fp.player;
  const world = building.on ? buildingWorld() : null;
  const STEP = 0.12;
  for (let d = STEP; d <= want; d += STEP) {
    const x = head.x + back.x * d;
    const y = head.y + back.y * d;
    const z = head.z + back.z * d;
    // the open office has two walls and no ceiling
    const free = world ? cameraFree(world, p, x, y + building.base, z) : x > FLOOR.minX + 0.2 && z > FLOOR.minZ + 0.2 && y > 0.2;
    if (!free) return d - STEP;
  }
  return want;
}

export function FirstPersonRig() {
  const { crowd, building: closed } = useScene();
  const set = useThree((s) => s.set);
  const get = useThree((s) => s.get);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const viewMode = useOfficeStore((s) => s.viewMode);
  const viewAgentKey = useOfficeStore((s) => s.viewAgentKey);
  const [ortho] = useState(() => get().camera as THREE.OrthographicCamera);
  const [persp] = useState(() => new THREE.PerspectiveCamera(FOV_PLAYER, 1, 0.05, 600));
  const keys = useRef(new Set<string>());
  const from = useRef<Pose>(newPose());
  const exitEye = useRef<Pose>(newPose());
  const head = useRef<{ key: string; obj: THREE.Object3D } | null>(null);
  const hiddenHead = useRef<THREE.Object3D | null>(null);
  /** Space was pressed since the last frame: a quick tap counts, and holding the key does not bounce. */
  const wantsJump = useRef(false);
  const tmp = useMemo(
    () => ({
      eye: newPose(),
      agent: newPose(),
      look: { onDesk: false, screens: [], focus: new THREE.Vector3() } as AgentLook,
      v: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      back: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      qi: new THREE.Quaternion(),
      e: new THREE.Euler(0, 0, 0, 'YXZ'),
      m: new THREE.Matrix4(),
    }),
    [],
  );

  /* ------------------------------ life of the scene -------------------------- */
  // Switching the building, the theme or the quality replaces the whole canvas. The player stays
  // where it was (or on the closest free spot), and keeps walking if it was walking.
  useEffect(() => {
    const me = Symbol('rig');
    owner = me;
    const canvas = gl.domElement;
    const { building: b, theme, quality } = useOfficeStore.getState().settings;
    building.on = closed;
    if (!closed) {
      building.base = 0;
      building.outside = false;
    }
    fp.phase = 'off';
    fp.agentKey = null;
    fp.look = null;
    const walking = useOfficeStore.getState().viewMode !== 'overview';
    settlePlayer(walking);
    if (walking) {
      if (closed) syncStorey();
      set({ camera: persp });
      fp.phase = 'fp';
    }
    return () => {
      if (hiddenHead.current) hiddenHead.current.visible = true;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      const st = useOfficeStore.getState();
      const now = st.settings;
      const replaced = now.building !== b || now.theme !== theme || now.quality !== quality;
      if (replaced && st.viewMode === 'agentView') st.setView('firstPerson');
      if (owner !== me) return;
      owner = null;
      fp.phase = 'off';
      fp.agentKey = null;
      if (!replaced && st.viewMode !== 'overview') st.setView('overview');
    };
  }, [closed, gl, persp, set]);

  /* ------------------------------ mode changes ------------------------------ */
  useEffect(() => {
    const snapshot = (into: Pose) => {
      into.pos.copy(persp.position);
      into.quat.copy(persp.quaternion);
      into.fov = persp.fov;
    };
    if (viewMode === 'overview') {
      if (fp.phase !== 'off' && fp.phase !== 'exit') {
        snapshot(exitEye.current);
        fp.phase = 'exit';
        fp.t = 0;
        // back to the view that matches where the player is
        if (building.on) useOfficeStore.getState().setWholeBuilding(building.outside);
      }
      if (document.pointerLockElement === gl.domElement) {
        pointerLockGuard.keepViewOnUnlock = true;
        document.exitPointerLock();
      }
      return;
    }
    if (viewMode === 'firstPerson') {
      if (fp.phase === 'off' || fp.phase === 'exit') {
        if (fp.phase === 'off') {
          // Start from the isometric framing: make the perspective camera the default.
          persp.position.copy(ortho.position);
          persp.quaternion.copy(ortho.quaternion);
          set({ camera: persp });
        }
        enterPlayer();
        fp.phase = 'enter';
        fp.t = 0;
      } else if (fp.phase === 'agent' || fp.phase === 'toAgent') {
        snapshot(from.current);
        fp.phase = 'fromAgent';
        fp.t = 0;
      }
      requestLock(gl.domElement);
      return;
    }
    // agentView
    if (viewAgentKey && fp.phase !== 'off' && fp.phase !== 'exit') {
      snapshot(from.current);
      fp.agentKey = viewAgentKey;
      fp.lookYaw = 0;
      fp.lookPitch = 0;
      fp.phase = 'toAgent';
      fp.t = 0;
    }
  }, [viewMode, viewAgentKey, gl, ortho, persp, set]);

  // Teleport (building view). Requests made before this scene existed are ignored.
  const teleport = useOfficeStore((s) => s.teleport);
  const handledTeleport = useRef(teleport?.nonce ?? 0);
  useEffect(() => {
    if (!teleport || teleport.nonce === handledTeleport.current) return;
    handledTeleport.current = teleport.nonce;
    if (building.on && fp.phase === 'fp') teleportPlayer(teleport.to);
  }, [teleport]);

  /* ------------------------------ input ------------------------------------- */
  useEffect(() => {
    const canvas = gl.domElement;
    // Only the end of this canvas's own lock is an "Esc": a canvas that is replaced also loses its lock.
    let held = false;
    useOfficeStore.getState().setPointerLocked(document.pointerLockElement === canvas);
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      const st = useOfficeStore.getState();
      st.setPointerLocked(locked);
      if (locked) {
        held = true;
        pointerLockGuard.keepViewOnUnlock = false;
      } else if (held) {
        held = false;
        keys.current.clear();
        if (pointerLockGuard.keepViewOnUnlock) pointerLockGuard.keepViewOnUnlock = false;
        else if (st.viewMode !== 'overview') st.setView('overview'); // Esc
      }
    };
    const onClick = () => {
      if (useOfficeStore.getState().viewMode !== 'overview' && document.pointerLockElement !== canvas) requestLock(canvas);
    };
    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== canvas) return;
      if (fp.phase === 'fp') applyLook(fp.player, e.movementX, e.movementY);
      else if (fp.phase === 'agent') {
        fp.lookYaw = THREE.MathUtils.clamp(fp.lookYaw - e.movementX * 0.002, -AGENT_LOOK_LIMIT.yaw, AGENT_LOOK_LIMIT.yaw);
        fp.lookPitch = THREE.MathUtils.clamp(fp.lookPitch - e.movementY * 0.002, -AGENT_LOOK_LIMIT.pitch, AGENT_LOOK_LIMIT.pitch);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const st = useOfficeStore.getState();
      if (st.viewMode === 'overview' || e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
      keys.current.add(e.code);
      if (e.code === 'Space' && !e.repeat && fp.phase === 'fp') wantsJump.current = true;
      if (e.code === 'KeyV' && !e.repeat) {
        e.preventDefault();
        if (st.viewMode === 'agentView') st.setView('firstPerson');
        else if (st.nearbyKey) st.setView('agentView', st.nearbyKey);
      }
      if (e.code === 'KeyC' && !e.repeat && st.viewMode === 'firstPerson') {
        e.preventDefault();
        st.updateSettings({ thirdPerson: !st.settings.thirdPerson });
      }
      if (e.code === 'KeyE' && !e.repeat) {
        const target = st.viewMode === 'agentView' ? st.viewAgentKey : st.nearbyKey;
        const targetAgent = target ? st.agents[target] : undefined;
        if (target && targetAgent && canChatWith(targetAgent, st.connection.mode, st.chatProviders)) {
          e.preventDefault();
          keys.current.clear();
          st.openChat(target);
          // Free the mouse so you can type; this is not "Esc", so stay in first person.
          if (document.pointerLockElement === canvas) {
            pointerLockGuard.keepViewOnUnlock = true;
            document.exitPointerLock();
          }
          return;
        }
      }
      const to = building.on && st.viewMode === 'firstPerson' && !e.repeat ? teleportKey(e.code) : null;
      if (to !== null) {
        e.preventDefault();
        st.teleportTo(to);
      }
      if (MOVE_CODES.has(e.code)) e.preventDefault();
    };
    const onKeyUp = (e: KeyboardEvent) => keys.current.delete(e.code);
    const onBlur = () => keys.current.clear();
    const onWheel = (e: WheelEvent) => {
      const st = useOfficeStore.getState();
      if (st.viewMode !== 'firstPerson' || !st.settings.thirdPerson) return;
      e.preventDefault();
      fp.zoom = THREE.MathUtils.clamp(fp.zoom * Math.exp(e.deltaY * 0.001), BOOM.min, BOOM.max);
    };
    document.addEventListener('pointerlockchange', onLockChange);
    canvas.addEventListener('click', onClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    document.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      canvas.removeEventListener('click', onClick);
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [gl]);

  /* ------------------------------ helpers ------------------------------------ */
  /** The player's eyes, or behind and above its shoulder by `fp.boom` meters. */
  const eyePose = (out: Pose, dt: number) => {
    const p = fp.player;
    out.pos.set(p.x, p.y + p.air - building.base + EYE_HEIGHT, p.z);
    tmp.e.set(p.pitch, p.yaw + Math.PI, 0, 'YXZ');
    out.quat.setFromEuler(tmp.e);
    const third = useOfficeStore.getState().settings.thirdPerson;
    if (third || fp.boom > 0.01) {
      const back = tmp.back.set(0, 0.16, 1).normalize().applyQuaternion(out.quat);
      const room = third ? boomLength(out.pos, back, fp.zoom) : 0;
      // out of a wall at once, back to the full distance smoothly
      fp.boom = third && room < fp.boom ? room : damp(fp.boom, room, 9, dt);
      out.pos.addScaledVector(back, fp.boom);
    } else fp.boom = 0;
    out.fov = FOV_PLAYER;
    return out;
  };

  /** Agent eyes looking at its monitor (or floating panel). False if the agent is gone. */
  const agentPose = (out: Pose): boolean => {
    const key = fp.agentKey;
    const sim = key ? crowd.get(key) : undefined;
    if (!key || !sim) return false;
    if (!head.current || head.current.key !== key || !head.current.obj.parent) {
      const obj = scene.getObjectByName(`head:${key}`);
      head.current = obj ? { key, obj } : null;
    }
    const eye = tmp.v;
    if (head.current) head.current.obj.getWorldPosition(eye);
    else eye.set(sim.x, FALLBACK_EYE, sim.z);
    // just in front of the face, slightly lowered towards the eyes
    eye.x += Math.sin(sim.yaw) * 0.04;
    eye.z += Math.cos(sim.yaw) * 0.04;
    eye.y -= 0.02;
    const look = agentLook(sim, eye, tmp.look);
    fp.look = look;
    const d = tmp.dir.copy(look.focus).sub(eye).normalize();
    const yaw = Math.atan2(-d.x, -d.z) + fp.lookYaw;
    const pitch = Math.asin(THREE.MathUtils.clamp(d.y, -1, 1)) + fp.lookPitch;
    tmp.e.set(pitch, yaw, 0, 'YXZ');
    out.pos.copy(eye);
    out.quat.setFromEuler(tmp.e);
    out.fov = FOV_AGENT;
    return true;
  };

  /** k = 0: isometric framing, k = 1: `eye`. A dolly that keeps the framing shrinking monotonically. */
  const overviewBlend = (k: number, eye: Pose) => {
    const controls = get().controls as unknown as { target?: THREE.Vector3 } | null;
    const target = controls?.target ? controls.target.clone() : new THREE.Vector3(0, 0.5, 0);
    const dir0 = tmp.v.copy(ortho.position).sub(target).normalize();
    const fwd = tmp.dir.set(0, 0, -1).applyQuaternion(eye.quat);
    const back = tmp.v2.copy(fwd).negate();
    tmp.q.setFromUnitVectors(dir0, back);
    tmp.qi.identity().slerp(tmp.q, k);
    const dir = dir0.clone().applyQuaternion(tmp.qi);
    const h0 = (ortho.top - ortho.bottom) / Math.max(ortho.zoom, 1e-3);
    const hf = 2 * EYE_FOCUS * Math.tan(THREE.MathUtils.degToRad(eye.fov) / 2);
    const dist = Math.exp(THREE.MathUtils.lerp(Math.log(OVERVIEW_DIST), Math.log(EYE_FOCUS), k));
    const h = Math.exp(THREE.MathUtils.lerp(Math.log(h0), Math.log(hf), k));
    const focus = target.lerp(tmp.v2.copy(eye.pos).addScaledVector(fwd, EYE_FOCUS), k);
    persp.position.copy(focus).addScaledVector(dir, dist);
    persp.up.set(0, 1, 0);
    persp.lookAt(focus);
    persp.fov = THREE.MathUtils.radToDeg(2 * Math.atan(h / (2 * dist)));
    persp.near = Math.max(0.05, dist * 0.2);
    persp.far = dist + 160;
  };

  const applyPose = (a: Pose, b: Pose | null, k: number) => {
    if (b) {
      persp.position.lerpVectors(a.pos, b.pos, k);
      persp.quaternion.slerpQuaternions(a.quat, b.quat, k);
      persp.fov = THREE.MathUtils.lerp(a.fov, b.fov, k);
    } else {
      persp.position.copy(a.pos);
      persp.quaternion.copy(a.quat);
      persp.fov = a.fov;
    }
    persp.near = 0.05;
    persp.far = building.on ? 400 : 200;
  };

  const setHeadHidden = (hide: boolean) => {
    // Hide the agent's whole body (the head's parent), not just the head: from inside its eyes
    // its shoulders and arms would otherwise fill the edge of the view.
    const obj = hide ? (head.current?.obj.parent ?? head.current?.obj ?? null) : null;
    if (hiddenHead.current && hiddenHead.current !== obj) {
      hiddenHead.current.visible = true;
      hiddenHead.current = null;
    }
    if (obj && obj.visible) {
      obj.visible = false;
      hiddenHead.current = obj;
    }
  };

  /* ------------------------------ frame ------------------------------------- */
  useFrame((_, deltaRaw) => {
    if (fp.phase === 'off') return;
    const dt = Math.min(deltaRaw, 0.1);
    const st = useOfficeStore.getState();
    const p = fp.player;

    // Bodies the player collides with / can interact with.
    // On the stairs or outside there is nobody to bump into.
    const alone = building.on && (building.outside || Math.abs(p.y - building.base) > 0.6);
    const bodies = alone ? [] : crowd.list().filter((s) => !s.leaving && s.state !== 'disconnected' && s.fade > 0.3 && s.phase !== 'gone');

    if (fp.phase === 'fp') {
      const k = keys.current;
      const input: MoveInput = {
        forward: (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0),
        strafe: (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0),
        run: k.has('ShiftLeft') || k.has('ShiftRight'),
      };
      if (wantsJump.current) jump(p);
      wantsJump.current = false;
      const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
      const tilt = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
      if (turn || tilt) applyLook(p, -turn * TURN_SPEED * dt / 0.0022, -tilt * TURN_SPEED * 0.6 * dt / 0.0022);
      stepPlayer(p, input, dt, walkable(), bodies);
      if (building.on) syncStorey();
      const near = pickNearby(p, bodies);
      st.setNearby(near ? near.key : null);
    } else {
      p.speed = 0;
    }

    const eye = eyePose(tmp.eye, dt);
    fp.t += dt;
    const k = easeInOut(fp.t / TRANSITION_S);
    const done = fp.t >= TRANSITION_S;

    switch (fp.phase) {
      case 'enter':
        overviewBlend(k, eye);
        if (done) fp.phase = 'fp';
        break;
      case 'fp':
        applyPose(eye, null, 1);
        break;
      case 'toAgent': {
        if (!agentPose(tmp.agent)) {
          st.setView('firstPerson');
          break;
        }
        applyPose(from.current, tmp.agent, k);
        if (done) fp.phase = 'agent';
        break;
      }
      case 'agent':
        if (!agentPose(tmp.agent)) {
          st.setView('firstPerson');
          break;
        }
        applyPose(tmp.agent, null, 1);
        break;
      case 'fromAgent':
        applyPose(from.current, eye, k);
        if (done) {
          fp.phase = 'fp';
          fp.agentKey = null;
          fp.look = null;
        }
        break;
      case 'exit':
        overviewBlend(1 - k, exitEye.current);
        if (done) {
          fp.phase = 'off';
          fp.agentKey = null;
          fp.look = null;
          set({ camera: ortho });
        }
        break;
    }
    // The viewed agent's head would fill the screen: hide it once the camera is close to it.
    setHeadHidden((fp.phase === 'agent' || (fp.phase === 'toAgent' && k > 0.55) || (fp.phase === 'fromAgent' && k < 0.45)) && !!fp.agentKey);

    const size = get().size;
    persp.aspect = size.width / Math.max(1, size.height);
    persp.updateProjectionMatrix();
  });

  return null;
}

const MOVE_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

/** 1-9: storey · 0: outside · Page Up / Page Down: one storey up / down. */
function teleportKey(code: string): TeleportTarget | null {
  const levels = building.ids.length;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code);
  if (digit) {
    const n = Number(digit[1]);
    return n === 0 ? 'outside' : n <= levels ? n - 1 : null;
  }
  const level = playerLevel();
  if (code === 'PageUp') return building.outside ? 0 : level + 1 < levels ? level + 1 : null;
  if (code === 'PageDown') return building.outside ? null : level > 0 ? level - 1 : 'outside';
  return null;
}

function requestLock(el: HTMLCanvasElement) {
  try {
    const r = el.requestPointerLock() as unknown;
    if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(() => {});
  } catch {
    // Pointer lock unavailable (embedded / automation): arrows still turn the camera.
  }
}
