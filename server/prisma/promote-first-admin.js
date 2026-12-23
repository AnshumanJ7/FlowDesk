import 'dotenv/config';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import {
  FirstAdminBootstrapError,
  promoteExistingEmployeeToAdmin,
} from '../src/modules/users/firstAdminBootstrap.js';

const args = process.argv.slice(2);
const parsedEmail = z.string().trim().email().toLowerCase().safeParse(args[0] || '');
if (args.length !== 1 || !parsedEmail.success) {
  console.error('Usage: npm run db:promote-first-admin -- <existing-employee-email>');
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  await promoteExistingEmployeeToAdmin(prisma, parsedEmail.data);
  console.log('First administrator promotion completed. The account role is now ADMIN.');
} catch (error) {
  if (error instanceof FirstAdminBootstrapError) {
    console.error(error.message);
  } else {
    console.error('Administrator promotion failed due to a database error. No connection details were logged.');
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
