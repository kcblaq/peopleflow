import { Controller, Get, Param, Req } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { TenantRequest } from '../common/types/tenant-request';
import { EmployeesService } from './employees.service';

@ApiTags('Employees')
@ApiSecurity('tenant-id')
@ApiHeader({
  name: 'X-Tenant-Id',
  required: true,
  description: 'Tenant ID used to isolate employee data.',
  example: 'tenant-001',
})
@Controller('employees')
export class EmployeesController {
  constructor(private readonly employeesService: EmployeesService) {}

  @Get(':employeeId/leave-balance')
  @ApiOperation({
    summary: 'Get employee leave balance',
    description:
      'Returns the current annual leave balance for an employee scoped to X-Tenant-Id.',
  })
  @ApiParam({
    name: 'employeeId',
    description: 'Employee ID.',
    example: 'emp-002',
  })
  @ApiOkResponse({
    description: 'Employee leave balance returned successfully.',
    schema: {
      example: {
        employeeId: 'emp-002',
        tenantId: 'tenant-001',
        name: 'John Doe',
        email: 'john@gmail.com',
        annualLeaveBalance: 15,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'X-Tenant-Id is missing.',
  })
  @ApiNotFoundResponse({
    description: 'Employee was not found for this tenant.',
  })
  getLeaveBalance(
    @Req() request: TenantRequest,
    @Param('employeeId') employeeId: string,
  ) {
    return this.employeesService.getLeaveBalance(request.tenantId, employeeId);
  }
}
