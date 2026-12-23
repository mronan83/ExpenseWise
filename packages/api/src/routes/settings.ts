import { SETTINGS_GROUPS, SETTINGS_SCREENS } from '@expensewise/domain';
import { createRoute, z } from '@hono/zod-openapi';
import { ProblemSchema } from '../schemas.ts';

const problem = (description: string) => ({
  description,
  content: { 'application/problem+json': { schema: ProblemSchema } },
});

const SettingsRowSchema = z
  .object({
    key: z.enum(SETTINGS_SCREENS.map((s) => s.key)),
    label: z.string(),
    line: z.string().nullable().openapi({
      description: 'How it stands now, in a few words. Null when it could not be read just now.',
    }),
    attention: z.boolean().openapi({ description: 'Whether how it stands needs someone to act.' }),
  })
  .openapi('SettingsRow');

export const SettingsListSchema = z
  .object({
    groups: z.array(
      z.object({ name: z.enum(SETTINGS_GROUPS), settings: z.array(SettingsRowSchema) }),
    ),
  })
  .openapi('SettingsList');

export const listSettingsRoute = createRoute({
  method: 'get',
  path: '/v1/settings',
  tags: ['Settings'],
  summary: 'The settings the caller can open, and how each stands',
  description:
    'Every settings screen the caller’s role and the organization’s features let them open, ' +
    'grouped by whose setting it is, each with a line on how it stands. One they can’t open is ' +
    'left out. The audit trail’s chain is not checked here: that reads every event.',
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: 'The groups that have a setting to show, in order.',
      content: { 'application/json': { schema: SettingsListSchema } },
    },
    401: problem('Sign in required.'),
    403: problem('The caller has no organization yet: call POST /v1/me/organization first.'),
    503: problem('Sign-in or the database is not configured on this server.'),
  },
});
