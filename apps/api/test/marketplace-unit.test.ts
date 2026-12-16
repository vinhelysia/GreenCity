import type { AuthContext } from '../src/authz/auth-context';
import { Prisma } from '@prisma/client';
import { ScrapRequestService } from '../src/marketplace/scrap-request.service';
import { ListingService } from '../src/marketplace/listing.service';
import { resolveDemoPassword } from '../prisma/seed-password';

/**
 * Prisma-mocked unit lane for the two money/ownership rules that must never
 * regress silently: an admin cannot quote outside the published band, and a
 * seller cannot reserve their own listing. No database involved.
 */
describe('marketplace unit', () => {
  it('allows the demo password only for a loopback database', () => {
    expect(resolveDemoPassword('postgresql://localhost/greencity')).toBe('GreenCity-Demo-2026');
    expect(resolveDemoPassword('postgresql://[::1]:5432/greencity')).toBe('GreenCity-Demo-2026');
    expect(() => resolveDemoPassword('postgresql://db.example/greencity')).toThrow('DEMO_PASSWORD is required');
    expect(resolveDemoPassword('postgresql://db.example/greencity', 'secret')).toBe('secret');
  });

  it('rejects an admin quote outside the published price band', async () => {
    const prisma = {
      scrapRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-1',
          sellerId: 'seller-1',
          status: 'SUBMITTED',
          category: {
            id: 'cat-1',
            name: 'Chai nhựa PET',
            minPricePerKgVnd: 1000,
            maxPricePerKgVnd: 1500,
            active: true,
          },
        }),
      },
    };
    const service = new ScrapRequestService(
      prisma as never,
      { record: jest.fn() } as never,
    );
    const auth = {
      user: { id: 'admin-1' },
      roles: ['ADMIN'],
      sessionId: 's',
    } as AuthContext;

    await expect(
      service.adminQuote(auth, 'req-1', { pricePerKgVnd: 2000 }),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'QUOTE_OUT_OF_PUBLISHED_RANGE' },
    });
  });

  it('accepts an admin quote inside the published price band', async () => {
    const created = {
      id: 'quote-1',
      scrapRequestId: 'req-1',
      pricePerKgVnd: 1200,
      status: 'PENDING',
      createdAt: new Date(),
      acceptedAt: null,
    };
    const tx = {
      quote: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        create: jest.fn().mockResolvedValue(created),
      },
      scrapRequest: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const prisma = {
      scrapRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-1',
          sellerId: 'seller-1',
          status: 'SUBMITTED',
          category: {
            id: 'cat-1',
            name: 'Chai nhựa PET',
            minPricePerKgVnd: 1000,
            maxPricePerKgVnd: 1500,
            active: true,
          },
        }),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(tx)),
    };
    const service = new ScrapRequestService(
      prisma as never,
      { record: jest.fn() } as never,
    );
    const auth = {
      user: { id: 'admin-1' },
      roles: ['ADMIN'],
      sessionId: 's',
    } as AuthContext;

    const quote = await service.adminQuote(auth, 'req-1', {
      pricePerKgVnd: 1200,
    });
    expect(quote.pricePerKgVnd).toBe(1200);
    expect(quote.status).toBe('PENDING');
  });

  it('maps a pending quote uniqueness conflict to the marketplace contract', async () => {
    const prisma = {
      scrapRequest: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'req-1', status: 'SUBMITTED', category: { minPricePerKgVnd: 1000, maxPricePerKgVnd: 1500 },
        }),
      },
      $transaction: jest.fn().mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'test' }),
      ),
    };
    const service = new ScrapRequestService(prisma as never, { record: jest.fn() } as never);
    const auth = { user: { id: 'admin-1' }, roles: ['ADMIN'], sessionId: 's' } as AuthContext;

    await expect(service.adminQuote(auth, 'req-1', { pricePerKgVnd: 1200 })).rejects.toMatchObject({
      status: 409,
      response: { code: 'PENDING_QUOTE_EXISTS' },
    });
  });

  it('rejects a seller reserving their own listing', async () => {
    const prisma = {
      marketplaceListing: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'listing-1',
          sellerId: 'seller-1',
          status: 'AVAILABLE',
        }),
      },
    };
    const subscriptions = { isEligible: jest.fn().mockResolvedValue(true) };
    const service = new ListingService(
      prisma as never,
      {} as never,
      subscriptions as never,
      { record: jest.fn() } as never,
      {} as never,
    );
    const auth = {
      user: { id: 'seller-1' },
      roles: ['USER'],
      sessionId: 's',
    } as AuthContext;

    await expect(service.reserve(auth, 'listing-1')).rejects.toMatchObject({
      status: 403,
      response: { code: 'CANNOT_RESERVE_OWN_LISTING' },
    });
    expect(subscriptions.isEligible).toHaveBeenCalledWith('seller-1');
  });

  it('checks subscription eligibility before checking listing existence', async () => {
    const prisma = {
      marketplaceListing: { findUnique: jest.fn() },
    };
    const subscriptions = { isEligible: jest.fn().mockResolvedValue(false) };
    const service = new ListingService(
      prisma as never,
      {} as never,
      subscriptions as never,
      { record: jest.fn() } as never,
      {} as never,
    );
    const auth = {
      user: { id: 'buyer-1' },
      roles: ['USER'],
      sessionId: 's',
    } as AuthContext;

    await expect(
      service.reserve(auth, 'does-not-exist'),
    ).rejects.toMatchObject({
      status: 403,
      response: { code: 'SUBSCRIPTION_REQUIRED' },
    });
    expect(prisma.marketplaceListing.findUnique).not.toHaveBeenCalled();
  });
});
