import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MinLength, ValidateIf } from 'class-validator';
import { LeaveStatus } from '../../generated/prisma/enums';

export class UpdateLeaveRequestStatusDto {
  @ApiProperty({
    description: 'New review status. Only APPROVED or REJECTED are accepted.',
    enum: [LeaveStatus.APPROVED, LeaveStatus.REJECTED],
    example: LeaveStatus.APPROVED,
  })
  @IsEnum([LeaveStatus.APPROVED, LeaveStatus.REJECTED])
  status!: LeaveStatus;

  @ApiPropertyOptional({
    description: 'Rejection reason. Required when status is REJECTED.',
    minLength: 5,
    example: 'Insufficient leave balance.',
  })
  @ValidateIf((request: UpdateLeaveRequestStatusDto) => request.status === LeaveStatus.REJECTED)
  @IsString()
  @MinLength(5)
  rejectedComment?: string;

  @ApiPropertyOptional({
    description: 'Reviewer ID override. Defaults to X-User-Id when omitted.',
    example: 'emp-001',
  })
  @IsOptional()
  @IsString()
  reviewedBy?: string;
}
