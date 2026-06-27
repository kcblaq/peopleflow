import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Role } from '../../generated/prisma/enums';
import { PrismaService } from '../../prisma/prisma.service';
import type { TenantRequest } from '../../common/types/tenant-request';

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<TenantRequest>();
    const userId = request.userId;

    if (!userId) {
      throw new UnauthorizedException('X-User-Id header is required.');
    }

    const admin = await this.prisma.user.findFirst({
      where: {
        id: userId,
        tenantId: request.tenantId,
        role: Role.ADMIN,
      },
      select: { id: true },
    });

    if (!admin) {
      throw new ForbiddenException('Only tenant admins can update leave status.');
    }

    return true;
  }
}
