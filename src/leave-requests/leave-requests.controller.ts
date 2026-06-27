import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { TenantRequest } from '../common/types/tenant-request';
import { AdminGuard } from './guards/admin.guard';
import { CreateLeaveRequestDto } from './dto/create-leave-request.dto';
import { ListLeaveRequestsDto } from './dto/list-leave-requests.dto';
import { UpdateLeaveRequestStatusDto } from './dto/update-leave-request-status.dto';
import { LeaveRequestsService } from './leave-requests.service';

@ApiTags('Leave Requests')
@ApiSecurity('tenant-id')
@ApiHeader({
  name: 'X-Tenant-Id',
  required: true,
  description: 'Tenant ID used to isolate all leave request data.',
  example: 'tenant-001',
})
@Controller('leave-requests')
export class LeaveRequestsController {
  constructor(private readonly leaveRequestsService: LeaveRequestsService) {}

  @Post()
  @ApiOperation({
    summary: 'Submit a leave request',
    description:
      'Creates a tenant-scoped leave request for an employee. The employee must belong to X-Tenant-Id. SICK leave longer than 3 days requires a reason of at least 20 characters.',
  })
  @ApiOkResponse({
    description: 'Leave request created successfully.',
    schema: {
      example: {
        id: 'cmqv3n2kp000095kzjnu9f3yh',
        tenantId: 'tenant-001',
        employeeId: 'emp-002',
        leaveType: 'SICK',
        startDate: '2026-07-06T00:00:00.000Z',
        endDate: '2026-07-10T23:59:59.000Z',
        daysRequested: 5,
        reason: 'To go for a checkup for my health',
        status: 'PENDING',
        approvedBy: null,
        approvedAt: null,
        rejectedBy: null,
        rejectedAt: null,
        rejectedComment: null,
        createdAt: '2026-06-26T15:41:57.577Z',
        updatedAt: '2026-06-26T15:41:57.577Z',
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Validation failed, X-Tenant-Id is missing, endDate is before startDate, or the employee has insufficient leave balance.',
  })
  @ApiNotFoundResponse({
    description: 'Employee does not exist for the supplied tenant.',
  })
  @ApiConflictResponse({
    description:
      'Employee already has a PENDING or APPROVED request with overlapping dates.',
  })
  create(@Req() request: TenantRequest, @Body() dto: CreateLeaveRequestDto) {
    return this.leaveRequestsService.create(request.tenantId, dto);
  }

  @Get()
  @ApiOperation({
    summary: 'List leave requests',
    description:
      'Returns leave requests for X-Tenant-Id. You can filter by status. If tenantId is supplied as a query parameter, it must match X-Tenant-Id.',
  })
  @ApiOkResponse({
    description: 'Tenant leave requests returned successfully.',
    schema: {
      example: [
        {
          id: 'cmqv3n2kp000095kzjnu9f3yh',
          tenantId: 'tenant-001',
          employeeId: 'emp-002',
          leaveType: 'SICK',
          startDate: '2026-07-06T00:00:00.000Z',
          endDate: '2026-07-10T23:59:59.000Z',
          daysRequested: 5,
          reason: 'To go for a checkup for my health',
          status: 'PENDING',
          employee: {
            id: 'emp-002',
            name: 'John Doe',
            email: 'john@gmail.com',
          },
        },
      ],
    },
  })
  @ApiBadRequestResponse({
    description: 'X-Tenant-Id is missing or query validation failed.',
  })
  @ApiForbiddenResponse({
    description: 'Query tenantId does not match X-Tenant-Id.',
  })
  findAll(@Req() request: TenantRequest, @Query() query: ListLeaveRequestsDto) {
    return this.leaveRequestsService.findAll(request.tenantId, query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get leave request details',
    description:
      'Returns one leave request by ID, scoped to X-Tenant-Id, including basic employee information.',
  })
  @ApiParam({
    name: 'id',
    description: 'Leave request ID.',
    example: 'cmqv3n2kp000095kzjnu9f3yh',
  })
  @ApiOkResponse({
    description: 'Leave request returned successfully.',
    schema: {
      example: {
        id: 'cmqv3n2kp000095kzjnu9f3yh',
        tenantId: 'tenant-001',
        employeeId: 'emp-002',
        leaveType: 'SICK',
        startDate: '2026-07-06T00:00:00.000Z',
        endDate: '2026-07-10T23:59:59.000Z',
        daysRequested: 5,
        reason: 'To go for a checkup for my health',
        status: 'PENDING',
        employee: {
          id: 'emp-002',
          name: 'John Doe',
          email: 'john@gmail.com',
        },
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'X-Tenant-Id is missing.',
  })
  @ApiNotFoundResponse({
    description: 'Leave request was not found for this tenant.',
  })
  findOne(@Req() request: TenantRequest, @Param('id') id: string) {
    return this.leaveRequestsService.findOne(request.tenantId, id);
  }

  @Patch(':id/status')
  @UseGuards(AdminGuard)
  @ApiSecurity('user-id')
  @ApiHeader({
    name: 'X-User-Id',
    required: true,
    description: 'Acting admin user ID. Must belong to X-Tenant-Id and have ADMIN role.',
    example: 'emp-001',
  })
  @ApiOperation({
    summary: 'Approve or reject a leave request',
    description:
      'Admin-only endpoint. The request must currently be PENDING. Approval locks the leave request and employee rows in a transaction, then atomically decrements the employee annual leave balance by daysRequested.',
  })
  @ApiParam({
    name: 'id',
    description: 'Leave request ID.',
    example: 'cmqv3n2kp000095kzjnu9f3yh',
  })
  @ApiOkResponse({
    description: 'Leave request status updated successfully.',
    schema: {
      example: {
        id: 'cmqv3n2kp000095kzjnu9f3yh',
        tenantId: 'tenant-001',
        employeeId: 'emp-002',
        leaveType: 'SICK',
        startDate: '2026-07-06T00:00:00.000Z',
        endDate: '2026-07-10T23:59:59.000Z',
        daysRequested: 5,
        reason: 'To go for a checkup for my health',
        status: 'APPROVED',
        approvedBy: 'emp-001',
        approvedAt: '2026-06-26T16:10:00.000Z',
        rejectedBy: null,
        rejectedAt: null,
        rejectedComment: null,
      },
    },
  })
  @ApiBadRequestResponse({
    description: 'Validation failed or X-Tenant-Id is missing.',
  })
  @ApiConflictResponse({
    description: 'The leave request is no longer PENDING.',
  })
  @ApiUnauthorizedResponse({
    description: 'X-User-Id is missing.',
  })
  @ApiForbiddenResponse({
    description: 'Acting user is not an ADMIN in this tenant.',
  })
  @ApiNotFoundResponse({
    description: 'Leave request or employee was not found for this tenant.',
  })
  updateStatus(
    @Req() request: TenantRequest,
    @Param('id') id: string,
    @Body() dto: UpdateLeaveRequestStatusDto,
  ) {
    return this.leaveRequestsService.updateStatus(
      request.tenantId,
      id,
      request.userId!,
      dto,
    );
  }
}
