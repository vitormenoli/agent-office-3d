/**
 * First-person camera + controls ("Entrar no escritório").
 *
 *  - Owns a perspective camera that becomes R3F's default camera while first person is on;
 *    the isometric orthographic camera (CameraRig) is restored when leaving.
 *  - WASD / arrows move and turn, Shift runs, mouse looks (Pointer Lock), Esc leaves.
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
import { storeyIndex } from '../../state/floors.ts';
import { useOfficeStore, type TeleportTarget } from '../../state/store.ts';
import { ARRIVAL_OUTSIDE, arrivalAt, isOutside, STOREY, surfaceAt } from '../building/plan.ts';
import { building, setBase } from '../building/runtime.ts';
import { activeTheme } from '../materials.ts';
import { useScene } from '../runtime.ts';
import { agentLook, FALLBACK_EYE, type AgentLook } from './agentAnchor.ts';
import { applyLook, createPlayer, EYE_HEIGHT, pickNearby, stepPlayer, type MoveInput, type Walkable } from './player.ts';
import { easeInOut, fp, TRANSITION_S } from './runtime.ts';
import { getNavGrid } from '../nav/index.ts';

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

/** The building as the player walks it: offices, stairs and grounds. */
const buildingWalk: Walkable = {
  isWalkable: (x, z) => surfaceAt(buildingWorld(), x, z, fp.player.y) !== null,
  moved: (x, z) => {
    fp.player.y = surfaceAt(buildingWorld(), x, z, fp.player.y) ?? fp.player.y;
  },
};
const buildingWorld = () => ({ theme: activeTheme(), levels: building.ids.length, office: getNavGrid() });

/** Storey the player is on (the nearest one while on the stairs). */
const playerLevel = () => THREE.MathUtils.clamp(Math.round(fp.player.y / STOREY), 0, Math.max(0, building.ids.length - 1));

/** The player's storey becomes the one drawn at world y = 0; the eyes move with it, so nothing jumps. */
function syncStorey(): void {
  building.outside = isOutside(fp.player.x, fp.player.z);
  const level = playerLevel();
  setBase(level * STOREY);
  if (building.ids[level] !== undefined) useOfficeStore.getState().visitFloor(building.ids[level], building.outside);
}

function placePlayer(to: TeleportTarget): void {
  const at = to === 'outside' ? ARRIVAL_OUTSIDE : arrivalAt(THREE.MathUtils.clamp(to, 0, Math.max(0, building.ids.length - 1)));
  Object.assign(fp.player, { ...at, pitch: to === 'outside' ? 0.12 : -0.08, speed: 0 });
  syncStorey();
}

/** Entering: at the gate from the view of the whole building, else on the floor on screen. */
function startPosition(): void {
  const st = useOfficeStore.getState();
  if (building.on) {
    const level = storeyIndex(building.ids, st.floor);
    if (st.wholeBuilding) placePlayer('outside');
    else if (building.outside || playerLevel() !== level || !buildingWalk.isWalkable(fp.player.x, fp.player.z)) placePlayer(level);
    else syncStorey();
  } else if (fp.player.y !== 0 || !getNavGrid().isWalkable(fp.player.x, fp.player.z)) Object.assign(fp.player, createPlayer());
}

export function FirstPersonRig() {
  const { crowd } = useScene();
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
  const tmp = useMemo(
    () => ({
      eye: newPose(),
      agent: newPose(),
      look: { onDesk: false, screens: [], focus: new THREE.Vector3() } as AgentLook,
      v: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      dir: new THREE.Vector3(),
      q: new THREE.Quaternion(),
      qi: new THREE.Quaternion(),
      e: new THREE.Euler(0, 0, 0, 'YXZ'),
      m: new THREE.Matrix4(),
    }),
    [],
  );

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
        startPosition();
        fp.phase = 'enter';
        fp.entered = true;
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
    if (building.on && fp.phase === 'fp') placePlayer(teleport.to);
  }, [teleport]);

  /* ------------------------------ input ------------------------------------- */
  useEffect(() => {
    const canvas = gl.domElement;
    const onLockChange = () => {
      const locked = document.pointerLockElement === canvas;
      const st = useOfficeStore.getState();
      st.setPointerLocked(locked);
      if (!locked) {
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
      if (e.code === 'KeyV' && !e.repeat) {
        e.preventDefault();
        if (st.viewMode === 'agentView') st.setView('firstPerson');
        else if (st.nearbyKey) st.setView('agentView', st.nearbyKey);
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
    document.addEventListener('pointerlockchange', onLockChange);
    canvas.addEventListener('click', onClick);
    document.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerlockchange', onLockChange);
      canvas.removeEventListener('click', onClick);
      document.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [gl]);

  // Leaving the office page while in first person: restore everything.
  useEffect(
    () => () => {
      if (hiddenHead.current) hiddenHead.current.visible = true;
      if (document.pointerLockElement === gl.domElement) {
        pointerLockGuard.keepViewOnUnlock = true;
        document.exitPointerLock();
      }
      fp.phase = 'off';
      fp.agentKey = null;
      const st = useOfficeStore.getState();
      if (st.viewMode !== 'overview') st.setView('overview');
    },
    [gl],
  );

  /* ------------------------------ helpers ------------------------------------ */
  const eyePose = (out: Pose) => {
    const p = fp.player;
    out.pos.set(p.x, p.y - building.base + EYE_HEIGHT, p.z);
    tmp.e.set(p.pitch, p.yaw + Math.PI, 0, 'YXZ');
    out.quat.setFromEuler(tmp.e);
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
      const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
      const tilt = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
      if (turn || tilt) applyLook(p, -turn * TURN_SPEED * dt / 0.0022, -tilt * TURN_SPEED * 0.6 * dt / 0.0022);
      stepPlayer(p, input, dt, building.on ? buildingWalk : getNavGrid(), bodies);
      if (building.on) syncStorey();
      const near = pickNearby(p, bodies);
      st.setNearby(near ? near.key : null);
    } else {
      p.speed = 0;
    }

    const eye = eyePose(tmp.eye);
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
