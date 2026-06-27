import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error('DATABASE_URL is required to seed the database.');
}

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function main() {
  // 1. Create or update 1 Tenant (Company)
  const tenant = await prisma.tenant.upsert({
    where: { id: 'tenant-001' },
    update: {
      name: 'PeopleFlow',
    },
    create: {
      id: 'tenant-001',
      name: 'PeopleFlow',
    },
  });

  // 2. Create or update the Approver (Manager / HR)
  await prisma.user.upsert({
    where: { id: 'emp-001' },
    update: {
      tenantId: tenant.id,
      name: 'Sarah Abu',
      email: 'sarah@gmail.com',
      role: 'ADMIN',
      annualLeaveBalance: 25,
    },
    create: {
      id: 'emp-001',
      tenantId: tenant.id,
      name: 'Sarah Abu',
      email: 'sarah@gmail.com',
      role: 'ADMIN',
      annualLeaveBalance: 25,
    },
  });

  // 3. Create or update the Regular Employee (Who applies for leave)
  await prisma.user.upsert({
    where: { id: 'emp-002' },
    update: {
      tenantId: tenant.id,
      name: 'John Doe',
      email: 'john@gmail.com',
      role: 'EMPLOYEE',
      annualLeaveBalance: 20,
    },
    create: {
      id: 'emp-002',
      tenantId: tenant.id,
      name: 'John Doe',
      email: 'john@gmail.com',
      role: 'EMPLOYEE',
      annualLeaveBalance: 20,
    },
  });

  console.log('Seed data successfully planted!');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
