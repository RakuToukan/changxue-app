import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { fail } from './http';

export type AuthedRequest = Request & { userId: string };

export const signToken = (userId: string, name: string) =>
  jwt.sign({ sub: userId, name }, config.jwtSecret, { expiresIn: config.jwtExp as any, algorithm: 'HS256' });

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const h = req.headers.authorization;
  if (!h && config.guestMode) {
    (req as AuthedRequest).userId = 'guest';
    return next();
  }
  if (!h?.startsWith('Bearer ')) return fail(res, 401, 'Token tidak ada');
  try {
    const p = jwt.verify(h.slice(7), config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    (req as AuthedRequest).userId = String(p.sub);
    next();
  } catch {
    return fail(res, 401, 'Token tidak valid atau kedaluwarsa');
  }
}

export const uid = (req: Request) => (req as AuthedRequest).userId;
