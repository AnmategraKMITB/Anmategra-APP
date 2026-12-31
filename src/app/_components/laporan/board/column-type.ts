import { check } from '~/lib/lifecycle/define';
import {
  type BoardStatus,
  boardStatusOf,
  supportLifecycle,
} from '~/lib/lifecycle/support';

export type ColumnType = BoardStatus;

export { boardStatusOf as toColumnType };

/**
 * Whether a card may be dropped from `source` into `dest`. Reporters can only
 * reorder their Draft/Reported cards and submit a draft; admins follow
 * `supportLifecycle` (forward only), the same rule `setReportStatus` enforces.
 */
export function canDropReport(
  isAdminView: boolean,
  source?: ColumnType,
  dest?: ColumnType,
): boolean {
  if (!source || !dest) return false;
  if (source === dest) {
    return isAdminView || source === 'Draft' || source === 'Reported';
  }
  if (isAdminView) return check(supportLifecycle, source, dest, undefined).ok;
  return source === 'Draft' && dest === 'Reported';
}
