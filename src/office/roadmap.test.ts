import { describe, expect, it } from 'vitest';
import { roadmapLines } from './furniture/RoadmapBoard.tsx';
import { DEFAULT_MAP_ID, MAPS } from './maps/index.ts';

describe('roadmap board + maps registry', () => {
  it('only the office map is playable; the rest are roadmap entries', () => {
    expect(MAPS.filter((m) => m.status === 'available').map((m) => m.id)).toEqual([DEFAULT_MAP_ID]);
    expect(MAPS.filter((m) => m.status === 'planned').map((m) => m.id)).toEqual(['futuristic', 'house', 'spaceship']);
  });

  it('board lists Codex, Antigravity, other agents, maps and credits @vellosuite', () => {
    const pt = roadmapLines('pt-BR');
    expect(pt.map((l) => l.text)).toEqual([
      'Suporte ao OpenAI Codex',
      'Validação do Antigravity IDE',
      'Outros agentes de IA',
      'Mais mapas: escritório futurista · casa · nave espacial',
      'Andares por pasta, salas por projeto',
    ]);
    expect(pt[4].credit).toBe('sugestão de @vellosuite');
    expect(roadmapLines('en')[3].text).toBe('More maps: futuristic office · house · spaceship');
  });
});
