'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useState } from 'react';
import { api, ApiProblem } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import { ChevronIcon } from '../icons';
import { RefreshButton } from '../refresh';
import {
  BackLink,
  Button,
  cardClass,
  cx,
  Screen,
  ScreenHeader,
  ScreenMain,
  SectionTitle,
  Title,
  toneClass,
} from '../ui';

/** A setting this person can open, and how it stands. */
interface SettingsRow {
  key: string;
  label: string;
  line: string | null;
  attention: boolean;
}

interface SettingsGroup {
  name: string;
  settings: SettingsRow[];
}

type Load =
  | { state: 'loading' }
  | { state: 'signed-out' }
  | { state: 'error'; message: string }
  | { state: 'ready'; groups: SettingsGroup[] };

const describeError = (error: unknown) =>
  error instanceof ApiProblem
    ? [error.message, error.detail].filter(Boolean).join('. ')
    : 'Something went wrong. Try again.';

/**
 * Settings (#128, US-UX-15): every setting the person can open, grouped by whose it is, each
 * saying how it stands. The API leaves out what their role or their organization's features
 * don't open, so no row leads to a refusal.
 */
export default function SettingsPage() {
  const [load, setLoad] = useState<Load>({ state: 'loading' });

  const refresh = useCallback(async () => {
    const session = (await supabase()?.auth.getSession())?.data.session;
    if (!session) {
      setLoad({ state: 'signed-out' });
      return;
    }
    try {
      await api('/v1/me/organization', { method: 'POST' });
      const { groups } = await api<{ groups: SettingsGroup[] }>('/v1/settings');
      setLoad({ state: 'ready', groups });
    } catch (error) {
      setLoad({ state: 'error', message: describeError(error) });
    }
  }, []);

  useEffect(() => {
    // Loading reads the browser's session, so it can only start after mounting.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
  }, [refresh]);

  async function signOut() {
    await supabase()?.auth.signOut();
    setLoad({ state: 'signed-out' });
  }

  return (
    <Screen>
      <ScreenHeader>
        <BackLink href="/">Home</BackLink>
        <RefreshButton />
      </ScreenHeader>
      <ScreenMain>
        <Title>Settings</Title>
        {load.state === 'loading' ? <p className="text-sm text-ink-2">Loading…</p> : null}
        {load.state === 'signed-out' ? (
          <p className="text-base">
            <Link href="/sign-in" className="font-semibold text-carbon underline">
              Sign in
            </Link>{' '}
            to see your settings.
          </p>
        ) : null}
        {load.state === 'error' ? (
          <p role="alert" className="text-sm text-warn">
            {load.message}
          </p>
        ) : null}
        {load.state === 'ready'
          ? load.groups.map((group) => <Group key={group.name} {...group} />)
          : null}
        {load.state === 'ready' || load.state === 'error' ? (
          <Button variant="danger" type="button" onClick={() => void signOut()}>
            Sign out
          </Button>
        ) : null}
      </ScreenMain>
    </Screen>
  );
}

function Group({ name, settings }: SettingsGroup) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <SectionTitle id={id}>{name}</SectionTitle>
      <ul className={cx('overflow-hidden', cardClass('list'))}>
        {settings.map((s) => (
          <li key={s.key}>
            <Link
              href={`/settings/${s.key}`}
              className="flex min-h-15 items-center justify-between gap-3 px-4 py-2.5"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-base font-semibold">{s.label}</span>
                {s.line ? (
                  <span
                    className={cx(
                      'text-sm [overflow-wrap:anywhere]',
                      s.attention ? toneClass('warn') : 'text-ink-2',
                    )}
                  >
                    {s.line}
                  </span>
                ) : null}
              </span>
              <ChevronIcon />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
