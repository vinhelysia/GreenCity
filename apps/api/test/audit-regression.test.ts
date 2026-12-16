import { ConflictException, type ArgumentsHost, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Prisma } from '@prisma/client';
import type { AuthContext } from '../src/authz/auth-context';
import { AuthService } from '../src/auth/auth.service';
import { resolveClientIp } from '../src/common/client-ip';
import { ApiExceptionFilter } from '../src/common/http-exception.filter';
import { OriginGuard, SkipOriginCheck } from '../src/common/origin.guard';
import { requestIdMiddleware } from '../src/common/request-id';
import { loadEnv } from '../src/config/env';
import { SubscriptionService } from '../src/marketplace/subscription.service';
import { MediaService } from '../src/media/media.service';
import sharp from 'sharp';

const baseEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
};

describe('audit regressions', () => {
  it('performs password verification for an unknown login account', async () => {
    const prisma = { user: { findUnique: jest.fn().mockResolvedValue(null) } };
    const passwords = { verify: jest.fn().mockResolvedValue(false) };
    const service = new AuthService(
      prisma as never,
      passwords as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.login(
        { email: 'missing@example.com', password: 'password-123' },
        {},
      ),
    ).rejects.toMatchObject({ status: 401 });
    expect(passwords.verify).toHaveBeenCalledTimes(1);
    expect(passwords.verify.mock.calls[0]?.[0]).toMatch(/^\$argon2id\$/);
  });

  it.each(['*', 'not-an-origin', 'https://example.com/path'])(
    'rejects invalid CORS_ORIGINS entry %s',
    (origin) => {
      expect(() => loadEnv({ ...baseEnv, CORS_ORIGINS: origin })).toThrow(
        'Invalid environment configuration',
      );
    },
  );

  it('rejects multiple Origin headers', () => {
    // A real Reflector with no metadata on the context: the route under test
    // has not opted out of the Origin check, which is the point.
    const guard = new OriginGuard(new Reflector());
    const req = {
      method: 'POST',
      headers: { origin: 'http://localhost:3000' },
      headersDistinct: {
        origin: ['http://localhost:3000', 'https://evil.example'],
      },
      cookies: { gc_session: 'opaque-session-token' },
    };
    const context = {
      switchToHttp: () => ({ getRequest: () => req }),
      getHandler: () => function handler() {},
      getClass: () => class Controller {},
    } as unknown as ExecutionContext;

    expect(() => guard.canActivate(context)).toThrow('Origin is not allowed');
  });

  it('honours SkipOriginCheck on the decorated route and nowhere else', () => {
    class WebhookLike {
      @SkipOriginCheck()
      handle(): void {}
    }
    class OrdinaryLike {
      handle(): void {}
    }

    const guard = new OriginGuard(new Reflector());
    // The shape payOS arrives in: unsafe method, no Origin, no session.
    const req = {
      method: 'POST',
      headers: {},
      headersDistinct: {},
      cookies: {},
    };
    const contextFor = (target: object, handler: unknown) =>
      ({
        switchToHttp: () => ({ getRequest: () => req }),
        getHandler: () => handler,
        getClass: () => target,
      }) as unknown as ExecutionContext;

    expect(
      guard.canActivate(
        contextFor(WebhookLike, WebhookLike.prototype.handle),
      ),
    ).toBe(true);

    // The exemption is opt-in: an identical request on any other route still
    // fails, which is what keeps this from becoming an app-wide CSRF hole.
    expect(() =>
      guard.canActivate(
        contextFor(OrdinaryLike, OrdinaryLike.prototype.handle),
      ),
    ).toThrow('Origin is not allowed');
  });

  it('removes a stored upload when the metadata write fails', async () => {
    const png = await sharp({
      create: {
        width: 1,
        height: 1,
        channels: 3,
        background: { r: 1, g: 2, b: 3 },
      },
    })
      .png()
      .toBuffer();
    const prisma = {
      mediaAsset: {
        create: jest.fn().mockRejectedValue(new Error('database down')),
      },
    };
    const storage = {
      driver: 'local',
      putObject: jest.fn().mockResolvedValue({ key: 'key', uri: 'internal' }),
      deleteObject: jest.fn().mockResolvedValue(undefined),
    };
    const service = new MediaService(
      prisma as never,
      storage as never,
      { record: jest.fn() } as never,
    );
    const auth = {
      user: { id: 'owner' },
      roles: ['USER'],
      sessionId: 'session',
    } as AuthContext;

    await expect(
      service.upload(auth, {
        buffer: png,
        mimetype: 'image/png',
        originalname: 'image.png',
      }),
    ).rejects.toThrow('database down');
    expect(storage.deleteObject).toHaveBeenCalledTimes(1);
    expect(storage.deleteObject).toHaveBeenCalledWith(
      storage.putObject.mock.calls[0]?.[0].key,
    );
  });

  describe('resolveClientIp', () => {
    const oldTrustProxy = process.env.TRUST_PROXY;
    const oldDb = process.env.DATABASE_URL;

    beforeEach(() => {
      process.env.DATABASE_URL = baseEnv.DATABASE_URL;
    });

    afterEach(() => {
      if (oldTrustProxy === undefined) delete process.env.TRUST_PROXY;
      else process.env.TRUST_PROXY = oldTrustProxy;
      if (oldDb === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = oldDb;
    });

    it('ignores proxy headers when TRUST_PROXY is 0', () => {
      process.env.TRUST_PROXY = '0';
      expect(
        resolveClientIp({
          headers: {
            'true-client-ip': '203.0.113.9',
            'cf-connecting-ip': '203.0.113.8',
            'x-forwarded-for': '203.0.113.7',
          },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('10.0.0.1');
    });

    it('prefers True-Client-IP then CF-Connecting-IP over X-Forwarded-For when trusted', () => {
      process.env.TRUST_PROXY = '1';
      expect(
        resolveClientIp({
          headers: {
            'true-client-ip': ['', ' 203.0.113.9 '],
            'cf-connecting-ip': '203.0.113.8',
            'x-forwarded-for': '198.51.100.1, 203.0.113.7',
          },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('203.0.113.9');

      expect(
        resolveClientIp({
          headers: {
            'true-client-ip': 'not-an-ip',
            'cf-connecting-ip': '203.0.113.8',
            'x-forwarded-for': '198.51.100.1, 203.0.113.7',
          },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('203.0.113.8');
    });

    it('parses X-Forwarded-For from the right by TRUST_PROXY and fails closed on invalid IP', () => {
      process.env.TRUST_PROXY = '1';
      expect(
        resolveClientIp({
          headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.10' },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('203.0.113.10');

      process.env.TRUST_PROXY = '2';
      expect(
        resolveClientIp({
          headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.10, 10.0.0.2' },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('203.0.113.10');

      expect(
        resolveClientIp({
          headers: { 'x-forwarded-for': 'not-an-ip, 10.0.0.2' },
          socket: { remoteAddress: '10.0.0.1' },
        }),
      ).toBe('10.0.0.1');
    });
  });

  describe('requestIdMiddleware', () => {
    it('accepts valid trimmed request IDs and replaces invalid ones', () => {
      const run = (headerValue: string | undefined) => {
        const req = { header: () => headerValue } as never;
        const headers: Record<string, string> = {};
        const res = {
          setHeader: (k: string, v: string) => {
            headers[k] = v;
          },
        } as never;
        const next = jest.fn();
        requestIdMiddleware(req, res, next);
        expect(next).toHaveBeenCalledTimes(1);
        return (req as { requestId: string }).requestId;
      };

      expect(run('  req_123.abc-XYZ  ')).toBe('req_123.abc-XYZ');

      for (const bad of [
        undefined,
        '',
        '   ',
        'has space',
        'bad\nnewline',
        'bad/slash',
        'a'.repeat(129),
      ]) {
        expect(run(bad)).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
        );
      }
    });
  });

  describe('ApiExceptionFilter', () => {
    function invokeFilter(exception: unknown, headersSent = false) {
      const filter = new ApiExceptionFilter();
      const json = jest.fn();
      const status = jest.fn().mockReturnValue({ json });
      const res = { headersSent, status };
      const req = { requestId: 'req-1' };
      const host = {
        switchToHttp: () => ({
          getResponse: () => res,
          getRequest: () => req,
        }),
      } as unknown as ArgumentsHost;
      filter.catch(exception, host);
      return { status, json };
    }

    it('returns early when headersSent is already true', () => {
      const { status } = invokeFilter(new Error('late'), true);
      expect(status).not.toHaveBeenCalled();
    });

    it('maps Express body-parser 400 and 413 errors cleanly', () => {
      const parseErr = Object.assign(new SyntaxError('Unexpected token'), {
        status: 400,
        type: 'entity.parse.failed',
      });
      const r400 = invokeFilter(parseErr);
      expect(r400.status).toHaveBeenCalledWith(400);
      expect(r400.json).toHaveBeenCalledWith({
        error: {
          code: 'INVALID_JSON',
          message: 'Malformed JSON request body',
          requestId: 'req-1',
        },
      });

      const largeErr = Object.assign(new Error('request entity too large'), {
        status: 413,
        type: 'entity.too.large',
      });
      const r413 = invokeFilter(largeErr);
      expect(r413.status).toHaveBeenCalledWith(413);
      expect(r413.json).toHaveBeenCalledWith({
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Request body is too large',
          requestId: 'req-1',
        },
      });

      const generic4xx = Object.assign(new Error('Unsupported encoding'), {
        statusCode: 415,
        type: 'encoding.unsupported',
      });
      const r415 = invokeFilter(generic4xx);
      expect(r415.status).toHaveBeenCalledWith(415);
      expect(r415.json).toHaveBeenCalledWith({
        error: {
          code: 'BAD_REQUEST',
          message: 'Unsupported encoding',
          requestId: 'req-1',
        },
      });
    });
  });

  describe('AuthService.register phone normalization and P2002', () => {
    it('normalizes phone whitespace and hyphens before storing', async () => {
      const prisma = {
        user: {
          create: jest.fn().mockResolvedValue({
            id: 'u1',
            email: 'a@example.com',
            displayName: null,
            phone: '0901234567',
            roles: ['USER'],
            status: 'ACTIVE',
            createdAt: new Date(),
          }),
        },
      };
      const service = new AuthService(
        prisma as never,
        { hash: jest.fn().mockResolvedValue('hash') } as never,
        { createSession: jest.fn().mockResolvedValue({ rawToken: 'tok' }) } as never,
        { record: jest.fn() } as never,
      );

      await service.register(
        { email: 'a@example.com', password: 'password-123', phone: ' 090-123 4567 ' },
        {},
      );
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ phone: '0901234567' }),
        }),
      );
    });

    it('maps phone unique violation to PHONE_TAKEN and email to EMAIL_TAKEN', async () => {
      const makeService = (target: unknown) =>
        new AuthService(
          {
            user: {
              create: jest.fn().mockRejectedValue(
                new Prisma.PrismaClientKnownRequestError('unique', {
                  code: 'P2002',
                  clientVersion: 'test',
                  meta: { target },
                }),
              ),
            },
          } as never,
          { hash: jest.fn().mockResolvedValue('hash') } as never,
          {} as never,
          {} as never,
        );

      await expect(
        makeService(['phone']).register(
          { email: 'a@example.com', password: 'password-123', phone: '0901234567' },
          {},
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'PHONE_TAKEN' },
      });

      await expect(
        makeService(['email']).register(
          { email: 'a@example.com', password: 'password-123' },
          {},
        ),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'EMAIL_TAKEN' },
      });
    });
  });

  it('MediaService.getAuthorized returns 404 when the storage object is missing', async () => {
    const prisma = {
      mediaAsset: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'asset-1',
          ownerId: 'owner-1',
          objectKey: 'media/owner-1/missing.png',
          contentType: 'image/png',
          deletedAt: null,
        }),
      },
    };
    const storage = {
      getObject: jest.fn().mockRejectedValue(new Error('ENOENT')),
    };
    const service = new MediaService(
      prisma as never,
      storage as never,
      { record: jest.fn() } as never,
    );
    const auth = {
      user: { id: 'owner-1' },
      roles: ['USER'],
      sessionId: 's1',
    } as AuthContext;

    await expect(service.getAuthorized(auth, 'asset-1')).rejects.toMatchObject({
      status: 404,
      response: { code: 'MEDIA_NOT_FOUND' },
    });
  });

  describe('SubscriptionService stacked passes', () => {
    it('returns the furthest active expiresAt when passes are stacked', async () => {
      const now = Date.now();
      const current = {
        id: 'sub-1',
        userId: 'buyer-1',
        status: 'ACTIVE',
        startsAt: new Date(now - 10_000),
        expiresAt: new Date(now + 10 * 86_400_000),
        note: null,
        createdAt: new Date(),
      };
      const stacked = {
        ...current,
        id: 'sub-2',
        startsAt: current.expiresAt,
        expiresAt: new Date(now + 40 * 86_400_000),
      };
      const prisma = {
        subscription: {
          findFirst: jest
            .fn()
            .mockResolvedValueOnce(current)
            .mockResolvedValueOnce(stacked),
        },
      };
      const service = new SubscriptionService(
        prisma as never,
        { record: jest.fn() } as never,
      );

      const res = await service.me('buyer-1');
      expect(res.eligible).toBe(true);
      expect(res.subscription?.expiresAt).toBe(stacked.expiresAt.toISOString());
    });

    it('grantByAdmin refuses when a future stacked ACTIVE pass already exists', async () => {
      const future = {
        id: 'sub-future',
        userId: 'buyer-1',
        status: 'ACTIVE',
        startsAt: new Date(Date.now() + 5 * 86_400_000),
        expiresAt: new Date(Date.now() + 35 * 86_400_000),
      };
      const prisma = {
        user: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'buyer-1',
            email: 'buyer@example.com',
          }),
        },
        subscription: {
          findFirst: jest.fn().mockResolvedValue(future),
        },
      };
      const service = new SubscriptionService(
        prisma as never,
        { record: jest.fn() } as never,
      );
      const auth = {
        user: { id: 'admin-1' },
        roles: ['ADMIN'],
        sessionId: 's1',
      } as AuthContext;

      await expect(
        service.grantByAdmin(auth, {
          email: 'buyer@example.com',
          durationDays: 30,
          note: 'test',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
