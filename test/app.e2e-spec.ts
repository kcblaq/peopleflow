import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { LeaveStatus } from '../src/generated/prisma/enums';
import { PrismaService } from '../src/prisma/prisma.service';

type UserFindFirstArgs = {
  where: {
    id?: string;
    tenantId?: string;
    role?: string;
  };
  select?: Record<string, boolean>;
};

type LeaveRequestCreateArgs = {
  data: Record<string, unknown>;
};

type UserBalanceUpdateArgs = {
  data: {
    annualLeaveBalance: {
      decrement: number;
    };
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
    update: (
      args: UserBalanceUpdateArgs,
    ) => Promise<{ id: string; annualLeaveBalance: number }>;
  };
  leaveRequest: {
    findFirst: jest.Mock;
    create: (args: LeaveRequestCreateArgs) => Promise<Record<string, unknown>>;
    update: (
      args: LeaveRequestStatusUpdateArgs,
    ) => Promise<Record<string, unknown>>;
  };
};

type TransactionCallback = (tx: MockTransaction) => Promise<unknown>;

describe('LeaveRequestsController (e2e)', () => {
  let app: INestApplication<App>;
  let employeeBalance: number;
  let leaveRequestStatus: LeaveStatus;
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

  const createdLeaveRequest = {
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
    employeeBalance = 20;
    leaveRequestStatus = LeaveStatus.PENDING;

    prisma = {
      user: {
        findFirst: jest.fn(({ where }: UserFindFirstArgs) => {
          if (where.role === 'ADMIN') {
            return Promise.resolve(
              where.id === 'emp-001' && where.tenantId === 'tenant-001'
                ? { id: 'emp-001' }
                : null,
            );
          }

          return Promise.resolve({
            id: 'emp-002',
            tenantId: 'tenant-001',
            name: 'John Doe',
            email: 'john@gmail.com',
            annualLeaveBalance: employeeBalance,
          });
        }),
      },
      leaveRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(({ data }: LeaveRequestCreateArgs) =>
          Promise.resolve({
            ...createdLeaveRequest,
            ...data,
          }),
        ),
      },
      $transaction: jest.fn((callback: TransactionCallback) => {
        const lockedLeaveRequest = {
          id: createdLeaveRequest.id,
          tenantId: createdLeaveRequest.tenantId,
          employeeId: createdLeaveRequest.employeeId,
          status: leaveRequestStatus,
          daysRequested: createdLeaveRequest.daysRequested,
        };

        const tx = {
          $queryRaw: jest.fn((query: TemplateStringsArray) => {
            const sql = query.join(' ');

            if (sql.includes('FROM "User"')) {
              return Promise.resolve([
                {
                  id: createdLeaveRequest.employeeId,
                  annualLeaveBalance: employeeBalance,
                },
              ]);
            }

            return Promise.resolve([lockedLeaveRequest]);
          }),
          user: {
            update: jest.fn(({ data }: UserBalanceUpdateArgs) => {
              employeeBalance -= data.annualLeaveBalance.decrement;

              return Promise.resolve({
                id: createdLeaveRequest.employeeId,
                annualLeaveBalance: employeeBalance,
              });
            }),
          },
          leaveRequest: {
            findFirst: jest.fn().mockResolvedValue(null),
            create: jest.fn(({ data }: LeaveRequestCreateArgs) =>
              Promise.resolve({
                ...createdLeaveRequest,
                ...data,
              }),
            ),
            update: jest.fn(({ data }: LeaveRequestStatusUpdateArgs) => {
              leaveRequestStatus = data.status;

              return Promise.resolve({
                ...createdLeaveRequest,
                ...data,
                status: leaveRequestStatus,
              });
            }),
          },
        } satisfies MockTransaction;

        return callback(tx);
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

  it('returns 201 Created for a valid leave submission', async () => {
    const response = await request(app.getHttpServer())
      .post('/leave-requests')
      .set('X-Tenant-Id', 'tenant-001')
      .send({
        employeeId: 'emp-002',
        leaveType: 'SICK',
        startDate: '2026-07-06T00:00:00.000Z',
        endDate: '2026-07-10T00:00:00.000Z',
        reason: 'To go for a checkup for my health',
      })
      .expect(201);

    expect(response.body).toMatchObject({
      id: 'leave-001',
      tenantId: 'tenant-001',
      employeeId: 'emp-002',
      leaveType: 'SICK',
      daysRequested: 5,
      status: LeaveStatus.PENDING,
    });
  });

  it('rejects leave submission when requested days exceed the employee balance', async () => {
    employeeBalance = 3;

    const response = await request(app.getHttpServer())
      .post('/leave-requests')
      .set('X-Tenant-Id', 'tenant-001')
      .send({
        employeeId: 'emp-002',
        leaveType: 'SICK',
        startDate: '2026-07-06T00:00:00.000Z',
        endDate: '2026-07-10T00:00:00.000Z',
        reason: 'To go for a checkup for my health',
      })
      .expect(400);

    expect(response.body).toMatchObject({
      statusCode: 400,
      message: 'Insufficient leave balance.',
      error: 'Bad Request',
    });
  });

  it('approves a valid request and deducts the employee balance accurately', async () => {
    const response = await request(app.getHttpServer())
      .patch('/leave-requests/leave-001/status')
      .set('X-Tenant-Id', 'tenant-001')
      .set('X-User-Id', 'emp-001')
      .send({
        status: LeaveStatus.APPROVED,
      })
      .expect(200);

    expect(response.body).toMatchObject({
      id: 'leave-001',
      tenantId: 'tenant-001',
      employeeId: 'emp-002',
      status: LeaveStatus.APPROVED,
      approvedBy: 'emp-001',
    });
    expect(employeeBalance).toBe(15);
  });

  it('rejects leave approval when X-User-Id is missing', async () => {
    await request(app.getHttpServer())
      .patch('/leave-requests/leave-001/status')
      .set('X-Tenant-Id', 'tenant-001')
      .send({
        status: LeaveStatus.APPROVED,
      })
      .expect(401);

    expect(leaveRequestStatus).toBe(LeaveStatus.PENDING);
    expect(employeeBalance).toBe(20);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects leave approval when X-User-Id is not a tenant admin', async () => {
    await request(app.getHttpServer())
      .patch('/leave-requests/leave-001/status')
      .set('X-Tenant-Id', 'tenant-001')
      .set('X-User-Id', 'emp-002')
      .send({
        status: LeaveStatus.APPROVED,
      })
      .expect(403);

    expect(leaveRequestStatus).toBe(LeaveStatus.PENDING);
    expect(employeeBalance).toBe(20);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns the current employee leave balance', async () => {
    const response = await request(app.getHttpServer())
      .get('/employees/emp-002/leave-balance')
      .set('X-Tenant-Id', 'tenant-001')
      .expect(200);

    expect(response.body).toMatchObject({
      employeeId: 'emp-002',
      tenantId: 'tenant-001',
      name: 'John Doe',
      email: 'john@gmail.com',
      annualLeaveBalance: 20,
    });
  });
});
