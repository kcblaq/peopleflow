import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LeaveStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLeaveRequestDto } from './dto/create-leave-request.dto';
import { ListLeaveRequestsDto } from './dto/list-leave-requests.dto';
import { UpdateLeaveRequestStatusDto } from './dto/update-leave-request-status.dto';

@Injectable()
export class LeaveRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(tenantId: string, dto: CreateLeaveRequestDto) {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    const daysRequested = this.calculateDays(startDate, endDate);

    if (endDate < startDate) {
      throw new BadRequestException('endDate must be on or after startDate.');
    }

    return this.prisma.$transaction(async (tx) => {
      const [employee] = await tx.$queryRaw<
        Array<{ id: string; annualLeaveBalance: number }>
      >`
        SELECT "id", "annualLeaveBalance"
        FROM "User"
        WHERE "tenantId" = ${tenantId}
          AND "id" = ${dto.employeeId}
        FOR UPDATE
      `;

      if (!employee) {
        throw new NotFoundException('Employee not found for this tenant.');
      }

      if (daysRequested > employee.annualLeaveBalance) {
        throw new BadRequestException('Insufficient leave balance.');
      }

      const overlap = await tx.leaveRequest.findFirst({
        where: {
          tenantId,
          employeeId: dto.employeeId,
          startDate: { lte: endDate },
          endDate: { gte: startDate },
          status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
        },
        select: { id: true },
      });

      if (overlap) {
        throw new ConflictException(
          'Employee already has a pending or approved leave request that overlaps these dates.',
        );
      }

      return tx.leaveRequest.create({
        data: {
          tenantId,
          employeeId: dto.employeeId,
          leaveType: dto.leaveType,
          startDate,
          endDate,
          daysRequested,
          reason: dto.reason,
        },
      });
    });
  }

  async findAll(tenantId: string, query: ListLeaveRequestsDto) {
    if (query.tenantId && query.tenantId !== tenantId) {
      throw new ForbiddenException('Cannot query leave requests for another tenant.');
    }

    return this.prisma.leaveRequest.findMany({
      where: {
        tenantId,
        status: query.status,
      },
      orderBy: { createdAt: 'desc' },
      include: {
        employee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
  }

  async findOne(tenantId: string, id: string) {
    const leaveRequest = await this.prisma.leaveRequest.findFirst({
      where: { id, tenantId },
      include: {
        employee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!leaveRequest) {
      throw new NotFoundException('Leave request not found.');
    }

    return leaveRequest;
  }

  async updateStatus(
    tenantId: string,
    id: string,
    actorUserId: string,
    dto: UpdateLeaveRequestStatusDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const [leaveRequest] = await tx.$queryRaw<
        Array<{
          id: string;
          tenantId: string;
          employeeId: string;
          status: LeaveStatus;
          daysRequested: number;
        }>
      >`
        SELECT "id", "tenantId", "employeeId", "status", "daysRequested"
        FROM "LeaveRequest"
        WHERE "tenantId" = ${tenantId}
          AND "id" = ${id}
        FOR UPDATE
      `;

      if (!leaveRequest) {
        throw new NotFoundException('Leave request not found.');
      }

      if (leaveRequest.status !== LeaveStatus.PENDING) {
        throw new ConflictException(
          'Only pending leave requests can be approved or rejected.',
        );
      }

      const [employee] = await tx.$queryRaw<
        Array<{ id: string; annualLeaveBalance: number }>
      >`
        SELECT "id", "annualLeaveBalance"
        FROM "User"
        WHERE "tenantId" = ${tenantId}
          AND "id" = ${leaveRequest.employeeId}
        FOR UPDATE
      `;

      if (!employee) {
        throw new NotFoundException('Employee not found for this tenant.');
      }

      const reviewedBy = dto.reviewedBy ?? actorUserId;
      const now = new Date();

      if (dto.status === LeaveStatus.APPROVED) {
        if (leaveRequest.daysRequested > employee.annualLeaveBalance) {
          throw new BadRequestException('Insufficient leave balance.');
        }

        await tx.user.update({
          where: {
            id: leaveRequest.employeeId,
          },
          data: {
            annualLeaveBalance: {
              decrement: leaveRequest.daysRequested,
            },
          },
        });
      }

      return tx.leaveRequest.update({
        where: {
          tenantId_id: {
            tenantId,
            id,
          },
        },
        data:
          dto.status === LeaveStatus.APPROVED
            ? {
                status: LeaveStatus.APPROVED,
                approvedBy: reviewedBy,
                approvedAt: now,
                rejectedBy: null,
                rejectedAt: null,
                rejectedComment: null,
              }
            : {
                status: LeaveStatus.REJECTED,
                rejectedBy: reviewedBy,
                rejectedAt: now,
                rejectedComment: dto.rejectedComment,
                approvedBy: null,
                approvedAt: null,
              },
      });
    });
  }

  private calculateDays(startDate: Date, endDate: Date): number {
    const millisecondsPerDay = 1000 * 60 * 60 * 24;

    return Math.floor(
      (endDate.getTime() - startDate.getTime()) / millisecondsPerDay,
    ) + 1;
  }
}
