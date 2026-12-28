/**
 * The first-person player's body: a regular office character (same style as the agents) in
 * its own color, labelled "VOCÊ"/"YOU". It stands in the overview (drag it with the mouse to put it
 * somewhere else), is what you see in third person, and is hidden while the camera sits inside
 * its head.
 */
import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import type { AgentSnapshot } from '../../../shared/protocol.ts';
import { useT } from '../../i18n/index.ts';
import { useOfficeStore } from '../../state/store.ts';
import { AgentSim, HOLD_HEIGHT } from '../characters/crowd.ts';
import { angleDelta } from '../util/random.ts';
import { Character } from '../characters/Character.tsx';
import { grab } from './grab.ts';
import { PLAYER_COLOR, PLAYER_KEY, stepAir } from './player.ts';
import { fp, playerHidden } from './runtime.ts';

export function PlayerAvatar({ shadows }: { shadows: boolean }) {
  const t = useT();
  const showLabels = useOfficeStore((s) => s.settings.showLabels);
  const name = t('fp.you');
  const agent = useMemo<AgentSnapshot>(
    () => ({
      key: PLAYER_KEY,
      provider: 'demo',
      kind: 'main',
      sessionId: 'player',
      shortId: 'you',
      name,
      color: PLAYER_COLOR,
      deskIndex: -1,
      state: 'available',
      stateSince: 0,
      createdAt: 0,
      lastEventAt: 0,
      toolCount: 0,
      errorCount: 0,
      recent: [],
      simulated: false,
    }),
    [name],
  );
  const sim = useMemo(() => {
    const s = new AgentSim<AgentSnapshot>(agent);
    s.appear = 1;
    s.phase = 'idle';
    s.activity = 'idle';
    return s;
  }, [agent]);

  // Runs before the character reads its pose (the crowd step uses priority -1 as well).
  useFrame((_, delta) => {
    const p = fp.player;
    const dt = Math.min(delta, 0.1);
    const held = grab.key === PLAYER_KEY && grab.moved;
    if (held) {
      p.air += (HOLD_HEIGHT - p.air) * Math.min(1, dt * 14);
      p.vy = 0;
    } else stepAir(p, dt);
    sim.x = p.x;
    sim.z = p.z;
    sim.air = p.air;
    // In third person the body turns to where it walks; the camera is free.
    const third = fp.phase !== 'off' && useOfficeStore.getState().settings.thirdPerson;
    if (!third) sim.yaw = p.yaw;
    else if (p.speed > 0.05) sim.yaw += angleDelta(sim.yaw, p.heading) * Math.min(1, dt * 12);
    const moving = p.speed > 0.05;
    sim.walk += ((moving ? Math.min(1, p.speed / 2.4) : 0) - sim.walk) * Math.min(1, delta * 10);
    sim.walkPhase = p.walkPhase;
    sim.phase = held ? 'held' : moving ? 'walking' : 'idle';
    const hidden = playerHidden();
    sim.fade = hidden ? 0 : 1;
    sim.appear = 1;
  }, -1);

  return <Character sim={sim} agent={agent} showLabels={showLabels} shadows={shadows} />;
}
