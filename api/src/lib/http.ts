import type { Response } from 'express';

export const ok = (res: Response, data: unknown, message = 'OK', code = 200) =>
  res.status(code).json({ status: 'success', message, data });

export const fail = (res: Response, code: number, message: string, extra: Record<string, unknown> = {}) =>
  res.status(code).json({ status: 'fail', message, ...extra });
