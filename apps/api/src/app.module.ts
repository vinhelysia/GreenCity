import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthenticatedGuard } from './authz/authenticated.guard';
import { RolesGuard } from './authz/roles.guard';
import { resolveClientIp } from './common/client-ip';
import { OriginGuard } from './common/origin.guard';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { SessionModule } from './auth/session.module';
import { AuthzModule } from './authz/authz.module';
import { ChatwootModule } from './chatwoot/chatwoot.module';
import { HealthModule } from './health/health.module';
import { LocationModule } from './location/location.module';
import { MailModule } from './mail/mail.module';
import { MarketplaceModule } from './marketplace/marketplace.module';
import { MediaModule } from './media/media.module';
import { PaymentModule } from './payment/payment.module';
import { PrismaModule } from './prisma/prisma.module';
import { PointsModule } from './points/points.module';
import { StorageModule } from './storage/storage.module';
import { CleanupModule } from './cleanup/cleanup.module';
import { StatsModule } from './stats/stats.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([
      {
        // High default so non-login routes are not constrained; login overrides via @Throttle.
        name: 'default',
        ttl: 60_000,
        limit: 1000,
        getTracker: (req) => resolveClientIp(req),
      },
    ]),
    PrismaModule,
    AuditModule,
    SessionModule,
    StorageModule,
    MailModule,
    HealthModule,
    AuthzModule,
    AuthModule,
    MediaModule,
    LocationModule,
    MarketplaceModule,
    PaymentModule,
    CleanupModule,
    PointsModule,
    StatsModule,
    ChatwootModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: OriginGuard,
    },
    {
      provide: APP_GUARD,
      useClass: AuthenticatedGuard,
    },
    {
      provide: APP_GUARD,
      useClass: RolesGuard,
    },
  ],
})
export class AppModule {}
