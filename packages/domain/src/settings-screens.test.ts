import { describe, expect, it } from 'vitest';
import { SETTINGS_GROUPS, SETTINGS_SCREENS, settingsScreensFor } from './settings-screens.ts';

const all = () => true;
const none = () => false;
const keys = (...args: Parameters<typeof settingsScreensFor>) =>
  settingsScreensFor(...args).map((s) => s.key);

describe('the screens Settings lists (#128, US-UX-15)', () => {
  it('lists every screen to an owner, each group together and in order', () => {
    expect(keys('owner', all)).toEqual(SETTINGS_SCREENS.map((s) => s.key));
    const groups = settingsScreensFor('owner', all).map((s) => SETTINGS_GROUPS.indexOf(s.group));
    expect(groups).toEqual([...groups].sort((a, b) => a - b));
    expect(new Set(groups).size).toBe(SETTINGS_GROUPS.length);
  });

  it.each([
    ['finance_admin', ['people']],
    ['auditor', ['people', 'ai']],
    ['approver', ['people', 'ai', 'audit']],
    ['member', ['people', 'ai', 'audit']],
  ] as const)('leaves out what a %s can’t open', (role, hidden) => {
    const shown = keys(role, all);
    expect(SETTINGS_SCREENS.map((s) => s.key).filter((k) => !shown.includes(k))).toEqual(hidden);
  });

  it('leaves out a screen whose features are all off, and keeps one with any on', () => {
    expect(keys('owner', none)).toEqual(['sign-ins', 'ai', 'features']);
    expect(keys('owner', (f) => f === 'expenses.route-mileage')).toContain('mileage');
  });
});
