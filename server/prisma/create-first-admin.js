import 'dotenv/config';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import { registerSchema } from '../src/modules/auth/auth.schema.js';
import {
  createFirstAdmin,
  FirstAdminCreationError,
} from '../src/modules/users/firstAdminBootstrap.js';
import { readHiddenInput } from '../src/utils/readHiddenInput.js';

const args = process.argv.slice(2);
if (args.length !== 4 || args[0] !== '--name' || args[2] !== '--email') {
  console.error('Usage: npm run db:create-first-admin -- --name "Full Name" --email admin@example.com');
  process.exit(1);
}

const details = registerSchema.omit({ password: true }).safeParse({ name: args[1], email: args[3] });
if (!details.success) {
  const issues = details.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
  console.error(`Invalid administrator details: ${issues}`);
  process.exit(1);
}

let password;
try {
  password = await readHiddenInput('New Admin password (input hidden): ');
  const confirmation = await readHiddenInput('Confirm password (input hidden): ');
  if (password !== confirmation) {
    console.error('Passwords did not match. No account was created.');
    process.exit(1);
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

const prisma = new PrismaClient();
try {
  const user = await createFirstAdmin(prisma, { ...details.data, password });
  console.log(`Created active ADMIN account for ${user.email}.`);
} catch (error) {
  if (error instanceof FirstAdminCreationError) {
    console.error(error.message);
  } else {
    console.error('Administrator account creation failed due to a database error. No connection details were logged.');
  }
  process.exitCode = 1;
} finally {
  password = undefined;
  await prisma.$disconnect();
}
