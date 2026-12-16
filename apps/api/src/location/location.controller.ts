import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import {
  CreateLocationRequestSchema,
  type CreateLocationRequest,
  type ReverseGeocodeResult,
} from '@greencity/shared';
import type { Request } from 'express';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { getRequestId } from '../common/request-id';
import { CurrentUser } from '../authz/current-user.decorator';
import type { AuthContext } from '../authz/auth-context';
import { GeocodingService } from './geocoding.service';
import { LocationService } from './location.service';

const boundedCoord = (min: number, max: number) =>
  z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    z.coerce.number().finite().min(min).max(max),
  );

const ReverseQuerySchema = z.object({
  lat: boundedCoord(-90, 90),
  lng: boundedCoord(-180, 180),
});

@Controller('locations')
export class LocationController {
  constructor(
    private readonly locations: LocationService,
    private readonly geocoding: GeocodingService,
  ) {}

  /**
   * Pin → Vietnamese address components.
   *
   * Authenticated and rate limited to stay within Nominatim's 1 req/s usage
   * policy and prevent abuse as a free geocoding proxy.
   */
  @Get('reverse-geocode')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async reverseGeocode(
    @Query(new ZodValidationPipe(ReverseQuerySchema))
    query: z.infer<typeof ReverseQuerySchema>,
    @Req() req: Request,
  ): Promise<ReverseGeocodeResult> {
    const controller = new AbortController();
    const onClose = () => controller.abort();
    req.on?.('close', onClose);
    try {
      return await this.geocoding.reverse(
        query.lat,
        query.lng,
        controller.signal,
      );
    } finally {
      req.off?.('close', onClose);
    }
  }

  @Post()
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateLocationRequestSchema))
    body: CreateLocationRequest,
    @Req() req: Request,
  ) {
    return this.locations.createExact(auth, body, getRequestId(req));
  }

  /** Exact coordinates — owner or admin only. */
  @Get(':id/exact')
  async exact(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return this.locations.getExact(auth, id, getRequestId(req));
  }

  /** Coarse public view — no street/exact coordinates. */
  @Get(':id/public')
  async publicView(@CurrentUser() auth: AuthContext, @Param('id') id: string) {
    return this.locations.getPublic(auth, id);
  }
}
