import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import {
  AccountHistorySchema,
  PickupUpdatesSchema,
  ProjectShowcaseSchema,
  StatementSchema,
  type ProjectShowcase,
  type AccountHistory,
} from '@greencity/shared';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Small account-only read model for data that has no existing owner list.
 * Profile, points, sell requests, cleanup reports, and current pass deliberately
 * stay on their established endpoints instead of growing this into a dashboard
 * mega endpoint.
 */
@Injectable()
export class AccountHistoryService {
  constructor(private readonly prisma: PrismaService) {}

  async getShowcase(userId: string) {
    const draft = await this.prisma.projectShowcase.findUnique({ where: { userId } });
    return ProjectShowcaseSchema.parse(draft ?? { version: 0, images: [], videos: [] });
  }

  async saveShowcase(userId: string, { version, images, videos }: ProjectShowcase) {
    return this.prisma.$transaction(async (tx) => {
      const ids = images.map(({ id }) => id);
      const owned = await tx.mediaAsset.count({
        where: {
          id: { in: ids }, ownerId: userId, deletedAt: null,
          contentType: { in: ['image/jpeg', 'image/png', 'image/webp'] },
          byteSize: { lte: 2 * 1024 * 1024 },
        },
      });
      if (owned !== ids.length) throw new BadRequestException('Invalid image selection');
      // A stale tab cannot overwrite newer captions or video links.
      const saved = version === 0
        ? await tx.projectShowcase.createMany({ data: [{ userId, images, videos }], skipDuplicates: true })
        : await tx.projectShowcase.updateMany({
            where: { userId, version }, data: { images, videos, version: { increment: 1 } },
          });
      if (!saved.count) throw new ConflictException('Showcase was edited in another tab');
      return { version: version + 1, images, videos };
    });
  }

  async getStatement(userId: string) {
    // Only settled amounts belong here. Never substitute an estimate for a
    // legacy handover with no receipt or count a pending payment as paid.
    const rows = await this.prisma.$queryRaw<{
      id: string; kind: string; amount: number; points: number; date: Date;
    }[]>`
      SELECT r.id, CASE WHEN l."sellerId" = ${userId} THEN 'SALE' ELSE 'PURCHASE' END AS kind,
             r."sellerReceivedAmountVnd" AS amount, COALESCE(p.delta, 0) AS points, r."completedAt" AS date
      FROM "Reservation" r JOIN "MarketplaceListing" l ON r."listingId" = l.id
      LEFT JOIN "PointEntry" p ON p."referenceId" = l.id AND p.reason = 'LISTING_COMPLETED'
        AND p."userId" = ${userId}
      WHERE (r."buyerId" = ${userId} OR l."sellerId" = ${userId}) AND r.status = 'COMPLETED'
        AND r."completedAt" IS NOT NULL AND r."sellerReceivedAmountVnd" > 0
      UNION ALL
      SELECT id, 'PASS', "amountVnd", 0, "paidAt"
      FROM "SubscriptionPayment"
      WHERE "userId" = ${userId} AND status = 'PAID' AND "paidAt" IS NOT NULL
      ORDER BY date DESC, id DESC LIMIT 100
    `;
    return StatementSchema.parse(rows.map((row) => ({ ...row, date: row.date.toISOString() })));
  }

  async getPickupUpdates(userId: string) {
    // Each schedule, cancellation and completion writes an audit event in
    // the reservation transaction. Use its timestamp, not the appointment
    // date, so moving an older pickup earlier still surfaces it as new.
    const rows = await this.prisma.$queryRaw<{
      reservationId: string;
      categoryName: string;
      status: string;
      scheduledAt: Date | null;
      updatedAt: Date;
    }[]>`
      SELECT r.id AS "reservationId", l."categoryName", r.status::text AS status,
             r."scheduledAt", MAX(a."createdAt") AS "updatedAt"
      FROM "Reservation" r
      JOIN "MarketplaceListing" l ON l.id = r."listingId"
      JOIN "AuditLog" a ON a."targetId" = r.id AND a."targetType" = 'Reservation'
      WHERE (r."buyerId" = ${userId} OR l."sellerId" = ${userId})
        AND a.action IN ('reservation.schedule', 'reservation.cancel', 'reservation.complete')
      GROUP BY r.id, l."categoryName"
      ORDER BY "updatedAt" DESC, r.id DESC
      LIMIT 10
    `;
    return PickupUpdatesSchema.parse({
      userId,
      updates: rows.map((row) => ({
        ...row,
        scheduledAt: row.status === 'RESERVED' ? row.scheduledAt?.toISOString() ?? null : null,
        updatedAt: row.updatedAt.toISOString(),
      })),
    });
  }

  async getRecent(userId: string, limit: number): Promise<AccountHistory> {
    const [reservations, subscriptions, payments] = await Promise.all([
      this.prisma.reservation.findMany({
        where: { OR: [{ buyerId: userId }, { listing: { sellerId: userId } }] },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        select: {
          id: true,
          buyerId: true,
          status: true,
          createdAt: true,
          listing: {
            select: {
              categoryName: true,
              estimatedWeightKg: true,
              buyerPricePerKgVnd: true,
            },
          },
        },
      }),
      this.prisma.subscription.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        select: {
          id: true,
          status: true,
          startsAt: true,
          expiresAt: true,
        },
      }),
      this.prisma.subscriptionPayment.findMany({
        where: { userId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit,
        select: {
          id: true,
          provider: true,
          status: true,
          amountVnd: true,
          createdAt: true,
          paidAt: true,
        },
      }),
    ]);

    // The shared schema is a final safe-output gate. The selects above are
    // intentionally narrow too, so provider checkout URLs/IDs never enter this
    // service's process data in the first place.
    return AccountHistorySchema.parse({
      reservations: reservations.map((reservation) => ({
        id: reservation.id,
        categoryName: reservation.listing.categoryName,
        estimatedWeightKg: reservation.listing.estimatedWeightKg,
        buyerPricePerKgVnd: reservation.listing.buyerPricePerKgVnd,
        estimatedTotalVnd: Math.round(
          reservation.listing.buyerPricePerKgVnd *
            reservation.listing.estimatedWeightKg,
        ),
        status: reservation.status,
        role: reservation.buyerId === userId ? 'BUYER' : 'SELLER',
        createdAt: reservation.createdAt.toISOString(),
      })),
      subscriptions: subscriptions.map((subscription) => ({
        id: subscription.id,
        status: subscription.status,
        startsAt: subscription.startsAt.toISOString(),
        expiresAt: subscription.expiresAt.toISOString(),
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        provider: payment.provider,
        status: payment.status,
        amountVnd: payment.amountVnd,
        createdAt: payment.createdAt.toISOString(),
        paidAt: payment.paidAt?.toISOString() ?? null,
      })),
    });
  }
}
