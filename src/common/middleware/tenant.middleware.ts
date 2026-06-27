import {
  BadRequestException,
  Injectable,
  NestMiddleware,
} from '@nestjs/common';
import type { NextFunction, Response } from 'express';
import type { TenantRequest } from '../types/tenant-request';

@Injectable()
export class TenantMiddleware implements NestMiddleware {
  use(req: TenantRequest, _res: Response, next: NextFunction) {
    const tenantId = this.readHeader(req.headers['x-tenant-id']);

    if (!tenantId) {
      throw new BadRequestException('X-Tenant-Id header is required.');
    }

    req.tenantId = tenantId;
    req.userId = this.readHeader(req.headers['x-user-id']);
    next();
  }

  private readHeader(value: string | string[] | undefined): string | undefined {
    const header = Array.isArray(value) ? value[0] : value;
    const trimmed = header?.trim();

    return trimmed || undefined;
  }
}
