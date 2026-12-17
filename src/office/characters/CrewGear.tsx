/**
 * Faces, hair, beards, clothing and tools of the crew designs (see CREW_DESIGNS in look.ts):
 * original Nordic-inspired characters, one per role. Everyone shares the same kit (leather belt,
 * round brooch, bracers, fur-cuffed boots, tunic skirt) so the six read as one team.
 */
import type { ReactNode } from 'react';
import * as THREE from 'three';
import type { CrewLook } from '../../../shared/crew.ts';
import { ARM_LEN, charGeo, HEAD_OFFSET, HEAD_R, SHOULDER_X, SHOULDER_Y } from './geometry.ts';
import type { CrewDesign } from './look.ts';

export interface GearMats {
  skin: THREE.Material;
  hair: THREE.Material;
  shirt: THREE.Material;
  dark: THREE.Material;
  white: THREE.Material;
  paper: THREE.Material;
  book: THREE.Material;
  cloth: THREE.Material;
  leather: THREE.Material;
  metal: THREE.Material;
}

let cache: ReturnType<typeof create> | null = null;
function create() {
  // Open partial cylinders, centered on the back (cloak) or the front (apron).
  const cloak = new THREE.CylinderGeometry(0.21, 0.31, 0.56, 20, 1, true, Math.PI * 0.55, Math.PI * 0.9);
  const apron = new THREE.CylinderGeometry(0.212, 0.245, 0.46, 16, 1, true, -Math.PI * 0.3, Math.PI * 0.6);
  const vest = new THREE.CylinderGeometry(0.206, 0.212, 0.36, 22, 1, true, 0.42, Math.PI * 2 - 0.84);
  const skirt = new THREE.CylinderGeometry(0.203, 0.25, 0.15, 20, 1, true);
  const band = new THREE.CylinderGeometry(HEAD_R + 0.022, HEAD_R + 0.022, 0.05, 28, 1, true);
  const spike = new THREE.ConeGeometry(0.03, 0.09, 4);
  const disc = new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24);
  const collar = new THREE.TorusGeometry(0.17, 0.055, 8, 20);
  const ring = new THREE.TorusGeometry(0.05, 0.012, 6, 14);
  /** Tapered lock: thick rounded root at the origin, tip pointing down. */
  const profile: [number, number][] = [[0.001, -1.8], [0.5, -0.9], [0.84, -0.3], [0.97, 0], [0.9, 0.3], [0.6, 0.52], [0.001, 0.62]];
  const lock = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 10);
  return { cloak, apron, vest, skirt, band, spike, disc, collar, ring, lock };
}
const gearGeo = () => (cache ??= create());

type V3 = [number, number, number];
const SIDES = [-1, 1] as const;

/** A soft volume (ellipsoid): the building block of hair, beards and fur. */
function Blob({ m, at, size, rot }: { m: THREE.Material; at: V3; size: V3; rot?: V3 }) {
  return <mesh geometry={charGeo().sphere} material={m} position={at} scale={size} rotation={rot} castShadow />;
}
function Lock({ m, at, size, rot }: { m: THREE.Material; at: V3; size: V3; rot?: V3 }) {
  return <mesh geometry={gearGeo().lock} material={m} position={at} scale={size} rotation={rot} castShadow />;
}

/** Jaw, nose, brows and mouth. The eyes stay in Character, which animates them. */
export function Face({ design, mats }: { design: CrewDesign; mats: GearMats }) {
  const g = charGeo();
  const f = design.face;
  const y = HEAD_OFFSET;
  return (
    <>
      {f.jaw > 0 && <Blob m={mats.skin} at={[0, y - 0.115, 0.035]} size={[0.232 * f.jaw, 0.135, 0.205]} />}
      <Blob m={mats.skin} at={[0, y - 0.012, HEAD_R * 0.96]} size={[0.026 * f.nose, 0.024 * f.nose, 0.03 * f.nose]} />
      {SIDES.map((s) => (
        <group key={s}>
          <Blob m={mats.skin} at={[0.252 * s, y - 0.01, 0]} size={[0.03, 0.05, 0.035]} />
          {/* the smirking face lifts one brow */}
          <Blob
            m={mats.hair}
            at={[0.092 * s, y + 0.1 + (f.mouth === 'smirk' && s === 1 ? 0.022 : 0), 0.228]}
            size={[0.05, 0.0125 * f.brow, 0.018]}
            rot={[0, 0.3 * s, f.browTilt * s]}
          />
        </group>
      ))}
      {f.mouth === 'firm' ? (
        <mesh geometry={g.box} material={mats.dark} position={[0, y - 0.078, HEAD_R * 0.955]} scale={[0.058, 0.01, 0.012]} />
      ) : f.mouth === 'smirk' ? (
        <mesh geometry={g.smile} material={mats.dark} position={[0.03, y - 0.066, HEAD_R * 0.96]} rotation={[0, 0.1, Math.PI + 0.45]} scale={[1.25, 0.75, 1]} />
      ) : (
        <mesh geometry={g.smile} material={mats.dark} position={[0, y - 0.06, HEAD_R * 0.965]} rotation={[0, 0, Math.PI]} />
      )}
    </>
  );
}

/** Hair, beard and headwear, attached to the head. */
export function HeadGear({ look, mats }: { look: CrewLook; mats: GearMats }) {
  const g = charGeo();
  const k = gearGeo();
  const h = mats.hair;
  const parts = (): ReactNode => {
    switch (look) {
      case 'strategist': // tousled dark brown hair with a loose fringe, pencil behind the ear
        return (
          <>
            {/* fringe, falling unevenly over the forehead */}
            {([[-0.17, 0.3, 0.06], [-0.1, 0.5, 0.055], [-0.02, 0.6, 0.075], [0.07, 0.55, 0.06], [0.15, 0.1, 0.05]] as V3[]).map(([x, tilt, len]) => (
              <Lock key={x} m={h} at={[x, 0.195, 0.2 - Math.abs(x) * 0.5]} size={[0.055, len, 0.04]} rot={[-0.5, 0, tilt]} />
            ))}
            {/* ruffled crown */}
            {([[-0.12, 0.1, -0.7], [0.02, 0.06, 0.35], [0.13, 0.04, 0.9], [-0.05, -0.08, -0.35], [0.09, -0.1, 0.6]] as V3[]).map(([x, z, tilt]) => (
              <Lock key={`${x}`} m={h} at={[x, 0.235 - Math.abs(x) * 0.25, z]} size={[0.06, 0.06, 0.06]} rot={[Math.PI - 0.55, 0, tilt]} />
            ))}
            {SIDES.map((s) => (
              <group key={s}>
                <Lock m={h} at={[0.235 * s, 0.11, 0.07]} size={[0.04, 0.095, 0.055]} rot={[-0.1, 0, 0.12 * s]} />
                <Lock m={h} at={[0.24 * s, 0.06, -0.05]} size={[0.045, 0.1, 0.08]} rot={[0.1, 0, 0.15 * s]} />
              </group>
            ))}
            {[-0.15, -0.05, 0.05, 0.15].map((x) => (
              <Lock key={x} m={h} at={[x, 0, -0.225 + Math.abs(x) * 0.35]} size={[0.065, 0.11, 0.05]} rot={[0.3, 0, x]} />
            ))}
            <group position={[-0.275, 0.07, 0.04]} rotation={[1.15, 0, 0.12]}>
              <mesh geometry={g.box} material={mats.paper} scale={[0.02, 0.22, 0.02]} />
              <mesh geometry={g.box} material={mats.metal} position={[0, 0.12, 0]} scale={[0.022, 0.03, 0.022]} />
            </group>
          </>
        );
      case 'warrior': // golden hair: crown braid and two thick braids over the shoulders
        return (
          <>
            {Array.from({ length: 15 }, (_, i) => {
              const a = ((i - 7) / 7) * 2.1;
              return <Blob key={i} m={h} at={[Math.sin(a) * 0.235, 0.205 - Math.abs(a) * 0.06, Math.cos(a) * 0.195 + 0.005]} size={[0.045, 0.034, 0.04]} rot={[0, a, i % 2 ? 0.5 : -0.5]} />;
            })}
            {/* parted fringe */}
            <Lock m={h} at={[0.03, 0.195, 0.195]} size={[0.06, 0.115, 0.035]} rot={[-0.45, 0.25, 1.05]} />
            <Lock m={h} at={[-0.02, 0.195, 0.195]} size={[0.055, 0.1, 0.035]} rot={[-0.45, -0.25, -1.05]} />
            {SIDES.map((s) => (
              <group key={s}>
                {/* back of the head, parted into the two braids */}
                <Blob m={h} at={[0.1 * s, 0.01, -0.165]} size={[0.14, 0.215, 0.125]} rot={[0, 0, 0.2 * s]} />
                <Blob m={h} at={[0.185 * s, -0.05, -0.08]} size={[0.085, 0.13, 0.12]} />
                <Blob m={h} at={[0.235 * s, 0.01, 0.02]} size={[0.045, 0.12, 0.085]} />
                {Array.from({ length: 6 }, (_, i) => (
                  <Blob
                    key={i}
                    m={h}
                    at={[(0.238 - i * 0.011) * s, -0.1 - i * 0.057, 0.07 + i * 0.026]}
                    size={[0.06 - i * 0.003, 0.043, 0.052 - i * 0.002]}
                    rot={[0, 0, i % 2 ? 0.5 : -0.5]}
                  />
                ))}
                <mesh geometry={g.mug} material={mats.cloth} position={[0.175 * s, -0.43, 0.212]} scale={[0.85, 0.35, 0.85]} />
                <Lock m={h} at={[0.174 * s, -0.45, 0.215]} size={[0.04, 0.05, 0.035]} />
                <mesh geometry={g.box} material={mats.cloth} position={[0.155 * s, -0.04, 0.212]} rotation={[0, 0.65 * s, 0.25 * s]} scale={[0.085, 0.018, 0.012]} />
              </group>
            ))}
          </>
        );
      case 'scholar': // straight fair hair, chin length at the sides, soft side fringe; quill behind the ear
        return (
          <>
            {Array.from({ length: 11 }, (_, i) => {
              const a = Math.PI * (0.97 + (i / 10) * 1.06); // around the back and sides
              return <Lock key={i} m={h} at={[Math.cos(a) * 0.232, 0.07, Math.sin(a) * 0.205 + 0.01]} size={[0.07, 0.125 + (i % 2) * 0.015, 0.07]} rot={[0, 0, Math.cos(a) * 0.22]} />;
            })}
            {([[-0.15, -0.25, 0.06], [-0.07, 0.35, 0.065], [0.02, 0.55, 0.075], [0.11, 0.5, 0.07]] as V3[]).map(([x, tilt, len]) => (
              <Lock key={x} m={h} at={[x, 0.205, 0.19 - Math.abs(x) * 0.45]} size={[0.07, len, 0.04]} rot={[-0.55, 0, tilt]} />
            ))}
            <Blob m={h} at={[0, 0.17, -0.02]} size={[0.21, 0.12, 0.19]} />
            <group position={[0.3, 0.12, 0.06]} rotation={[-0.75, 0, -0.2]}>
              <Blob m={mats.white} at={[0, 0.12, 0]} size={[0.014, 0.15, 0.045]} />
              <mesh geometry={g.box} material={mats.leather} position={[0, -0.04, 0]} scale={[0.012, 0.08, 0.012]} />
            </group>
          </>
        );
      case 'brawler': // thick ginger hair brushed up and back, sideburns, chin tuft, earring
        return (
          <>
            {[0.9, 0.5, 0.08, -0.38, -0.85, -1.3].flatMap((a, row) =>
              [-0.16, -0.055, 0.055, 0.16].map((x) => {
                const r = Math.sqrt(0.055 - x * x);
                return (
                  <Lock
                    key={`${row}${x}`}
                    m={h}
                    at={[x, Math.cos(a) * r, Math.sin(a) * r]}
                    size={[0.07, 0.095 - row * 0.008, 0.07]}
                    rot={[a + Math.PI - 0.55, 0, x * 2.6]}
                  />
                );
              }),
            )}
            {[-0.14, 0, 0.14].map((x) => (
              <Lock key={x} m={h} at={[x, 0.02, -0.215]} size={[0.08, 0.085, 0.05]} rot={[0.45, 0, x]} />
            ))}
            {SIDES.map((s) => (
              <Lock key={s} m={h} at={[0.238 * s, 0.06, 0.07]} size={[0.03, 0.115, 0.055]} rot={[-0.3, 0, -0.08 * s]} />
            ))}
            <Lock m={h} at={[0, -0.175, 0.215]} size={[0.05, 0.055, 0.035]} rot={[-0.15, 0, 0]} />
            <mesh geometry={k.ring} material={mats.metal} position={[0.275, -0.075, 0]} rotation={[0, Math.PI / 2, 0]} scale={0.6} />
          </>
        );
      case 'chief': // long red mane and a huge layered red beard with gold rings, thin crown band
        return (
          <>
            <mesh geometry={k.band} material={mats.metal} position={[0, 0.165, 0]} scale={[0.88, 0.8, 0.88]} />
            {Array.from({ length: 6 }, (_, i) => {
              const a = (i / 6) * Math.PI * 2;
              return <mesh key={i} geometry={k.spike} material={mats.metal} position={[Math.sin(a) * 0.245, 0.205, Math.cos(a) * 0.245]} />;
            })}
            {SIDES.map((s) => (
              <group key={s}>
                <Blob m={h} at={[0.225 * s, 0.02, -0.05]} size={[0.075, 0.17, 0.14]} />
                <Lock m={h} at={[0.21 * s, -0.12, -0.08]} size={[0.085, 0.14, 0.12]} rot={[0, 0, 0.15 * s]} />
                <Blob m={h} at={[0.205 * s, -0.1, 0.09]} size={[0.1, 0.16, 0.13]} />
                {/* moustache */}
                <Blob m={h} at={[0.065 * s, -0.055, 0.268]} size={[0.085, 0.034, 0.036]} rot={[0, 0.25 * s, -0.42 * s]} />
                <Lock m={h} at={[0.135 * s, -0.08, 0.245]} size={[0.038, 0.09, 0.035]} rot={[-0.1, 0, 0.2 * s]} />
                <Lock m={h} at={[0.17 * s, -0.22, 0.2]} size={[0.1, 0.155, 0.09]} rot={[-0.2, 0, 0.15 * s]} />
                <Lock m={h} at={[0.075 * s, -0.29, 0.235]} size={[0.1, 0.165, 0.085]} rot={[-0.14, 0, 0.04 * s]} />
                <mesh geometry={k.ring} material={mats.metal} position={[0.082 * s, -0.465, 0.262]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 1.8]} />
              </group>
            ))}
            <Blob m={mats.dark} at={[0, -0.102, 0.272]} size={[0.034, 0.016, 0.02]} />
            <Blob m={h} at={[0, -0.2, 0.175]} size={[0.235, 0.125, 0.135]} />
            <Blob m={h} at={[0, -0.31, 0.205]} size={[0.195, 0.13, 0.115]} />
          </>
        );
      case 'smith': // receding blond hair tied back, raised goggles, big square blond beard, soot
        return (
          <>
            <mesh geometry={g.hairCap} material={h} rotation={[-0.85, 0, 0]} scale={1.02} castShadow />
            <mesh geometry={k.band} material={mats.cloth} position={[0, 0.115, 0]} scale={[0.945, 0.7, 0.945]} rotation={[-0.12, 0, 0]} />
            {/* tied-back tail */}
            <mesh geometry={g.mug} material={mats.leather} position={[0, -0.02, -0.295]} rotation={[0.9, 0, 0]} scale={[1.1, 0.4, 1.1]} />
            <Blob m={h} at={[0, -0.07, -0.32]} size={[0.06, 0.06, 0.05]} />
            <Lock m={h} at={[0, -0.09, -0.32]} size={[0.056, 0.1, 0.046]} rot={[0.1, 0, 0]} />
            {SIDES.map((s) => (
              <group key={s}>
                <group position={[0.075 * s, 0.185, 0.213]} rotation={[-0.62, 0, 0]}>
                  <mesh geometry={g.rim} material={mats.metal} scale={[1.2, 1.2, 2.5]} />
                  <mesh geometry={g.sphere} material={mats.dark} scale={[0.05, 0.05, 0.016]} />
                </group>
                <Blob m={h} at={[0.242 * s, 0.03, -0.02]} size={[0.05, 0.11, 0.11]} />
                <Blob m={h} at={[0.205 * s, -0.1, 0.085]} size={[0.08, 0.14, 0.115]} />
                {/* long handlebar moustache, curled up at the tips */}
                <Blob m={h} at={[0.06 * s, -0.055, 0.27]} size={[0.075, 0.032, 0.034]} rot={[0, 0.25 * s, -0.2 * s]} />
                <Blob m={h} at={[0.145 * s, -0.065, 0.25]} size={[0.06, 0.024, 0.026]} rot={[0, 0.5 * s, 0.3 * s]} />
                <Blob m={h} at={[0.2 * s, -0.025, 0.225]} size={[0.026, 0.04, 0.024]} />
              </group>
            ))}
            <Blob m={mats.dark} at={[0, -0.102, 0.272]} size={[0.034, 0.016, 0.02]} />
            <Blob m={h} at={[0, -0.18, 0.17]} size={[0.21, 0.11, 0.12]} />
            {/* square beard: thick strands cut straight, held by a metal clasp */}
            {[-0.125, -0.042, 0.042, 0.125].map((x) => (
              <group key={x} position={[x, -0.27, 0.215 - Math.abs(x) * 0.25]} rotation={[-0.12, 0, 0]}>
                <mesh geometry={g.mug} material={h} scale={[1.12, 2, 1.35]} castShadow />
                <Blob m={h} at={[0, -0.1, 0]} size={[0.048, 0.03, 0.058]} />
              </group>
            ))}
            <mesh geometry={g.box} material={mats.metal} position={[0, -0.315, 0.262]} rotation={[-0.12, 0, 0]} scale={[0.15, 0.035, 0.03]} />
            <Blob m={mats.dark} at={[0.165, 0.012, 0.204]} size={[0.028, 0.012, 0.006]} rot={[0, 0.65, 0.4]} />
          </>
        );
    }
  };
  return <group position={[0, HEAD_OFFSET, 0]}>{parts()}</group>;
}

/** Shared boots: fur cuff and strap. */
export function LegGear({ mats }: { mats: GearMats }) {
  const g = charGeo();
  return (
    <>
      <mesh geometry={g.mug} material={mats.leather} position={[0, -0.245, 0]} scale={[1.75, 1.2, 1.75]} castShadow />
      <Blob m={mats.paper} at={[0, -0.185, 0]} size={[0.089, 0.026, 0.089]} />
    </>
  );
}

/** Shared bracers. */
export function ArmGear({ mats }: { mats: GearMats }) {
  const g = charGeo();
  return (
    <>
      <mesh geometry={g.mug} material={mats.leather} position={[0, -ARM_LEN + 0.085, 0]} scale={[1.42, 0.85, 1.42]} />
      <mesh geometry={g.mug} material={mats.metal} position={[0, -ARM_LEN + 0.085, 0]} scale={[1.5, 0.2, 1.5]} />
    </>
  );
}

/** Outfit attached to the body. Drawn at unit width, then stretched to the character's build. */
export function BodyGear({ design, mats }: { design: CrewDesign; mats: GearMats }) {
  const g = charGeo();
  const k = gearGeo();
  const { width, depth, belly, arms } = design.body;
  const pads = (m: THREE.Material, size: V3) =>
    SIDES.map((s) => <Blob key={s} m={m} at={[SHOULDER_X * s, SHOULDER_Y + 0.015, 0]} size={[(size[0] * arms) / width, size[1], (size[2] * arms) / depth]} />);

  const outfit = (): ReactNode => {
    switch (design.id) {
      case 'strategist': // work vest, tool loops, rolled plans on the back, compass on a cord
        return (
          <>
            <mesh geometry={k.vest} material={mats.leather} position={[0, 0.69, 0]} scale={[1.03, 1, 0.93]} castShadow />
            <mesh geometry={k.collar} material={mats.cloth} position={[0, 0.885, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.9, 0.9, 0.8]} />
            <group position={[0, 0.68, -0.26]} rotation={[0, 0, 0.6]}>
              <mesh geometry={g.mug} material={mats.leather} scale={[1.9, 3.2, 1.5]} castShadow />
              <mesh geometry={g.mug} material={mats.metal} position={[0, 0.14, 0]} scale={[1.98, 0.3, 1.58]} />
              {[-0.04, 0.005, 0.045].map((x, i) => (
                <mesh key={x} geometry={g.mug} material={mats.paper} position={[x, 0.2 + i * 0.03, (i % 2) * 0.025]} scale={[0.5, 1.6, 0.5]} castShadow />
              ))}
            </group>
            <mesh geometry={k.ring} material={mats.metal} position={[0, 0.68, 0.192]} scale={[0.85, 0.85, 1]} />
            <Blob m={mats.paper} at={[0, 0.68, 0.186]} size={[0.038, 0.038, 0.01]} />
            <mesh geometry={g.box} material={mats.metal} position={[0, 0.68, 0.198]} rotation={[0, 0, 0.6]} scale={[0.01, 0.055, 0.006]} />
            {/* ruler, awl and screwdriver on the belt */}
            {[0.1, 0.145, 0.19].map((x, i) => (
              <mesh key={x} geometry={g.box} material={[mats.paper, mats.metal, mats.cloth][i]} position={[x, 0.47, 0.205 - i * 0.03]} rotation={[0, 0.4, -0.12 * i]} scale={[0.024, 0.17 - i * 0.025, 0.02]} />
            ))}
          </>
        );
      case 'warrior': // layered shoulder plates, breastplate, round shield
        return (
          <>
            {pads(mats.metal, [0.095, 0.07, 0.095])}
            {pads(mats.leather, [0.085, 0.1, 0.085])}
            {/* fitted leather cuirass with metal trims */}
            <mesh geometry={g.belt} material={mats.leather} position={[0, 0.66, 0]} scale={[1.02, 2, 0.93]} castShadow />
            {[0.55, 0.77].map((y) => (
              <mesh key={y} geometry={g.belt} material={mats.metal} position={[0, y, 0]} scale={[1.045, 0.16, 0.955]} />
            ))}
            <mesh geometry={g.box} material={mats.metal} position={[0, 0.66, 0.19]} scale={[0.024, 0.22, 0.014]} />
            <group position={[0.235, 0.4, -0.02]} rotation={[0.55, 0, 0.12]}>
              <mesh geometry={g.box} material={mats.leather} position={[0, -0.08, 0]} scale={[0.026, 0.3, 0.05]} castShadow />
              <mesh geometry={g.box} material={mats.metal} position={[0, 0.08, 0]} scale={[0.04, 0.025, 0.13]} />
              <mesh geometry={g.box} material={mats.cloth} position={[0, 0.135, 0]} scale={[0.025, 0.09, 0.028]} />
            </group>
            <group position={[0, 0.68, -0.24]} rotation={[Math.PI / 2, 0, 0]}>
              <mesh geometry={k.disc} material={mats.metal} scale={[1.18, 0.8, 1.18]} castShadow />
              <mesh geometry={k.disc} material={mats.cloth} position={[0, -0.006, 0]} scale={[1.06, 1, 1.06]} />
              <mesh geometry={k.disc} material={mats.paper} position={[0, -0.012, 0]} scale={[0.62, 1, 0.62]} />
              <mesh geometry={g.sphere} material={mats.metal} position={[0, -0.03, 0]} scale={[0.06, 0.04, 0.06]} />
            </group>
          </>
        );
      case 'scholar': // scarf, satchel of books, scroll on the belt
        return (
          <>
            <mesh geometry={k.collar} material={mats.cloth} position={[0, 0.89, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.95, 0.95, 1]} />
            <mesh geometry={g.box} material={mats.cloth} position={[0.08, 0.76, 0.185]} rotation={[-0.12, 0, 0.1]} scale={[0.075, 0.22, 0.025]} />
            <mesh geometry={g.box} material={mats.leather} position={[-0.02, 0.7, 0.15]} rotation={[0, 0, 0.7]} scale={[0.035, 0.42, 0.05]} />
            <mesh geometry={g.box} material={mats.leather} position={[0, 0.64, -0.24]} scale={[0.28, 0.26, 0.12]} castShadow />
            <mesh geometry={g.box} material={mats.book} position={[-0.06, 0.79, -0.24]} scale={[0.07, 0.1, 0.1]} />
            <mesh geometry={g.box} material={mats.paper} position={[0.04, 0.78, -0.24]} rotation={[0, 0, 0.12]} scale={[0.05, 0.09, 0.09]} />
            <mesh geometry={g.mug} material={mats.paper} position={[0.19, 0.42, 0.11]} rotation={[0, 0.5, Math.PI / 2 - 0.3]} scale={[0.6, 1.5, 0.6]} />
          </>
        );
      case 'brawler': // shaggy fur shoulders, crossed harness, studs
        return (
          <>
            {pads(mats.cloth, [0.125, 0.085, 0.12])}
            {SIDES.map((s) => (
              <group key={s}>
                <Lock m={mats.cloth} at={[0.25 * s, 0.84, 0.07]} size={[0.05, 0.06, 0.04]} rot={[-0.4, 0, 0.5 * s]} />
                <Lock m={mats.cloth} at={[0.27 * s, 0.84, -0.04]} size={[0.05, 0.065, 0.04]} rot={[0.3, 0, 0.7 * s]} />
                <mesh geometry={g.box} material={mats.leather} position={[0, 0.68, 0.172]} rotation={[0, 0, 0.75 * s]} scale={[0.045, 0.36, 0.02]} />
                <Blob m={mats.metal} at={[0.075 * s, 0.76, 0.184]} size={[0.014, 0.016, 0.01]} />
              </group>
            ))}
          </>
        );
      case 'chief': // long cloak, deep fur mantle, chain
        return (
          <>
            <mesh geometry={k.cloak} material={mats.cloth} position={[0, 0.57, -0.01]} scale={[1.08, 1.15, 1]} castShadow />
            <mesh geometry={k.collar} material={mats.leather} position={[0, 0.87, -0.02]} rotation={[Math.PI / 2, 0, 0]} scale={[1.1, 1.05, 1.4]} castShadow />
            {pads(mats.leather, [0.11, 0.075, 0.115])}
            {SIDES.map((s) => (
              <Lock key={s} m={mats.leather} at={[0.14 * s, 0.86, 0.14]} size={[0.06, 0.1, 0.035]} rot={[-0.1, 0, 0.1 * s]} />
            ))}
          </>
        );
      case 'smith': // apron with straps and pocket, hammer, tongs
        return (
          <>
            <mesh geometry={k.apron} material={mats.leather} position={[0, 0.56, 0]} scale={[1.02, 1, 1]} />
            {SIDES.map((s) => (
              <mesh key={s} geometry={g.box} material={mats.leather} position={[0.1 * s, 0.82, 0.115]} rotation={[-0.75, 0, -0.1 * s]} scale={[0.035, 0.16, 0.02]} />
            ))}
            <mesh geometry={g.box} material={mats.cloth} position={[0, 0.6, 0.222]} scale={[0.13, 0.07, 0.012]} />
            <group position={[-0.23, 0.42, 0.04]} rotation={[0.15, 0, -0.1]}>
              <mesh geometry={g.box} material={mats.paper} scale={[0.03, 0.26, 0.03]} />
              <mesh geometry={g.box} material={mats.metal} position={[0, 0.13, 0]} scale={[0.07, 0.08, 0.15]} castShadow />
            </group>
            {SIDES.map((s) => (
              <mesh key={s} geometry={g.box} material={mats.metal} position={[0.225, 0.38, 0.02 + 0.02 * s]} rotation={[0.16 * s, 0, 0.1]} scale={[0.014, 0.24, 0.014]} />
            ))}
          </>
        );
    }
  };

  const apron = design.id === 'smith';
  return (
    <group scale={[width, 1, depth]}>
      {belly > 0 && <Blob m={mats.shirt} at={[0, 0.56, 0.025]} size={[0.212, 0.17, 0.175 + 0.02 * belly]} />}
      {/* shared kit: tunic skirt with a hem, belt with buckle, brooch */}
      <mesh geometry={k.skirt} material={mats.shirt} position={[0, 0.385, 0]} scale={[1, 1, 0.9]} castShadow />
      <mesh geometry={k.skirt} material={mats.cloth} position={[0, 0.318, 0]} scale={[1.02, 0.2, 0.92]} />
      <mesh geometry={g.belt} material={mats.leather} position={[0, 0.455, 0]} scale={[1.1, 0.5, 0.99]} />
      {!apron && <mesh geometry={g.box} material={mats.metal} position={[0, 0.455, 0.206]} scale={[0.075, 0.065, 0.02]} />}
      {outfit()}
      <group position={[-0.115, 0.8, 0.152]} rotation={[-0.45, -0.4, 0]}>
        <Blob m={mats.metal} at={[0, 0, 0]} size={[0.038 / width, 0.038, 0.014]} />
        <Blob m={mats.cloth} at={[0, 0, 0.007]} size={[0.026 / width, 0.026, 0.012]} />
        <Blob m={mats.metal} at={[0, 0, 0.016]} size={[0.01 / width, 0.01, 0.007]} />
      </group>
    </group>
  );
}
