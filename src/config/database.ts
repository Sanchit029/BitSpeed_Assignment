import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// Create a Prisma Postgres adapter using the DATABASE_URL
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });

// Single Prisma client instance reused across the app
const prisma = new PrismaClient({ adapter });

export default prisma;
