import { Injectable } from '@nestjs/common';
import {
  AccountHistorySchema,
  PickupUpdatesSchema,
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
