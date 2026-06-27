import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsEnum, IsNotEmpty, IsString, MinLength, ValidateIf } from 'class-validator';

export enum RequestLeaveType {
  ANNUAL = 'ANNUAL',
  SICK = 'SICK',
}

export class CreateLeaveRequestDto {
  @ApiProperty({
    description: 'ID of the employee requesting leave. The employee must belong to the tenant from X-Tenant-Id.',
    example: 'emp-002',
  })
  @IsString()
  @IsNotEmpty()
  employeeId: string;

  @ApiProperty({
    description: 'Type of leave requested. Only ANNUAL and SICK can be submitted through this endpoint.',
    enum: RequestLeaveType,
    example: RequestLeaveType.SICK,
  })
  @IsEnum(RequestLeaveType)
  leaveType: RequestLeaveType;

  @ApiProperty({
    description: 'Leave start date as an ISO 8601 date string.',
    example: '2026-07-06T00:00:00.000Z',
  })
  @IsDateString()
  startDate: string;

  @ApiProperty({
    description: 'Leave end date as an ISO 8601 date string. Must be on or after startDate.',
    example: '2026-07-10T23:59:59.000Z',
  })
  @IsDateString()
  endDate: string;

  @ApiPropertyOptional({
    description: 'Reason for leave. Required with at least 20 characters when leaveType is SICK and duration is more than 3 days.',
    minLength: 20,
    example: 'To go for a checkup for my health',
  })
  @ValidateIf((request: CreateLeaveRequestDto) => requiresDetailedSickReason(request))
  @IsString()
  @IsNotEmpty()
  @MinLength(20)
  reason?: string;
}

function requiresDetailedSickReason(request: CreateLeaveRequestDto): boolean {
  if (request.leaveType !== RequestLeaveType.SICK) {
    return false;
  }

  const startDate = new Date(request.startDate);
  const endDate = new Date(request.endDate);

  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
    return false;
  }

  const millisecondsPerDay = 1000 * 60 * 60 * 24;
  const days = Math.floor(
    (endDate.getTime() - startDate.getTime()) / millisecondsPerDay,
  ) + 1;

  return days > 3;
}
