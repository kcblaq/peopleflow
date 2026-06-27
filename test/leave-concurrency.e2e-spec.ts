import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LeaveStatus } from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';

type UserFindFirstArgs = {
  where: {
    role?: string;
  };
};

type UserBalanceUpdateArgs = {
  data: {
    annualLeaveBalance: {
      decrement: number;
    };
  };
};

type LeaveRequestCreateArgs = {
  data: {
    tenantId: string;
    employeeId: string;
    startDate: Date;
    endDate: Date;
    daysRequested: number;
  };
};

type LeaveRequestStatusUpdateArgs = {
  data: {
    status: LeaveStatus;
    approvedBy?: string | null;
    approvedAt?: Date | null;
    rejectedBy?: string | null;
    rejectedAt?: Date | null;
    rejectedComment?: string | null;
  };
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

type TransactionCallback = (tx: MockTransaction) => Promise<unknown>;

describe('Leave approval concurrency (e2e)', () => {
  let app: INestApplication<App>;
  let createdLeaveRequests: Array<typeof leaveRequest>;
  let employeeBalance: number;
  let leaveRequestStatus: LeaveStatus;
  let previousTransaction: Promise<void>;
  let prisma: {
    user: {
      findFirst: jest.Mock;
    };
    leaveRequest: {
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  const leaveRequest: {
    id: string;
    tenantId: string;
    employeeId: string;
    leaveType: string;
    startDate: Date;
    endDate: Date;
    daysRequested: number;
    reason: string;
    status: LeaveStatus;
    approvedBy: string | null;
    approvedAt: Date | null;
    rejectedBy: string | null;
    rejectedAt: Date | null;
    rejectedComment: string | null;
    createdAt: Date;
    updatedAt: Date;
  } = {
    id: 'leave-001',
    tenantId: 'tenant-001',
    employeeId: 'emp-002',
    leaveType: 'SICK',
    startDate: new Date('2026-07-06T00:00:00.000Z'),
    endDate: new Date('2026-07-10T00:00:00.000Z'),
    daysRequested: 5,
    reason: 'To go for a checkup for my health',
    status: LeaveStatus.PENDING,
    approvedBy: null,
    approvedAt: null,
    rejectedBy: null,
    rejectedAt: null,
    rejectedComment: null,
    createdAt: new Date('2026-06-27T10:00:00.000Z'),
    updatedAt: new Date('2026-06-27T10:00:00.000Z'),
  };

  beforeEach(async () => {
    createdLeaveRequests = [];
    employeeBalance = 20;
    leaveRequestStatus = LeaveStatus.PENDING;
    previousTransaction = Promise.resolve();

    prisma = {
      user: {
        findFirst: jest.fn(({ where }: UserFindFirstArgs) => {
          if (where.role === 'ADMIN') {
            return Promise.resolve({ id: 'emp-001' });
          }

          return Promise.resolve(null);
        }),
      },
      leaveRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      $transaction: jest.fn(async (callback: TransactionCallback) => {
        const waitForTurn = previousTransaction;
        let finishTurn!: () => void;

        previousTransaction = new Promise<void>((resolve) => {
          finishTurn = resolve;
        });

        await waitForTurn;

        const tx = createTransaction();

        try {
          return await callback(tx);
        } finally {
          finishTurn();
        }
      }),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        forbidNonWhitelisted: true,
        transform: true,
        whitelist: true,
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('allows only one of two simultaneous overlapping leave submissions', async () => {
    const submitLeave = (
      startDate = '2026-07-06T00:00:00.000Z',
      endDate = '2026-07-10T00:00:00.000Z',
    ) =>
      request(app.getHttpServer())
        .post('/leave-requests')
        .set('X-Tenant-Id', 'tenant-001')
        .send({
          employeeId: 'emp-002',
          leaveType: 'SICK',
          startDate,
          endDate,
          reason: 'To go for a checkup for my health',
        });

    const responses = await Promise.all([
      submitLeave('2026-07-06T00:00:00.000Z', '2026-07-10T00:00:00.000Z'),
      submitLeave('2026-07-08T00:00:00.000Z', '2026-07-12T00:00:00.000Z'),
    ]);
    const statuses = responses.map((response) => response.status).sort();

    expect(statuses).toEqual([201, 409]);
    expect(createdLeaveRequests).toHaveLength(1);

    const success = responses.find((response) => response.status === 201);
    const conflict = responses.find((response) => response.status === 409);

    expect(success?.body).toMatchObject({
      tenantId: 'tenant-001',
      employeeId: 'emp-002',
      daysRequested: 5,
      status: LeaveStatus.PENDING,
    });
    expect(conflict?.body).toMatchObject({
      statusCode: 409,
      message:
        'Employee already has a pending or approved leave request that overlaps these dates.',
      error: 'Conflict',
    });
  });

  it('allows only one of two simultaneous approval requests for the same leave request', async () => {
    const approve = () =>
      request(app.getHttpServer())
        .patch('/leave-requests/leave-001/status')
        .set('X-Tenant-Id', 'tenant-001')
        .set('X-User-Id', 'emp-001')
        .send({ status: LeaveStatus.APPROVED });

    const responses = await Promise.all([approve(), approve()]);
    const statuses = responses.map((response) => response.status).sort();

    expect(statuses).toEqual([200, 409]);
    expect(employeeBalance).toBe(15);
    expect(leaveRequestStatus).toBe(LeaveStatus.APPROVED);
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);

    const success = responses.find((response) => response.status === 200);
    const conflict = responses.find((response) => response.status === 409);

    expect(success?.body).toMatchObject({
      id: 'leave-001',
      tenantId: 'tenant-001',
      employeeId: 'emp-002',
      status: LeaveStatus.APPROVED,
      approvedBy: 'emp-001',
    });
    expect(conflict?.body).toMatchObject({
      statusCode: 409,
      message: 'Only pending leave requests can be approved or rejected.',
      error: 'Conflict',
    });
  });

  function createTransaction(): MockTransaction {
    return {
      $queryRaw: jest.fn((query: TemplateStringsArray) => {
        const sql = query.join(' ');

        if (sql.includes('FROM "User"')) {
          return Promise.resolve([
            {
              id: leaveRequest.employeeId,
              annualLeaveBalance: employeeBalance,
            },
          ]);
        }

        return Promise.resolve([
          {
            id: leaveRequest.id,
            tenantId: leaveRequest.tenantId,
            employeeId: leaveRequest.employeeId,
            status: leaveRequestStatus,
            daysRequested: leaveRequest.daysRequested,
          },
        ]);
      }),
      user: {
        update: jest.fn(({ data }: UserBalanceUpdateArgs) => {
          employeeBalance -= data.annualLeaveBalance.decrement;

          return Promise.resolve({
            id: leaveRequest.employeeId,
            annualLeaveBalance: employeeBalance,
          });
        }),
      },
      leaveRequest: {
        findFirst: jest.fn(({ where }) => {
          const newStart = where.startDate.lte.getTime();
          const newEnd = where.endDate.gte.getTime();

          return Promise.resolve(
            createdLeaveRequests.find(
              (request) =>
                request.tenantId === where.tenantId &&
                request.employeeId === where.employeeId &&
                request.status !== LeaveStatus.REJECTED &&
                request.startDate.getTime() <= newStart &&
                request.endDate.getTime() >= newEnd,
            ) ?? null,
          );
        }),
        create: jest.fn(({ data }: LeaveRequestCreateArgs) => {
          const createdLeaveRequest = {
            ...leaveRequest,
            id: `leave-${createdLeaveRequests.length + 1}`,
            ...data,
            status: LeaveStatus.PENDING,
          };

          createdLeaveRequests.push(createdLeaveRequest);

          return Promise.resolve(createdLeaveRequest);
        }),
        update: jest.fn(({ data }: LeaveRequestStatusUpdateArgs) => {
          leaveRequestStatus = data.status;

          return Promise.resolve({
            ...leaveRequest,
            ...data,
            status: leaveRequestStatus,
          });
        }),
      },
    };
  }
});
