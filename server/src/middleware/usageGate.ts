import { Request, Response, NextFunction } from 'express';

export async function checkMessageLimit(req: Request, _res: Response, next: NextFunction) {
  req.usageInfo = {
    plan: 'pro' as const,
    used: 0,
    limit: Infinity,
    remaining: Infinity,
    subscriptionStatus: 'active',
    cancelAtPeriodEnd: false,
    currentPeriodEnd: null,
    isTrial: false,
    trialExpiresAt: null,
  };
  next();
}
