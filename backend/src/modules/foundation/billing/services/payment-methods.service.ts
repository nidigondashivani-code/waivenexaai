import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { PaymentMethodsRepository, type PaymentMethod } from '../models/repositories/payment-methods.repository.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import { methodLabel } from './invoices.service.js';
import type { CreatePaymentMethodDto } from '../models/dto/billing.dto.js';

const MODULE = 'billing';

export function toPaymentMethodView(m: PaymentMethod) {
  const now = new Date();
  const expired =
    m.expYear != null && m.expMonth != null && (m.expYear < now.getUTCFullYear() || (m.expYear === now.getUTCFullYear() && m.expMonth < now.getUTCMonth() + 1));
  return {
    id: m.id,
    type: m.type,
    brand: m.brand ?? null,
    last4: m.last4 ?? null,
    expMonth: m.expMonth ?? null,
    expYear: m.expYear ?? null,
    holderName: m.holderName ?? null,
    isDefault: m.isDefault,
    provider: m.provider,
    label: methodLabel(m),
    expired,
    createdAt: m.createdAt,
  };
}

/**
 * Tokenised payment methods. Card numbers never reach this API: the gateway's client SDK returns a
 * token (providerRef) plus display details (brand, last 4, expiry), which is all that is stored.
 */
@Injectable()
export class PaymentMethodsService {
  constructor(
    private readonly repo: PaymentMethodsRepository,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string) {
    const rows = await this.repo.list(organizationId);
    return { items: rows.map(toPaymentMethodView) };
  }

  async create(organizationId: string, provider: string, dto: CreatePaymentMethodDto) {
    if (dto.type === 'card' && (!dto.last4 || !dto.expMonth || !dto.expYear)) {
      throw new BadRequestException({ message: 'Cards need last4, expMonth and expYear', code: 'CARD_DETAILS_REQUIRED' });
    }
    if (dto.expYear && dto.expMonth) {
      const now = new Date();
      if (dto.expYear < now.getUTCFullYear() || (dto.expYear === now.getUTCFullYear() && dto.expMonth < now.getUTCMonth() + 1)) {
        throw new BadRequestException({ message: 'This card has expired', code: 'CARD_EXPIRED' });
      }
    }
    const existing = await this.repo.count(organizationId);
    const makeDefault = existing === 0 || dto.makeDefault === true;
    if (makeDefault) await this.repo.clearDefault(organizationId);
    const row = await this.repo.create({
      organizationId,
      type: dto.type,
      brand: dto.brand?.toLowerCase() ?? null,
      last4: dto.last4 ?? null,
      expMonth: dto.expMonth ?? null,
      expYear: dto.expYear ?? null,
      holderName: dto.holderName ?? null,
      isDefault: makeDefault,
      provider,
      providerRef: dto.providerRef,
    });
    const view = toPaymentMethodView(row);
    await this.audit.created(MODULE, 'PaymentMethod', { ...view, providerRef: undefined }, organizationId);
    this.events.publish('billing.payment_method_added', organizationId, { id: row.id, label: view.label }, { target: { type: 'payment_method', id: row.id } });
    return view;
  }

  async setDefault(organizationId: string, id: string) {
    const row = await this.require(organizationId, id);
    if (!row.isDefault) {
      await this.repo.clearDefault(organizationId);
      const after = await this.repo.markDefault(id);
      await this.audit.updated(MODULE, 'PaymentMethod', toPaymentMethodView(row), toPaymentMethodView(after), organizationId);
    }
    return this.list(organizationId);
  }

  async remove(organizationId: string, id: string) {
    const row = await this.require(organizationId, id);
    await this.repo.delete(id);
    if (row.isDefault) {
      // Promote the most recent remaining method so there is always a default when any exist.
      const next = await this.repo.findMostRecent(organizationId);
      if (next) await this.repo.markDefault(next.id);
    }
    const view = toPaymentMethodView(row);
    await this.audit.deleted(MODULE, 'PaymentMethod', view, organizationId);
    this.events.publish('billing.payment_method_removed', organizationId, { id, label: view.label }, { target: { type: 'payment_method', id } });
    return { success: true };
  }

  private async require(organizationId: string, id: string): Promise<PaymentMethod> {
    const row = await this.repo.findInOrganization(organizationId, id);
    if (!row) throw new NotFoundException({ message: 'Payment method not found', code: 'PAYMENT_METHOD_NOT_FOUND' });
    return row;
  }
}
