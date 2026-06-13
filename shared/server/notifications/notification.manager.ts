import { Injectable } from '@nestjs/common';
import { NotificationsService } from '@growchief/shared-backend/database/notifications/notifications.service';
import { OrganizationService } from '@growchief/shared-backend/database/organizations/organization.service';
import { EmailService } from '@growchief/shared-backend/email/email.service';

/**
 * In-memory dedup cache for notifications.
 * Key = dedupKey, Value = timestamp of last send.
 * Entries auto-expire after `DEDUP_TTL_MS`.
 *
 * For multi-instance deployments this should be replaced with Redis or
 * a DB-backed dedup table, but for single-instance this prevents
 * duplicate sends on webhook retries.
 */
const DEDUP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const _notificationDedupCache = new Map<string, number>();

function _isDuplicate(dedupKey: string): boolean {
  const now = Date.now();
  const last = _notificationDedupCache.get(dedupKey);
  if (last && now - last < DEDUP_TTL_MS) {
    return true;
  }
  _notificationDedupCache.set(dedupKey, now);

  // Evict stale entries to prevent unbounded growth
  if (_notificationDedupCache.size > 1000) {
    for (const [key, ts] of _notificationDedupCache) {
      if (now - ts > DEDUP_TTL_MS) {
        _notificationDedupCache.delete(key);
      }
    }
  }

  return false;
}

@Injectable()
export class NotificationManager {
  constructor(
    private _notificationService: NotificationsService,
    private _organizationService: OrganizationService,
    private _emailService: EmailService,
  ) {}

  async sendNotification(
    organizationId: string,
    title: string,
    message: string,
    sendEmail = false,
    dedupKey?: string,
  ) {
    // If a dedup key is provided, check if we've already sent this notification recently
    if (dedupKey) {
      if (_isDuplicate(dedupKey)) {
        return { skipped: true, reason: 'duplicate' };
      }
    }

    const orgUsers =
      await this._organizationService.listUsersPerOrganization(organizationId);

    await Promise.all(
      orgUsers.map((p) =>
        this._notificationService.createNotification(p.user.id, title, message),
      ),
    );

    if (!sendEmail) return { skipped: false };

    for (const user of orgUsers) {
      await this._emailService.sendEmail(user.user.email, title, message);
    }

    return { skipped: false };
  }
}
