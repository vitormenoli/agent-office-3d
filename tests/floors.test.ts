import { describe, expect, it } from 'vitest';
import { companyMatcher, parseCompanies } from '../server/floors.ts';
import { MAX_FLOORS } from '../shared/protocol.ts';

const HOME = '/home/ada';

describe('parseCompanies', () => {
  it('reads name + path / paths, expanding ~/ to the home folder', () => {
    const { companies, problems } = parseCompanies(
      [
        { name: ' Acme ', path: '/work/acme' },
        { name: 'Beta', paths: ['~/beta', '/srv/beta/'] },
        { name: 'Both', path: '/a', paths: ['/b'] },
      ],
      HOME,
    );
    expect(problems).toEqual([]);
    expect(companies).toEqual([
      { name: 'Acme', paths: ['/work/acme'] },
      { name: 'Beta', paths: ['/home/ada/beta', '/srv/beta/'] },
      { name: 'Both', paths: ['/a', '/b'] },
    ]);
  });

  it('means no floors, quietly, when the key is absent', () => {
    expect(parseCompanies(undefined, HOME)).toEqual({ companies: [], problems: [] });
  });

  it('drops what it cannot use and says why', () => {
    const { companies, problems } = parseCompanies(
      [
        'Acme',
        { path: '/x' },
        { name: '   ', path: '/x' },
        { name: 'x'.repeat(81), path: '/x' },
        { name: 'NoPath' },
        { name: 'Relative', path: 'work/rel' },
        { name: 'Mixed', paths: ['rel', 7, '/ok'] },
        { name: 'Mixed', path: '/dup' },
      ],
      HOME,
    );
    expect(companies).toEqual([{ name: 'Mixed', paths: ['/ok'] }]);
    expect(problems).toHaveLength(10);
  });

  it('rejects a companies value that is not a list', () => {
    const { companies, problems } = parseCompanies({ name: 'Acme', path: '/a' }, HOME);
    expect(companies).toEqual([]);
    expect(problems).toHaveLength(1);
  });

  it(`keeps at most ${MAX_FLOORS} companies`, () => {
    const many = Array.from({ length: MAX_FLOORS + 2 }, (_, i) => ({ name: `C${i}`, path: `/c${i}` }));
    const { companies, problems } = parseCompanies(many, HOME);
    expect(companies).toHaveLength(MAX_FLOORS);
    expect(problems).toHaveLength(1);
  });
});

describe('companyMatcher', () => {
  const of = companyMatcher(
    [
      { name: 'Acme', paths: ['/work/acme/', '/home/ada/Library/Acme Projects'] },
      { name: 'Acme Web', paths: ['/work/acme/web'] },
      { name: 'Café', paths: ['/work/caf\u00e9'] },
    ],
    false,
  );

  it('matches the folder itself and anything under it', () => {
    expect(of('/work/acme')).toBe('Acme');
    expect(of('/work/acme/api/src')).toBe('Acme');
    expect(of('/home/ada/Library/Acme Projects/x')).toBe('Acme');
  });

  it('does not match a sibling folder that only shares the prefix', () => {
    expect(of('/work/acme-old')).toBeUndefined();
    expect(of('/work')).toBeUndefined();
    expect(of('/elsewhere')).toBeUndefined();
  });

  it('lets the most specific folder win, whatever the config order', () => {
    expect(of('/work/acme/web')).toBe('Acme Web');
    expect(of('/work/acme/web/app')).toBe('Acme Web');
    expect(of('/work/acme/webby')).toBe('Acme');
  });

  it('compares accents in one form (macOS may hand out decomposed ones)', () => {
    expect(of('/work/cafe\u0301/menu')).toBe('Café');
  });

  it('accepts Windows separators and ignores case when asked', () => {
    const win = companyMatcher([{ name: 'Acme', paths: ['C:\\Work\\Acme'] }], true);
    expect(win('c:\\work\\acme\\api')).toBe('Acme');
    expect(win('C:/Work/Acme')).toBe('Acme');
    expect(win('C:\\Work\\Acme2')).toBeUndefined();
    const posix = companyMatcher([{ name: 'Acme', paths: ['/Work/Acme'] }], false);
    expect(posix('/work/acme')).toBeUndefined();
  });

  it('collapses .. in a configured folder', () => {
    const m = companyMatcher(parseCompanies([{ name: 'Acme', path: '/work/x/../acme' }], HOME).companies, false);
    expect(m('/work/acme/api')).toBe('Acme');
  });
});
