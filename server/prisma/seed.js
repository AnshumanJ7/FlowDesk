import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();
const DEFAULT_DEV_PASSWORD = 'Password123!';

async function main() {
  const passwordHash = await bcrypt.hash(DEFAULT_DEV_PASSWORD, 12);

  // 1. Support Teams
  const hardwareTeam = await prisma.team.upsert({
    where: { name: 'Hardware Support' },
    update: { description: 'Laptops, monitors, peripherals, and office hardware' },
    create: {
      name: 'Hardware Support',
      description: 'Laptops, monitors, peripherals, and office hardware',
    },
  });

  const softwareTeam = await prisma.team.upsert({
    where: { name: 'Software & Access' },
    update: { description: 'Application installs, licenses, and account permissions' },
    create: {
      name: 'Software & Access',
      description: 'Application installs, licenses, and account permissions',
    },
  });

  const networkTeam = await prisma.team.upsert({
    where: { name: 'Network & VPN' },
    update: { description: 'Wi-Fi, VPN connectivity, firewall, and remote access' },
    create: {
      name: 'Network & VPN',
      description: 'Wi-Fi, VPN connectivity, firewall, and remote access',
    },
  });

  // 2. Categories mapped to default teams
  const categories = [
    {
      name: 'Hardware Issue',
      description: 'Broken devices, battery, keyboard, or monitor issues',
      defaultTeamId: hardwareTeam.id,
    },
    {
      name: 'Software Bug / Install',
      description: 'Application crashes, updates, and software installation requests',
      defaultTeamId: softwareTeam.id,
    },
    {
      name: 'Access & Permissions',
      description: 'Account lockouts, MFA resets, and system access permissions',
      defaultTeamId: softwareTeam.id,
    },
    {
      name: 'Network / VPN',
      description: 'VPN drops, slow Wi-Fi, or DNS/network connectivity issues',
      defaultTeamId: networkTeam.id,
    },
    {
      name: 'Email & Collaboration',
      description: 'Email delivery, calendar sync, and chat tool issues',
      defaultTeamId: softwareTeam.id,
    },
  ];

  for (const cat of categories) {
    await prisma.category.upsert({
      where: { name: cat.name },
      update: { description: cat.description, defaultTeamId: cat.defaultTeamId },
      create: cat,
    });
  }

  // 3. Starter Users (Admin, Team Agents, Employee)
  const users = [
    {
      name: 'FlowDesk Admin',
      email: 'admin@flowdesk.local',
      role: Role.ADMIN,
      teamId: null,
    },
    {
      name: 'Alice Hardware',
      email: 'alice.hw@flowdesk.local',
      role: Role.AGENT,
      teamId: hardwareTeam.id,
    },
    {
      name: 'Bob Software',
      email: 'bob.sw@flowdesk.local',
      role: Role.AGENT,
      teamId: softwareTeam.id,
    },
    {
      name: 'Carol Network',
      email: 'carol.net@flowdesk.local',
      role: Role.AGENT,
      teamId: networkTeam.id,
    },
    {
      name: 'Evan Employee',
      email: 'employee@flowdesk.local',
      role: Role.EMPLOYEE,
      teamId: null,
    },
  ];

  for (const user of users) {
    await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        role: user.role,
        teamId: user.teamId,
        isActive: true,
      },
      create: {
        ...user,
        passwordHash,
      },
    });
  }

  console.log('Seeded FlowDesk teams, categories, and starter accounts successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
