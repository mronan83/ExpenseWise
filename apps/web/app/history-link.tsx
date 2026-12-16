'use client';

import { recordName, trailHref, useAuditTrail } from '../lib/audit';
import { ActionLink } from './ui';

/**
 * Opens the audit trail at one record's history (FR-GOV-06). Shown only while the audit
 * trail is on and the caller is an owner, finance admin or auditor.
 */
export function HistoryLink({ entityType, entityId }: { entityType: string; entityId: string }) {
  const show = useAuditTrail();
  if (!show) return null;
  return (
    <ActionLink
      size="sm"
      href={trailHref(entityType, entityId)}
      aria-label={`History of this ${recordName(entityType).toLowerCase()}`}
    >
      History
    </ActionLink>
  );
}
