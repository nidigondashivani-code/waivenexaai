import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';

/**
 * An open database transaction. Services receive it from {@link UnitOfWork.run} and hand it to
 * repository methods unchanged; only repositories use it to query.
 */
export type Transaction = Prisma.TransactionClient;

/** The client a repository method runs on: the shared client, or the transaction it was given. */
export type DbClient = PrismaService | Transaction;

export interface TransactionOptions {
  maxWait?: number;
  timeout?: number;
  isolationLevel?: Prisma.TransactionIsolationLevel;
}

/**
 * Runs several repository calls atomically, so services can group writes into one transaction
 * without depending on Prisma themselves.
 *
 *   await this.uow.run(async (tx) => {
 *     const user = await this.users.create(data, tx);
 *     await this.memberships.add(user.id, orgId, tx);
 *   });
 */
@Injectable()
export class UnitOfWork {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(work: (tx: Transaction) => Promise<T>, options?: TransactionOptions): Promise<T> {
    return this.prisma.$transaction(work, options);
  }
}
