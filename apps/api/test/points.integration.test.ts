import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { RewardOffersSchema, type RewardOffers } from '@greencity/shared';
import { AppModule } from '../src/app.module';
import { ApiExceptionFilter } from '../src/common/http-exception.filter';
import { requestIdMiddleware } from '../src/common/request-id';
import { PrismaService } from '../src/prisma/prisma.service';
import './setup-env';

describe('Points integration', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let adminCookie: string;
  let adminId: string;
  let categoryId: string;
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

  // Test-owned RewardOffer rows for the GET /points/offers describe block
  // below. Seeded once here (not per-test) so the sortOrder/slug tiebreak
  // assertions compare against a fixed, known set of rows. Every sortOrder
  // here is far above the shipped catalog's 10..60, so these sort after it.
  const offerLow = `offer-low-${suffix}`;
  const offerHigh = `offer-high-${suffix}`;
  // Same sortOrder, and "a" < "b" lexicographically — this pair is what proves
  // the tiebreak is the slug rather than insertion order.
  const offerTieA = `offer-tie-a-${suffix}`;
  const offerTieB = `offer-tie-b-${suffix}`;
  const offerInactive = `offer-inactive-${suffix}`;
  const testOfferSlugs = [
    offerLow,
    offerHigh,
    offerTieA,
    offerTieB,
    offerInactive,
  ];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(requestIdMiddleware);
    app.use(cookieParser());
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.init();
    prisma = app.get(PrismaService);

    const admin = await register('admin');
    adminCookie = admin.cookie;
    adminId = admin.userId;
    await prisma.user.update({
      where: { id: admin.userId },
      data: { roles: ['ADMIN'] },
    });

    const category = await prisma.scrapCategory.create({
      data: {
        name: `Points Test Category ${suffix}`,
        minPricePerKgVnd: 1000,
        maxPricePerKgVnd: 2000,
      },
    });
    categoryId = category.id;

    // Two active offers with distinct sortOrder, an active pair sharing the
    // SAME sortOrder (proves the slug tiebreak), and one inactive offer that
    // must never appear in the response. Insertion order is deliberately not
    // the expected output order.
    await prisma.rewardOffer.createMany({
      data: [
        {
          slug: offerTieB,
          merchantNameVi: `Thử nghiệm hoà B ${suffix}`,
          merchantNameEn: `Test Merchant Tie B ${suffix}`,
          offerVi: 'Ưu đãi thử nghiệm hoà B',
          offerEn: 'Tied test offer B',
          pointsCost: 300,
          sortOrder: 1500,
        },
        {
          slug: offerTieA,
          merchantNameVi: `Thử nghiệm hoà A ${suffix}`,
          merchantNameEn: `Test Merchant Tie A ${suffix}`,
          offerVi: 'Ưu đãi thử nghiệm hoà A',
          offerEn: 'Tied test offer A',
          pointsCost: 300,
          sortOrder: 1500,
        },
        {
          slug: offerHigh,
          merchantNameVi: `Thử nghiệm cao ${suffix}`,
          merchantNameEn: `Test Merchant High ${suffix}`,
          offerVi: 'Ưu đãi thử nghiệm cao',
          offerEn: 'High test offer',
          pointsCost: 200,
          sortOrder: 2000,
        },
        {
          slug: offerLow,
          merchantNameVi: `Thử nghiệm thấp ${suffix}`,
          merchantNameEn: `Test Merchant Low ${suffix}`,
          offerVi: 'Ưu đãi thử nghiệm thấp',
          offerEn: 'Low test offer',
          pointsCost: 100,
          sortOrder: 1000,
        },
        {
          slug: offerInactive,
          merchantNameVi: `Thử nghiệm ẩn ${suffix}`,
          merchantNameEn: `Test Merchant Inactive ${suffix}`,
          offerVi: 'Ưu đãi thử nghiệm ẩn',
          offerEn: 'Inactive test offer',
          pointsCost: 400,
          sortOrder: 500,
          isActive: false,
        },
      ],
    });
  });

  afterAll(async () => {
    if (prisma) {
      const users = await prisma.user.findMany({
        where: { email: { contains: `@points-${suffix}.test` } },
      });
      const userIds = users.map((user) => user.id);
      await prisma.pointEntry
        .deleteMany({ where: { userId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.reservation
        .deleteMany({ where: { buyerId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.marketplaceListing
        .deleteMany({ where: { sellerId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.quote
        .deleteMany({ where: { scrapRequest: { sellerId: { in: userIds } } } })
        .catch(() => undefined);
      await prisma.scrapRequest
        .deleteMany({ where: { sellerId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.cleanupReport
        .deleteMany({ where: { reporterId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.mediaAsset
        .deleteMany({ where: { ownerId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.session
        .deleteMany({ where: { userId: { in: userIds } } })
        .catch(() => undefined);
      await prisma.user
        .deleteMany({ where: { id: { in: userIds } } })
        .catch(() => undefined);
      await prisma.scrapCategory
        .deleteMany({ where: { id: categoryId } })
        .catch(() => undefined);
      await prisma.rewardOffer
        .deleteMany({ where: { slug: { in: testOfferSlugs } } })
        .catch(() => undefined);
    }
    if (app) {
      await app.close();
    }
  });

  function email(name: string): string {
    return `${name}@points-${suffix}.test`;
  }

  function cookieFrom(response: request.Response): string {
    const raw = response.headers['set-cookie'];
    const cookies = Array.isArray(raw) ? raw : raw ? [raw] : [];
    if (cookies.length === 0) {
      throw new Error('expected Set-Cookie header');
    }
    return cookies[0]!;
  }

  async function register(name: string): Promise<{
    userId: string;
    cookie: string;
  }> {
    const response = await request(app.getHttpServer())
      .post('/auth/register')
      .set('Origin', 'http://localhost:3000')
      .send({
        email: email(name),
        password: 'password-123',
        displayName: name,
      });
    expect(response.status).toBe(201);
    return { userId: response.body.user.id, cookie: cookieFrom(response) };
  }

  async function createMedia(ownerId: string, name: string): Promise<string> {
    const media = await prisma.mediaAsset.create({
      data: {
        ownerId,
        objectKey: `points-test/${suffix}/${name}`,
        contentType: 'image/png',
        byteSize: 1,
      },
    });
    return media.id;
  }

  async function createReservedListing(
    sellerId: string,
    name: string,
    estimatedWeightKg: number,
    sellerPricePerKgVnd: number,
  ): Promise<{ listingId: string; reservationId: string }> {
    const mediaAssetId = await createMedia(sellerId, `${name}-listing`);
    const scrapRequest = await prisma.scrapRequest.create({
      data: {
        sellerId,
        categoryId,
        estimatedWeightKg,
        mediaAssetId,
        status: 'ACCEPTED',
      },
    });
    const quote = await prisma.quote.create({
      data: {
        scrapRequestId: scrapRequest.id,
        pricePerKgVnd: sellerPricePerKgVnd,
        status: 'ACCEPTED',
        acceptedAt: new Date(),
      },
    });
    const listing = await prisma.marketplaceListing.create({
      data: {
        quoteId: quote.id,
        scrapRequestId: scrapRequest.id,
        sellerId,
        categoryName: `Points Test Category ${suffix}`,
        estimatedWeightKg,
        sellerPricePerKgVnd,
        buyerPricePerKgVnd: sellerPricePerKgVnd,
        status: 'RESERVED',
        mediaAssetId,
      },
    });
    const reservation = await prisma.reservation.create({ data: { listingId: listing.id, buyerId: adminId } });
    return { listingId: listing.id, reservationId: reservation.id };
  }

  async function createSubmittedReport(
    reporterId: string,
    name: string,
  ): Promise<string> {
    const mediaAssetId = await createMedia(reporterId, `${name}-cleanup`);
    const report = await prisma.cleanupReport.create({
      data: {
        reporterId,
        description: `Cleanup report ${name}`,
        mediaAssetId,
      },
    });
    return report.id;
  }

  async function completeListing(reservationId: string) {
    return request(app.getHttpServer())
      .post(`/admin/reservations/${reservationId}/complete`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', adminCookie)
      .send({ actualWeightKg: 1.8, sellerReceivedAmountVnd: 2700, receiptNote: 'Cash receipt POINTS-001' });
  }

  async function verifyCleanup(reportId: string) {
    return request(app.getHttpServer())
      .post(`/admin/cleanup-reports/${reportId}/verify`)
      .set('Origin', 'http://localhost:3000')
      .set('Cookie', adminCookie);
  }

  it('awards the seller from a RESERVED listing using the configured formula', async () => {
    const seller = await register('listing-award-seller');
    const { reservationId } = await createReservedListing(
      seller.userId,
      'award',
      2.5,
      1500,
    );

    const completed = await completeListing(reservationId);
    expect(completed.status).toBe(201);

    const points = await request(app.getHttpServer())
      .get('/points/me')
      .set('Cookie', seller.cookie);
    expect(points.status).toBe(200);
    expect(points.body).toMatchObject({
      balance: 2,
      entries: [{ delta: 2, reason: 'LISTING_COMPLETED' }],
    });
    expect(points.body.entries).toHaveLength(1);
    expect(points.body.entries[0].occurredAt).toEqual(expect.any(String));
    const statement = await request(app.getHttpServer()).get('/account/statement').set('Cookie', seller.cookie).expect(200);
    expect(statement.body).toEqual([{ id: reservationId, kind: 'SALE', amount: 2700, points: 2, date: expect.any(String) }]);
    const buyer = await request(app.getHttpServer()).get('/account/statement').set('Cookie', adminCookie).expect(200);
    expect(buyer.body).toContainEqual(expect.objectContaining({ id: reservationId, kind: 'PURCHASE', amount: 2700, points: 0 }));
    await request(app.getHttpServer()).get('/account/statement').expect(401);
  });

  it('redeems the digital gift once even on concurrent requests and only after earning enough', async () => {
    const owner = await register('gift-owner');
    const redeem = () => request(app.getHttpServer()).post('/points/city-art')
      .set('Cookie', owner.cookie).set('Origin', 'http://localhost:3000');
    await redeem().expect(409);
    const report = await createSubmittedReport(owner.userId, 'gift-owner');
    await prisma.cleanupReport.update({ where: { id: report }, data: { latitude: 10.73333, longitude: 106.64999 } });
    const areaCount = async () => {
      const response = await request(app.getHttpServer()).get('/cleanup-reports/areas').expect(200);
      const area = response.body.find((r: { x: number; y: number }) => r.x === 2132 && r.y === 214);
      if (area) expect(Object.keys(area).sort()).toEqual(['count', 'x', 'y']);
      return area?.count ?? 0;
    };
    const before = await areaCount();
    expect((await verifyCleanup(report)).status).toBe(201);
    expect(await areaCount()).toBe(before + 1);
    const results = await Promise.all([redeem(), redeem()]);
    for (const result of results) {
      expect(result.status).toBe(201);
      expect(result.body.balance).toBe(0);
      expect(result.body.entries).toHaveLength(2);
      expect(result.body.entries).toContainEqual(expect.objectContaining({ reason: 'DIGITAL_REWARD', delta: -50 }));
    }
  });

  it('keeps private showcase drafts versioned and rejects other owners, insecure links and excessive uploads', async () => {
    const owner = await register('gallery-owner');
    const outsider = await register('gallery-other');
    const id = await createMedia(owner.userId, 'gallery');
    const image = { id, caption: 'Mobile demo' };
    const video = { title: 'Demo', description: '', url: 'https://example.org/demo' };
    const body = { version: 0, images: [image], videos: [video] };
    const save = (data: unknown, cookie = owner.cookie) => request(app.getHttpServer()).post('/account/showcase')
      .set('Origin', 'http://localhost:3000').set('Cookie', cookie).send(data as object);
    await save(body, outsider.cookie).expect(400);
    await save({ ...body, videos: [{ ...video, url: 'http://example.org' }] }).expect(400);
    await save({ ...body, images: Array(6).fill(image) }).expect(400);
    await save({ ...body, videos: Array(6).fill(video) }).expect(400);
    await save(body).expect(201);
    await save(body).expect(409);
    const read = (cookie: string) => request(app.getHttpServer()).get('/account/showcase').set('Cookie', cookie).expect(200);
    expect((await read(outsider.cookie)).body.images).toEqual([]);
    expect((await read(owner.cookie)).body).toEqual({ ...body, version: 1 });
    await save({ version: 1, images: [], videos: [] }).expect(201);
    expect((await read(owner.cookie)).body).toEqual({ version: 2, images: [], videos: [] });
  });

  it('rejects completing the same listing twice without a duplicate ledger row', async () => {
    const seller = await register('listing-idempotent-seller');
    const { listingId, reservationId } = await createReservedListing(
      seller.userId,
      'idempotent',
      1,
      1000,
    );

    expect((await completeListing(reservationId)).status).toBe(201);
    const second = await completeListing(reservationId);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('RESERVATION_NOT_ACTIVE');
    expect(
      await prisma.pointEntry.count({
        where: { reason: 'LISTING_COMPLETED', referenceId: listingId },
      }),
    ).toBe(1);
  });

  it('awards 50 points to the reporter when a cleanup report is verified', async () => {
    const reporter = await register('cleanup-award-reporter');
    const reportId = await createSubmittedReport(reporter.userId, 'award');

    const verified = await verifyCleanup(reportId);
    expect(verified.status).toBe(201);

    const points = await request(app.getHttpServer())
      .get('/points/me')
      .set('Cookie', reporter.cookie);
    expect(points.status).toBe(200);
    expect(points.body).toMatchObject({
      balance: 50,
      entries: [{ delta: 50, reason: 'CLEANUP_VERIFIED' }],
    });
    expect(points.body.entries).toHaveLength(1);
  });

  it('rejects verifying the same cleanup report twice without a duplicate ledger row', async () => {
    const reporter = await register('cleanup-idempotent-reporter');
    const reportId = await createSubmittedReport(reporter.userId, 'idempotent');

    expect((await verifyCleanup(reportId)).status).toBe(201);
    const second = await verifyCleanup(reportId);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('CLEANUP_REPORT_NOT_PENDING');
    expect(
      await prisma.pointEntry.count({
        where: { reason: 'CLEANUP_VERIFIED', referenceId: reportId },
      }),
    ).toBe(1);
  });

  it('returns only the authenticated user points from GET /points/me', async () => {
    const userA = await register('isolation-a');
    const userB = await register('isolation-b');
    const reportId = await createSubmittedReport(userA.userId, 'isolation');
    expect((await verifyCleanup(reportId)).status).toBe(201);

    const pointsA = await request(app.getHttpServer())
      .get('/points/me')
      .set('Cookie', userA.cookie);
    expect(pointsA.body.balance).toBe(50);

    const pointsB = await request(app.getHttpServer())
      .get('/points/me')
      .set('Cookie', userB.cookie);
    expect(pointsB.status).toBe(200);
    expect(pointsB.body).toEqual({ balance: 0, entries: [] });
  });

  it('returns 401 from GET /points/me without authentication', async () => {
    const response = await request(app.getHttpServer()).get('/points/me');
    expect(response.status).toBe(401);
  });

  describe('GET /points/offers', () => {
    function getOffers() {
      return request(app.getHttpServer())
        .get('/points/offers')
        .set('Cookie', adminCookie);
    }

    function testOwnedSlugs(offers: RewardOffers): string[] {
      const mine = new Set(testOfferSlugs);
      return offers.map((o) => o.slug).filter((slug) => mine.has(slug));
    }

    it('returns a body that satisfies RewardOffersSchema', async () => {
      const response = await getOffers();
      expect(response.status).toBe(200);
      // Not safeParse: a failure here should print which field broke.
      expect(() => RewardOffersSchema.parse(response.body)).not.toThrow();
      expect(Array.isArray(response.body)).toBe(true);
    });

    it('serves the catalog installed by the migration, in its documented order', async () => {
      // The only check anywhere that `prisma migrate deploy` — not the seed —
      // is what puts the catalog in a fresh database. If these rows ever move
      // back into prisma/seed.ts, production silently serves an empty page.
      const offers = RewardOffersSchema.parse((await getOffers()).body);
      const shipped = offers
        .map((o) => o.slug)
        .filter((slug) => !testOfferSlugs.includes(slug));

      expect(shipped).toEqual([
        'starbucks-50000',
        'highlands-50000',
        'jollibee-79000',
        'kfc-99000',
        'evn-100000',
        'municipal-water-100000',
      ]);

      const water = offers.find((o) => o.slug === 'municipal-water-100000');
      expect(water).toMatchObject({
        merchantNameVi: 'Nước sạch đô thị',
        merchantNameEn: 'Municipal water',
        pointsCost: 1000,
        demoOnly: true,
      });
    });

    it('orders active offers by sortOrder then slug, stably, and excludes inactive rows', async () => {
      const first = RewardOffersSchema.parse((await getOffers()).body);

      // offerInactive has the lowest sortOrder of the five (500) — if it
      // showed up here at all, it would sort ahead of the other four. Its
      // absence proves the isActive filter runs, not merely that its
      // sortOrder is unfavourable. offerTieA/offerTieB share a sortOrder and
      // were inserted B-before-A, so this order can only come from the slug.
      expect(testOwnedSlugs(first)).toEqual([
        offerLow,
        offerTieA,
        offerTieB,
        offerHigh,
      ]);

      const second = RewardOffersSchema.parse((await getOffers()).body);
      expect(second.map((o) => o.slug)).toEqual(first.map((o) => o.slug));
    });

    it('exposes no internal fields and marks every offer demoOnly', async () => {
      const response = await getOffers();
      expect(response.status).toBe(200);

      const raw = response.body as Array<Record<string, unknown>>;
      expect(raw.length).toBeGreaterThanOrEqual(4);
      for (const offer of raw) {
        expect(Object.keys(offer).sort()).toEqual([
          'demoOnly',
          'merchantNameEn',
          'merchantNameVi',
          'offerEn',
          'offerVi',
          'pointsCost',
          'slug',
        ]);
        expect(offer.demoOnly).toBe(true);
      }
    });

    // Same guard as GET /points/me above: no @Public() on either.
    it('returns 401 from GET /points/offers without authentication', async () => {
      const response = await request(app.getHttpServer()).get('/points/offers');
      expect(response.status).toBe(401);
      expect(
        (await request(app.getHttpServer()).get('/points/me')).status,
      ).toBe(401);
    });
  });
});
