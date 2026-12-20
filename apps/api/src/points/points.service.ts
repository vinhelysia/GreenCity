import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CITY_ART_COST, type PointsBalance, type RewardOffers } from '@greencity/shared';
import { PrismaService } from '../prisma/prisma.service';

// Tunable reward rates; adjust these values when the points policy changes.
const POINTS_RULES = {
  LISTING_COMPLETED: (sellerReceivedAmountVnd: number) =>
    Math.max(1, Math.floor(sellerReceivedAmountVnd / 1000)),
  CLEANUP_VERIFIED: 50,
} as const;

@Injectable()
export class PointsService {
  constructor(private readonly prisma: PrismaService) {}

  async redeemArt(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      // Serialize debits per account. Retries of the same gift are free.
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const referenceId = `city-art:${userId}`;
      const reason = 'DIGITAL_REWARD';
      const existing = await tx.pointEntry.findUnique({
        where: { reason_referenceId: { reason, referenceId } },
      });
      if (existing) return;
      const balance = await tx.pointEntry.aggregate({ where: { userId }, _sum: { delta: true } });
      if ((balance._sum.delta ?? 0) < CITY_ART_COST) throw new ConflictException('Insufficient points');
      await tx.pointEntry.create({ data: { userId, reason, referenceId, delta: -CITY_ART_COST } });
    });
    return this.getBalance(userId);
  }

  awardListingCompleted(
    tx: Prisma.TransactionClient,
    listing: {
      id: string;
      sellerId: string;
    },
    sellerReceivedAmountVnd: number,
  ) {
    return tx.pointEntry.create({
      data: {
        userId: listing.sellerId,
        delta: POINTS_RULES.LISTING_COMPLETED(sellerReceivedAmountVnd),
        reason: 'LISTING_COMPLETED',
        referenceId: listing.id,
      },
    });
  }

  awardCleanupVerified(
    tx: Prisma.TransactionClient,
    report: { id: string; reporterId: string },
  ) {
    return tx.pointEntry.create({
      data: {
        userId: report.reporterId,
        delta: POINTS_RULES.CLEANUP_VERIFIED,
        reason: 'CLEANUP_VERIFIED',
        referenceId: report.id,
      },
    });
  }

  async getBalance(userId: string, limit?: number): Promise<PointsBalance> {
    const [balance, entries] = await Promise.all([
      this.prisma.pointEntry.aggregate({
        where: { userId },
        _sum: { delta: true },
      }),
      this.prisma.pointEntry.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(limit !== undefined ? { take: limit } : {}),
        select: {
          id: true,
          delta: true,
          reason: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      balance: balance._sum.delta ?? 0,
      entries: entries.map(({ createdAt, ...entry }) => ({
        ...entry,
        occurredAt: createdAt.toISOString(),
      })),
    };
  }

  async listOffers(): Promise<RewardOffers> {
    // demoOnly: true in the where-clause (not only the column default) makes
    // "demo-only" a property of this endpoint, not merely of today's data —
    // the query still reads right even if some future row is ever not one.
    // It is also what lets RewardOfferSchema pin demoOnly to the literal true.
    const offers = await this.prisma.rewardOffer.findMany({
      where: { isActive: true, demoOnly: true },
      // slug, not a surrogate id: the tiebreak has to give the same order on
      // every database, and it is the only other column guaranteed unique.
      orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }],
      select: {
        slug: true,
        merchantNameVi: true,
        merchantNameEn: true,
        offerVi: true,
        offerEn: true,
        pointsCost: true,
        demoOnly: true,
      },
    });
    return offers.map((o) => ({ ...o, demoOnly: true as const }));
  }
}
