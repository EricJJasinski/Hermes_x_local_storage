import { Request, Response, NextFunction } from 'express';

type JwtUser = { id: string; email?: string };

const LOCAL_USER: JwtUser = { id: 'local-user', email: 'local@hermes.app' };

export async function getUserFromBearerToken(_token: string): Promise<JwtUser | null> {
  return LOCAL_USER;
}

export async function getOptionalUser(_req: Request): Promise<JwtUser | null> {
  return LOCAL_USER;
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  req.user = LOCAL_USER;
  next();
}
