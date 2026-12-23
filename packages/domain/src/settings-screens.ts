import { AUDIT_READER_ROLES } from './audit.ts';
import type { MemberRole } from './approvals.ts';

/*
 * The screens of Settings and who may open each (#128, US-UX-15). Settings lists only the ones a
 * person can open, so nothing in it leads to a refusal. Each screen's own requests still check
 * the role: this decides what is offered, never what is allowed.
 */

/** Whose settings they are, in the order Settings lists them. */
export const SETTINGS_GROUPS = [
  'You',
  'Your organization',
  'Reading receipts',
  'Records and features',
] as const;

export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];

/** Owners and finance admins, who manage the organization's keys (ADR-0015). */
const MANAGERS: readonly MemberRole[] = ['owner', 'finance_admin'];

interface Screen {
  readonly key: string;
  readonly label: string;
  readonly group: SettingsGroup;
  /** Shown while any of these features is on; always, when it names none. */
  readonly features?: readonly string[];
  /** Who may open it; everyone, when it names none. */
  readonly roles?: readonly MemberRole[];
}

export const SETTINGS_SCREENS = [
  { key: 'sign-ins', label: 'Sign-ins', group: 'You' },
  {
    key: 'notifications',
    label: 'Notifications',
    group: 'You',
    features: ['notifications.push'],
  },
  {
    key: 'currency',
    label: 'Reimbursed in',
    group: 'You',
    features: ['reports.currency-conversion'],
  },
  {
    key: 'organization',
    label: 'Organization',
    group: 'Your organization',
    features: ['settings.organization', 'settings.duplicate-window', 'expenses.company-paid'],
  },
  {
    key: 'people',
    label: 'People',
    group: 'Your organization',
    features: ['team.invites'],
    roles: ['owner'],
  },
  {
    key: 'categories',
    label: 'Categories and types',
    group: 'Your organization',
    features: ['expenses.categories'],
  },
  {
    key: 'mileage',
    label: 'Mileage',
    group: 'Your organization',
    features: ['expenses.mileage', 'expenses.route-mileage'],
  },
  {
    key: 'ai-models',
    label: 'AI models',
    group: 'Reading receipts',
    features: ['receipts.model-settings'],
  },
  { key: 'ai', label: 'AI providers', group: 'Reading receipts', roles: MANAGERS },
  {
    key: 'audit',
    label: 'Audit trail',
    group: 'Records and features',
    features: ['governance.audit-trail'],
    roles: AUDIT_READER_ROLES,
  },
  { key: 'features', label: 'Features', group: 'Records and features' },
] as const satisfies readonly Screen[];

export type SettingsScreen = (typeof SETTINGS_SCREENS)[number];
export type SettingsScreenKey = SettingsScreen['key'];

/** The settings screens someone with this role can open, given which features are on. */
export function settingsScreensFor(
  role: MemberRole,
  isOn: (feature: string) => boolean,
): readonly SettingsScreen[] {
  return SETTINGS_SCREENS.filter((screen: Screen) => {
    if (screen.roles && !screen.roles.includes(role)) return false;
    return !screen.features || screen.features.some(isOn);
  });
}
