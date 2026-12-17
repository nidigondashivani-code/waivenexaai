import { Injectable } from '@nestjs/common';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';

const MODULE = 'organization';

/**
 * Audit + `organization.updated` event for every organization-management write (profile,
 * localization, branding, business hours, working days, holidays, settings). The section services
 * call it right after each successful write.
 */
@Injectable()
export class OrganizationChangeRecorder {
  constructor(
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async updated(organizationId: string, section: string, entityType: string, before: object, after: object): Promise<void> {
    await this.audit.updated(MODULE, entityType, before, { id: organizationId, ...after }, organizationId);
    this.publish(organizationId, section);
  }

  async created(organizationId: string, section: string, entityType: string, after: { id: string }): Promise<void> {
    await this.audit.created(MODULE, entityType, after, organizationId);
    this.publish(organizationId, section);
  }

  async deleted(organizationId: string, section: string, entityType: string, before: { id: string }): Promise<void> {
    await this.audit.deleted(MODULE, entityType, before, organizationId);
    this.publish(organizationId, section);
  }

  private publish(organizationId: string, section: string) {
    this.events.publish('organization.updated', organizationId, { section }, { target: { type: 'organization', id: organizationId } });
  }
}
