import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { PaymentMethod, Prisma } from '../../../generated/prisma/client.js';

export type { PaymentMethod } from '../../../generated/prisma/client.js';

/** Data access for tokenised payment methods, scoped by organization. */
@Injectable()
export class PaymentMethodsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string): Promise<PaymentMethod[]> {
    return this.prisma.paymentMethod.findMany({
      where: { organizationId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    });
  }

  count(organizationId: string): Promise<number> {
    return this.prisma.paymentMethod.count({ where: { organizationId } });
  }

  findInOrganization(organizationId: string, id: string): Promise<PaymentMethod | null> {
    return this.prisma.paymentMethod.findFirst({ where: { id, organizationId } });
  }

  findDefault(organizationId: string): Promise<PaymentMethod | null> {
    return this.prisma.paymentMethod.findFirst({ where: { organizationId, isDefault: true } });
  }

  findMostRecent(organizationId: string): Promise<PaymentMethod | null> {
    return this.prisma.paymentMethod.findFirst({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
  }

  async clearDefault(organizationId: string): Promise<void> {
    await this.prisma.paymentMethod.updateMany({ where: { organizationId, isDefault: true }, data: { isDefault: false } });
  }

  create(data: Prisma.PaymentMethodUncheckedCreateInput): Promise<PaymentMethod> {
    return this.prisma.paymentMethod.create({ data });
  }

  markDefault(id: string): Promise<PaymentMethod> {
    return this.prisma.paymentMethod.update({ where: { id }, data: { isDefault: true } });
  }

  async delete(id: string): Promise<void> {
    await this.prisma.paymentMethod.delete({ where: { id } });
  }
}
