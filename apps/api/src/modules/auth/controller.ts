import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import * as service from './service.js';
import { LoginSchema, RegisterSchema, RegisterAdminSchema, ChangePasswordSchema } from './schema.js';
import { AppError } from '../../middleware/errorHandler.js';
import { AuthRequest } from '../../middleware/auth.js';
import { prisma } from '../../lib/prisma.js';

const PORTAL_ROLE_MAP: Record<string, string[]> = {
  superadmin: ['SUPER_ADMIN'],
  management: ['MANAGEMENT', 'ADMINISTRATOR'],
  sales: ['SALES_EXECUTIVE'],
  inventory: ['INVENTORY_USER'],
  accounts: ['ACCOUNTS_USER'],
};

export async function registerHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const body = RegisterSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: body.email } });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    // Security: public registration ONLY assigns the low-privilege SALES_EXECUTIVE role server-side.
    // Elevated roles (SUPER_ADMIN, ADMINISTRATOR, MANAGEMENT, ACCOUNTS_USER) require admin provisioning.
    const defaultRole = await prisma.role.findFirst({ where: { code: 'SALES_EXECUTIVE' } });
    if (!defaultRole) {
      throw new AppError('Registration role is not configured on the server.', 500, 'ROLE_CONFIG_ERROR');
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const userId = randomUUID();

    await prisma.user.create({
      data: {
        id: userId,
        name: body.name,
        email: body.email,
        phone: body.phone,
        passwordHash,
        roleId: defaultRole.id,
        status: 'ACTIVE',
      },
    });

    const store = await prisma.store.findFirst({ where: { isActive: true } });
    if (store) {
      try {
        await prisma.userLocation.create({
          data: {
            id: randomUUID(),
            userId,
            storeId: store.id,
          },
        });
      } catch {}
    }

    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const result = await service.login(body.email, body.password, ip, ua);

    res.cookie('refreshToken', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
    res.cookie('sessionId', result.sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    return res.status(201).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (err) { next(err); }
}

export async function registerAdminHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const body = RegisterAdminSchema.parse(req.body);

    const existing = await prisma.user.findUnique({ where: { email: body.email } });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const superAdminRole = await prisma.role.findFirst({ where: { code: 'SUPER_ADMIN' } });
    if (!superAdminRole) {
      throw new AppError('Super Admin role is not configured on the server.', 500, 'ROLE_CONFIG_ERROR');
    }

    const activeAdminCount = await prisma.user.count({
      where: { roleId: superAdminRole.id, status: 'ACTIVE' },
    });

    let actorId: string | null = null;
    if (activeAdminCount > 0) {
      if (!body.authorizerEmail || !body.authorizerPassword) {
        throw new AppError(
          'Existing Super Admin credentials are required to authorize a new Super Admin account.',
          403,
          'ADMIN_AUTH_REQUIRED'
        );
      }
      const authorizer = await prisma.user.findUnique({
        where: { email: body.authorizerEmail },
        include: { role: true },
      });
      if (
        !authorizer ||
        authorizer.status !== 'ACTIVE' ||
        authorizer.role?.code !== 'SUPER_ADMIN' ||
        !(await bcrypt.compare(body.authorizerPassword, authorizer.passwordHash))
      ) {
        throw new AppError(
          'Invalid authorizing Super Admin email or password.',
          403,
          'ADMIN_AUTH_REQUIRED'
        );
      }
      actorId = authorizer.id;
    }

    const passwordHash = await bcrypt.hash(body.password, 12);
    const userId = randomUUID();

    await prisma.user.create({
      data: {
        id: userId,
        name: body.name,
        email: body.email,
        phone: body.phone,
        passwordHash,
        roleId: superAdminRole.id,
        status: 'ACTIVE',
      },
    });

    const store = await prisma.store.findFirst({ where: { isActive: true } });
    if (store) {
      try {
        await prisma.userLocation.create({
          data: {
            id: randomUUID(),
            userId,
            storeId: store.id,
          },
        });
      } catch {}
    }

    try {
      await prisma.auditLog.create({
        data: {
          entity: 'User',
          entityId: userId,
          action: 'REGISTER_SUPER_ADMIN',
          actorId: actorId || userId,
          afterState: { name: body.name, email: body.email, roleCode: 'SUPER_ADMIN' },
        },
      });
    } catch {}

    const result = await service.login(body.email, body.password, req.ip, req.headers['user-agent']);
    res.cookie('refreshToken', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
    res.cookie('sessionId', result.sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });

    return res.status(201).json({
      data: {
        accessToken: result.accessToken,
        user: result.user,
      },
    });
  } catch (err) { next(err); }
}

export async function loginHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const body = LoginSchema.parse(req.body);
    const ip = req.ip;
    const ua = req.headers['user-agent'];
    const result = await service.login(body.email, body.password, ip, ua);
    if (body.portal) {
      const allowed = PORTAL_ROLE_MAP[body.portal] || [];
      if (!allowed.includes(result.user.roleCode)) {
        await service.logout(result.sessionId).catch(() => {});
        res.clearCookie('refreshToken', { path: '/api/v1/auth' });
        res.clearCookie('sessionId', { path: '/api/v1/auth' });
        throw new AppError(
          'Your account does not have access to this portal. Please select the correct portal or contact your administrator.',
          403,
          'PORTAL_MISMATCH'
        );
      }
    }
    // Set refresh token as httpOnly cookie
    res.cookie('refreshToken', result.refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
    res.cookie('sessionId', result.sessionId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/api/v1/auth',
    });
    return res.json({ data: { accessToken: result.accessToken, user: result.user } });
  } catch (err) { next(err); }
}

export async function refreshHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const sessionId = req.cookies?.sessionId;
    const rawToken = req.cookies?.refreshToken;
    if (!sessionId || !rawToken) throw new AppError('No session. Please log in.', 401, 'NO_SESSION');
    const result = await service.refresh(sessionId, rawToken);
    res.cookie('refreshToken', result.refreshToken, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/api/v1/auth',
    });
    res.cookie('sessionId', result.sessionId, {
      httpOnly: true, secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000, path: '/api/v1/auth',
    });
    return res.json({ data: { accessToken: result.accessToken } });
  } catch (err) { next(err); }
}

export async function logoutHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const sessionId = req.cookies?.sessionId;
    if (sessionId) await service.logout(sessionId);
    res.clearCookie('refreshToken', { path: '/api/v1/auth' });
    res.clearCookie('sessionId', { path: '/api/v1/auth' });
    return res.json({ data: { message: 'Logged out successfully.' } });
  } catch (err) { next(err); }
}

export async function meHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const user = await service.me(req.user!.id);
    return res.json({ data: user });
  } catch (err) { next(err); }
}

export async function changePasswordHandler(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const body = ChangePasswordSchema.parse(req.body);
    const result = await service.changePassword(req.user!.id, body.currentPassword, body.newPassword);
    return res.json({ data: result });
  } catch (err) { next(err); }
}

