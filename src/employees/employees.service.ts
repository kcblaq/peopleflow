import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class EmployeesService {
  constructor(private readonly prisma: PrismaService) {}

  async getLeaveBalance(tenantId: string, employeeId: string) {
    const employee = await this.prisma.user.findFirst({
      where: {
        id: employeeId,
        tenantId,
      },
      select: {
        id: true,
        tenantId: true,
        name: true,
        email: true,
        annualLeaveBalance: true,
      },
    });

    if (!employee) {
      throw new NotFoundException('Employee not found for this tenant.');
    }

    return {
      employeeId: employee.id,
      tenantId: employee.tenantId,
      name: employee.name,
      email: employee.email,
      annualLeaveBalance: employee.annualLeaveBalance,
    };
  }
}
