import { Module } from '@nestjs/common';
import { LeaveRequestsController } from './leave-requests.controller';
import { LeaveRequestsService } from './leave-requests.service';
import { AdminGuard } from './guards/admin.guard';

@Module({
  controllers: [LeaveRequestsController],
  providers: [LeaveRequestsService, AdminGuard],
})
export class LeaveRequestsModule {}
