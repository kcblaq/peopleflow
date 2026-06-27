import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { LeaveStatus } from '../../generated/prisma/enums';

export class ListLeaveRequestsDto {
  @ApiPropertyOptional({
    description: 'Filter leave requests by status.',
    enum: LeaveStatus,
    example: LeaveStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(LeaveStatus)
  status?: LeaveStatus;

  @ApiPropertyOptional({
    description: 'Optional tenant filter. If supplied, it must match X-Tenant-Id.',
    example: 'tenant-001',
  })
  @IsOptional()
  @IsString()
  tenantId?: string;
}
