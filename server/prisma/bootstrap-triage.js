import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import {
  bootstrapTriageConfiguration,
  TriageConfigurationConflict,
} from '../src/modules/categories/triage.js';

const prisma = new PrismaClient();

try {
  const result = await bootstrapTriageConfiguration(prisma);
  console.log(`Triage baseline ready. Team ${result.teamCreated ? 'created' : 'already existed'}; category ${result.categoryCreated ? 'created' : 'already existed'}.`);
} catch (error) {
  if (error instanceof TriageConfigurationConflict) {
    console.error(error.message);
  } else {
    console.error('Triage bootstrap failed due to a database error. No connection details were logged.');
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
