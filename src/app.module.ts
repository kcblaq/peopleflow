import { MiddlewareConsumer, Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaService } from './prisma/prisma.service';
import { PrismaModule } from './prisma/prisma.module';
import { TenantMiddleware } from './common/middleware/tenant.middleware';
import { LeaveRequestsModule } from './leave-requests/leave-requests.module';
import { LeaveRequestsController } from './leave-requests/leave-requests.controller';
import { EmployeesModule } from './employees/employees.module';
import { EmployeesController } from './employees/employees.controller';

@Module({
  imports: [PrismaModule, LeaveRequestsModule, EmployeesModule],
  controllers: [AppController],
  providers: [AppService, PrismaService],
})
export class AppModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(TenantMiddleware)
      .forRoutes(LeaveRequestsController, EmployeesController);
  }
}
