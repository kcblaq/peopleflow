import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient} from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

@Injectable()
export class PrismaService extends PrismaClient {
    private readonly logger = new Logger(PrismaService.name);

    constructor() {
        const adapter = new PrismaPg({
            connectionString: process.env.DATABASE_URL,
        })
        super({ adapter });
    }
    async onModuleInit() {
        try {
            await this.$connect();
            await this.$executeRaw`SELECT 1`; // Test the connection
            this.logger.log('Connected to the database');
        } catch (error) {
            console.error('Error connecting to the database:', error);
            throw error;
        }
    }
}
