import { AI_PROVIDERS, type AiProvider, type Membership } from '@expensewise/db';
import {
  ORGANIZATION_RATE_SOURCE,
  rateDecimal,
  rateOn,
  SETTINGS_GROUPS,
  settingsScreensFor,
  type MileageRate,
  type SettingsScreenKey,
} from '@expensewise/domain';
import { MODELS } from '@expensewise/extraction';
import type { OpenAPIHono } from '@hono/zod-openapi';
import { APPROVAL_FEATURE } from './approval-routes.ts';
import { requireIdentity, type AuthVariables, type Identity, type TokenVerifier } from './auth.ts';
import type { CategoryStore } from './categories.ts';
import { featureGate, type FeatureGate, type FeatureState } from './features.ts';
import type { MileageRateStore } from './mileage-rates.ts';
import {
  modelContext,
  readsNext,
  stoppedModels,
  type ModelSettingsStore,
} from './model-settings.ts';
import type { NotificationStore } from './notifications.ts';
import type { OrganizationStore } from './organization.ts';
import type { PeopleStore } from './people.ts';
import { ProblemError } from './problem.ts';
import type { ReimbursementStore } from './reimbursement.ts';
import { listSettingsRoute } from './routes/settings.ts';
import type { WorkspaceStore } from './workspace.ts';

export interface SettingsRouteOptions {
  readonly verifyToken?: TokenVerifier;
  readonly workspace?: WorkspaceStore;
  readonly organization?: OrganizationStore;
  readonly people?: PeopleStore;
  readonly categories?: CategoryStore;
  readonly mileageRates?: MileageRateStore;
  readonly modelSettings?: ModelSettingsStore;
  readonly notifications?: NotificationStore;
  readonly reimbursement?: ReimbursementStore;
  /** Which features are on. Built from `workspace` and the overrides when not given. */
  readonly features?: FeatureGate;
  readonly flagOverrides?: string;
  readonly reportError?: (error: unknown) => void;
  readonly now?: () => Date;
}

/** How a setting stands, in a few words; `attention` when it needs someone to act. */
interface Line {
  readonly line: string;
  readonly attention?: boolean;
}

const PROVIDER_NAMES: Record<AiProvider, string> = { anthropic: 'Anthropic', openai: 'OpenAI' };

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Travel, Meals and 3 more": the first few by name, then how many are left. */
function firstFew(names: readonly string[], few: number): string {
  if (names.length <= few) return names.join(', ');
  return `${names.slice(0, few).join(', ')} and ${names.length - few} more`;
}

/** "$0.76 a mile": a rate can have a tenth of a cent, so it is no amount of money. */
function perMile(rate: MileageRate): string {
  const symbol = new Intl.NumberFormat('en-US', { style: 'currency', currency: rate.currency })
    .formatToParts(0)
    .find((p) => p.type === 'currency')!.value;
  const [whole, part = ''] = rateDecimal(rate).split('.');
  return `${symbol}${whole}.${part.padEnd(2, '0')} a mile`;
}

/**
 * Settings (#128, US-UX-15): the screens the caller can open, each with how it stands, read at
 * once from the stores the screens themselves use. What can't be read leaves its line out
 * rather than the list.
 */
export function registerSettingsRoutes(
  app: OpenAPIHono<{ Variables: AuthVariables }>,
  options: SettingsRouteOptions,
) {
  const features = options.features ?? featureGate(options);
  const now = options.now ?? (() => new Date());
  app.use(listSettingsRoute.getRoutingPath(), requireIdentity(options.verifyToken));

  const workspace = () => {
    if (!options.workspace) {
      throw new ProblemError(
        503,
        'database-not-configured',
        'The database is not configured on this server',
        { code: 'database_not_configured' },
      );
    }
    return options.workspace;
  };

  type Read = (
    who: Membership,
    caller: Identity,
    on: readonly FeatureState[],
  ) => Promise<Line | undefined>;

  const lines: Record<SettingsScreenKey, Read> = {
    'sign-ins': async (who, caller) => {
      const signIns = await workspace().listSignIns(who);
      const own = signIns.find((s) => s.userId === caller.userId)?.email ?? caller.email;
      const others = signIns.length - 1;
      if (!own) return { line: count(signIns.length, 'email') };
      return { line: others > 0 ? `${own} and ${others} more` : own };
    },
    notifications: async (who) => {
      const found = await options.notifications?.settings(who.orgId, who.memberId);
      if (!found) return undefined;
      return {
        line:
          found.devices === 0 ? 'On none of your devices' : `On ${count(found.devices, 'device')}`,
      };
    },
    currency: async (who) => {
      const found = await options.reimbursement?.get(who.orgId, who.memberId);
      if (!found) return undefined;
      return { line: found.chosen ? found.currency : `${found.currency}, your organization’s` };
    },
    organization: async (who) => {
      const org = await options.organization?.get(who.orgId);
      return org && { line: `${org.name}, ${org.homeCurrency}` };
    },
    people: async (who, _caller, on) => {
      if (!options.people) return undefined;
      if (on.some((f) => f.key === APPROVAL_FEATURE && f.enabled)) {
        const routing = await options.people.approvers(who.orgId);
        const passedOver = routing.filter((r) => r.passedOver);
        if (passedOver.some((r) => r.memberId === who.memberId)) {
          return { line: 'Your approver can’t approve now', attention: true };
        }
        if (passedOver.length > 0) {
          return { line: 'Someone’s approver can’t approve now', attention: true };
        }
      }
      const { people, invites } = await options.people.list(who.orgId);
      const active = people.filter((p) => p.removedAt === null).length;
      const waiting = invites.filter((i) => i.expiresAt > now()).length;
      const said = active === 1 ? 'Only you' : count(active, 'person', 'people');
      return { line: waiting > 0 ? `${said}, ${count(waiting, 'link')} not used yet` : said };
    },
    categories: async (who) => {
      const catalog = await options.categories?.catalog(who.orgId);
      const names = catalog?.categories.filter((c) => c.active).map((c) => c.name);
      return names && { line: names.length === 0 ? 'None yet' : firstFew(names, 3) };
    },
    mileage: async (who) => {
      const policy = await options.mileageRates?.policy(who.orgId);
      if (!policy) return undefined;
      const rate = rateOn(now().toISOString().slice(0, 10), policy);
      if (!rate.ok) return { line: 'No rate for today', attention: true };
      const own = rate.value.source === ORGANIZATION_RATE_SOURCE;
      return { line: `${perMile(rate.value)}, ${own ? 'your own rate' : 'the IRS rate'}` };
    },
    'ai-models': async (who) => {
      if (!options.modelSettings) return undefined;
      const [saved, keys] = await Promise.all([
        options.modelSettings.get(who.orgId),
        workspace().listKeys(who.orgId),
      ]);
      const keyed = new Set(keys.map((k) => k.provider));
      const [first, ...rest] = readsNext(
        modelContext(saved, keyed, stoppedModels(options.flagOverrides)),
      ).map((model) => MODELS[model].label);
      if (!first) return { line: 'None on: you fill receipts in' };
      if (rest.length === 0) return { line: `${first} reads, with no back-up` };
      return {
        line:
          rest.length === 1
            ? `${first} reads, ${rest[0]} backs up`
            : `${first} reads, with ${rest.length} back-ups`,
      };
    },
    ai: async (who) => {
      const keyed = new Set((await workspace().listKeys(who.orgId)).map((k) => k.provider));
      if (keyed.size === 0) return { line: 'No key yet: receipts can’t be read', attention: true };
      return {
        line: AI_PROVIDERS.map((p) =>
          keyed.has(p) ? `${PROVIDER_NAMES[p]} key saved` : `no ${PROVIDER_NAMES[p]} key`,
        )
          .sort((a, b) => Number(a.startsWith('no ')) - Number(b.startsWith('no ')))
          .join(', '),
      };
    },
    audit: () => Promise.resolve({ line: 'Every change, newest first' }),
    features: (_who, _caller, on) =>
      Promise.resolve({ line: `${on.filter((f) => f.enabled).length} of ${on.length} on` }),
  };

  app.openapi(listSettingsRoute, async (c) => {
    const caller = c.var.identity;
    const who = await workspace().findMembership(caller.userId);
    if (!who) {
      throw new ProblemError(
        403,
        'no-organization',
        'You are not a member of an organization yet',
        {
          code: 'no_organization',
          detail: 'Call POST /v1/me/organization after signing in.',
        },
      );
    }
    const on = await features.list(who.orgId);
    const enabled = new Set<string>(on.filter((f) => f.enabled).map((f) => f.key));
    const rows = await Promise.all(
      settingsScreensFor(who.role, (f) => enabled.has(f)).map(async ({ key, label, group }) => {
        const said = await lines[key](who, caller, on).catch((error: unknown) => {
          console.error(`Settings could not say how ${key} stands`, error);
          options.reportError?.(error);
          return undefined;
        });
        return {
          group,
          row: { key, label, line: said?.line ?? null, attention: said?.attention ?? false },
        };
      }),
    );
    const groups = SETTINGS_GROUPS.map((name) => ({
      name,
      settings: rows.filter((r) => r.group === name).map((r) => r.row),
    })).filter((g) => g.settings.length > 0);
    return c.json({ groups }, 200);
  });
}
