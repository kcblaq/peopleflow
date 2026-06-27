import { BadRequestException, ConflictException } from '@nestjs/common';
import { LeaveStatus, LeaveType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { LeaveRequestsService } from './leave-requests.service';

type MockPrismaService = {
  $transaction: jest.Mock;
};

type MockTransaction = {
  $queryRaw: jest.Mock;
  user: {
    update: jest.Mock;
  };
  leaveRequest: {
    findFirst: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
  };
};

describe('LeaveRequestsService', () => {
  let service: LeaveRequestsService;
  let prisma: MockPrismaService;

  const tenantId = 'tenant-001';
  const employeeId = 'emp-002';
  const leaveRequestId = 'leave-001';

  const leaveRequestDto = {
    employeeId,
    leaveType: LeaveType.SICK,
    startDate: '2026-07-06T00:00:00.000Z',
    endDate: '2026-07-10T00:00:00.000Z',
    reason: 'To go for a checkup for my health',
  } as unknown as Parameters<LeaveRequestsService['create']>[1];

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn(),
    };

    service = new LeaveRequestsService(prisma as unknown as PrismaService);
  });

  it('creates a leave request and calculates inclusive days requested', async () => {
    const transaction = createCreationTransaction();
    prisma.$transaction.mockImplementation((callback) => callback(transaction));

    const result = await service.create(tenantId, leaveRequestDto);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.$queryRaw).toHaveBeenCalledTimes(1);
    expect(transaction.leaveRequest.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId,
        employeeId,
        startDate: { lte: new Date(leaveRequestDto.endDate) },
        endDate: { gte: new Date(leaveRequestDto.startDate) },
        status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
      },
      select: { id: true },
    });
    expect(transaction.leaveRequest.create).toHaveBeenCalledWith({
      data: {
        tenantId,
        employeeId,
        leaveType: LeaveType.SICK,
        startDate: new Date(leaveRequestDto.startDate),
        endDate: new Date(leaveRequestDto.endDate),
        daysRequested: 5,
        reason: leaveRequestDto.reason,
      },
    });
    expect(result).toMatchObject({
      id: leaveRequestId,
      tenantId,
      employeeId,
      daysRequested: 5,
      status: LeaveStatus.PENDING,
    });
  });

  it('blocks overlapping pending or approved leave requests', async () => {
    const transaction = createCreationTransaction({ hasOverlap: true });
    prisma.$transaction.mockImplementation((callback) => callback(transaction));

    await expect(service.create(tenantId, leaveRequestDto)).rejects.toBeInstanceOf(
      ConflictException,
    );

    expect(transaction.leaveRequest.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId,
        employeeId,
        startDate: { lte: new Date(leaveRequestDto.endDate) },
        endDate: { gte: new Date(leaveRequestDto.startDate) },
        status: { in: [LeaveStatus.PENDING, LeaveStatus.APPROVED] },
      },
      select: { id: true },
    });
    expect(transaction.leaveRequest.create).not.toHaveBeenCalled();
  });

  it('blocks leave requests that exceed the employee leave balance', async () => {
    const transaction = createCreationTransaction({ annualLeaveBalance: 3 });
    prisma.$transaction.mockImplementation((callback) => callback(transaction));

    await expect(service.create(tenantId, leaveRequestDto)).rejects.toBeInstanceOf(
      BadRequestException,
    );

    expect(transaction.leaveRequest.findFirst).not.toHaveBeenCalled();
    expect(transaction.leaveRequest.create).not.toHaveBeenCalled();
  });

  it('approves a pending leave request and deducts the employee leave balance', async () => {
    const transaction = createApprovalTransaction();
    prisma.$transaction.mockImplementation((callback) => callback(transaction));
    transaction.leaveRequest.update.mockResolvedValue({
      id: leaveRequestId,
      tenantId,
      employeeId,
      status: LeaveStatus.APPROVED,
      approvedBy: 'admin-001',
    });

    const result = await service.updateStatus(tenantId, leaveRequestId, 'admin-001', {
      status: LeaveStatus.APPROVED,
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.user.update).toHaveBeenCalledWith({
      where: {
        id: employeeId,
      },
      data: {
        annualLeaveBalance: {
          decrement: 5,
        },
      },
    });
    expect(transaction.leaveRequest.update).toHaveBeenCalledWith({
      where: {
        tenantId_id: {
          tenantId,
          id: leaveRequestId,
        },
      },
      data: expect.objectContaining({
        status: LeaveStatus.APPROVED,
        approvedBy: 'admin-001',
        rejectedBy: null,
        rejectedAt: null,
        rejectedComment: null,
      }),
    });
    expect(result).toMatchObject({
      id: leaveRequestId,
      tenantId,
      employeeId,
      status: LeaveStatus.APPROVED,
      approvedBy: 'admin-001',
    });
  });

  function createCreationTransaction({
    annualLeaveBalance = 20,
    hasOverlap = false,
  }: {
    annualLeaveBalance?: number;
    hasOverlap?: boolean;
  } = {}): MockTransaction {
    return {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ id: employeeId, annualLeaveBalance }]),
      user: {
        update: jest.fn(),
      },
      leaveRequest: {
        findFirst: jest
          .fn()
          .mockResolvedValue(hasOverlap ? { id: 'leave-existing' } : null),
        create: jest.fn(({ data }) =>
          Promise.resolve({
            id: leaveRequestId,
            status: LeaveStatus.PENDING,
            ...data,
          }),
        ),
        update: jest.fn(),
      },
    };
  }

  function createApprovalTransaction(): MockTransaction {
    return {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([
          {
            id: leaveRequestId,
            tenantId,
            employeeId,
            status: LeaveStatus.PENDING,
            daysRequested: 5,
          },
        ])
        .mockResolvedValueOnce([{ id: employeeId, annualLeaveBalance: 20 }]),
      user: {
        update: jest.fn(),
      },
      leaveRequest: {
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
  }
});
