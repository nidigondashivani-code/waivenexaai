import { Injectable } from '@nestjs/common';
import type { Prisma, User } from '#prisma/generated/prisma/client.js';
import { PrismaService } from '#prisma/prisma.service.js';

/** The person's own account row, as read and written by the auth flows. */
@Injectable()
export class UserAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByIdOrThrow(id: string): Promise<User> {
    return this.prisma.user.findUniqueOrThrow({ where: { id } });
  }

  create(data: Prisma.UserCreateInput): Promise<User> {
    return this.prisma.user.create({ data });
  }

  /**
   * Deletes a sign-up that never proved its email (with its codes and any provider link), so the address
   * can be registered again. Verified accounts, invited users and members are never touched.
   */
  async discardPendingSignup(id: string): Promise<boolean> {
    const { count } = await this.prisma.user.deleteMany({
      where: { id, emailVerifiedAt: null, pendingUntil: { not: null }, memberships: { none: {} } },
    });
    return count === 1;
  }

  update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }

  /** The user with their ACTIVE memberships (oldest first) and each membership's organization. */
  findWithActiveMemberships(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        // Invited (not yet accepted) and deactivated seats grant no access.
        memberships: { where: { status: 'ACTIVE' }, include: { organization: true }, orderBy: { createdAt: 'asc' } },
      },
    });
  }
}
