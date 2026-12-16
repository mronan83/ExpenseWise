import { connection } from 'next/server';
import { flags } from '../lib/flags';
import { HomeDashboard } from './home-dashboard';
import { Wordmark } from './brand';
import { RefreshButton } from './refresh';
import { ActionLink, Screen, ScreenHeader, ScreenMain } from './ui';

/** Home: the Needs you inbox, then the person's trip, month and recent trips (FR-INS-01). */
export default async function HomePage() {
  // Flags are read per request, so turning one on needs no redeploy.
  await connection();
  const showBuild = await flags.isEnabled('shell.build-version');
  const build = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'dev';

  return (
    <Screen>
      <ScreenHeader>
        <Wordmark />
        <span className="flex items-baseline gap-3">
          {showBuild ? <span className="font-mono text-xs text-ink-3">build {build}</span> : null}
          <ActionLink href="/settings/ai">Settings</ActionLink>
          <RefreshButton />
        </span>
      </ScreenHeader>

      <ScreenMain>
        <HomeDashboard />
      </ScreenMain>
    </Screen>
  );
}
