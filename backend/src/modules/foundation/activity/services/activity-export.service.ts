import { Injectable } from '@nestjs/common';
import { RequestContext } from '#common/services/context/request-context.js';
import { ActivityRecorder } from './activity-recorder.service.js';

/** Log exports are themselves recorded: downloading the organization's records is a security event. */
@Injectable()
export class ActivityExportService {
  constructor(private readonly recorder: ActivityRecorder) {}

  async recorded(organizationId: string, kind: 'activity' | 'audit', rows: number): Promise<void> {
    const ctx = RequestContext.get();
    await this.recorder.record({
      organizationId,
      category: 'SECURITY',
      action: `${kind}.exported`,
      description: `exported ${kind === 'audit' ? 'audit logs' : 'the activity log'} (${rows} ${rows === 1 ? 'row' : 'rows'})`,
      actorUserId: ctx?.userId ?? null,
      actorApiKeyId: ctx?.apiKeyId ?? null,
      actorLabel: ctx?.userEmail ?? (ctx?.apiKeyId ? 'API key' : null),
      metadata: { rows },
    });
  }
}
