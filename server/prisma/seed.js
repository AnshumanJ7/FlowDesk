import bcrypt from 'bcryptjs';
import { PrismaClient, Role } from '@prisma/client';
import { ensureTriageConfiguration } from '../src/modules/categories/triage.js';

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

  await ensureTriageConfiguration(prisma);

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

  // 4. Sample Tickets (only inserted when database has zero tickets)
  const existingTickets = await prisma.ticket.count();
  if (existingTickets === 0) {
    const [alice, bob, carol, evan] = await Promise.all([
      prisma.user.findUnique({ where: { email: 'alice.hw@flowdesk.local' } }),
      prisma.user.findUnique({ where: { email: 'bob.sw@flowdesk.local' } }),
      prisma.user.findUnique({ where: { email: 'carol.net@flowdesk.local' } }),
      prisma.user.findUnique({ where: { email: 'employee@flowdesk.local' } }),
    ]);

    const [hwCat, swCat, accessCat, netCat] = await Promise.all([
      prisma.category.findUnique({ where: { name: 'Hardware Issue' } }),
      prisma.category.findUnique({ where: { name: 'Software Bug / Install' } }),
      prisma.category.findUnique({ where: { name: 'Access & Permissions' } }),
      prisma.category.findUnique({ where: { name: 'Network / VPN' } }),
    ]);

    const t1 = await prisma.ticket.create({
      data: {
        title: 'MacBook Pro USB-C port not recognizing external monitor',
        description:
          'Left-side Thunderbolt port stopped outputting DisplayPort signal after macOS update. Tried two cables.',
        type: 'INCIDENT',
        status: 'IN_PROGRESS',
        priority: 'HIGH',
        requesterId: evan.id,
        assigneeId: alice.id,
        teamId: hardwareTeam.id,
        categoryId: hwCat.id,
        assignments: {
          create: {
            teamId: hardwareTeam.id,
            assigneeId: alice.id,
            type: 'AUTO',
            note: 'Auto-assigned to Alice Hardware (Hardware Support)',
          },
        },
        comments: {
          create: [
            {
              authorId: alice.id,
              body: 'Hi Evan, checking dock firmware compatibility. Could you test the right-side port as well?',
              isInternal: false,
            },
            {
              authorId: alice.id,
              body: 'Internal check: we have spare CalDigit docks in Storage Room B if port controller failed.',
              isInternal: true,
            },
          ],
        },
        activities: {
          create: [
            {
              actorId: evan.id,
              action: 'TICKET_CREATED',
              metadata: { type: 'INCIDENT', priority: 'HIGH', category: hwCat.name },
            },
            {
              actorId: null,
              action: 'ASSIGNED',
              metadata: { assignmentType: 'AUTO', assigneeName: alice.name, teamName: hardwareTeam.name },
            },
            {
              actorId: alice.id,
              action: 'STATUS_CHANGED',
              metadata: { from: 'ASSIGNED', to: 'IN_PROGRESS' },
            },
          ],
        },
      },
    });

    await prisma.ticket.create({
      data: {
        title: 'Install JetBrains IntelliJ IDEA Ultimate license',
        description:
          'Joining backend platform sprint next week and need IntelliJ IDEA Ultimate assigned to my corporate email.',
        type: 'SERVICE_REQUEST',
        status: 'ASSIGNED',
        priority: 'MEDIUM',
        requesterId: evan.id,
        assigneeId: bob.id,
        teamId: softwareTeam.id,
        categoryId: swCat.id,
        assignments: {
          create: {
            teamId: softwareTeam.id,
            assigneeId: bob.id,
            type: 'AUTO',
            note: 'Auto-assigned to Bob Software (Software & Access)',
          },
        },
        activities: {
          create: [
            {
              actorId: evan.id,
              action: 'TICKET_CREATED',
              metadata: { type: 'SERVICE_REQUEST', priority: 'MEDIUM', category: swCat.name },
            },
            {
              actorId: null,
              action: 'ASSIGNED',
              metadata: { assignmentType: 'AUTO', assigneeName: bob.name, teamName: softwareTeam.name },
            },
          ],
        },
      },
    });

    await prisma.ticket.create({
      data: {
        title: 'Corporate VPN disconnects every 10 minutes on home fiber',
        description:
          'WireGuard/VPN client drops session repeatedly while working remotely, forcing re-authentication.',
        type: 'INCIDENT',
        status: 'PENDING',
        priority: 'CRITICAL',
        requesterId: evan.id,
        assigneeId: carol.id,
        teamId: networkTeam.id,
        categoryId: netCat.id,
        assignments: {
          create: {
            teamId: networkTeam.id,
            assigneeId: carol.id,
            type: 'AUTO',
            note: 'Auto-assigned to Carol Network (Network & VPN)',
          },
        },
        comments: {
          create: {
            authorId: carol.id,
            body: 'We pushed a keepalive profile update. Please reconnect and confirm if drops continue.',
            isInternal: false,
          },
        },
        activities: {
          create: [
            {
              actorId: evan.id,
              action: 'TICKET_CREATED',
              metadata: { type: 'INCIDENT', priority: 'CRITICAL', category: netCat.name },
            },
            {
              actorId: carol.id,
              action: 'STATUS_CHANGED',
              metadata: { from: 'IN_PROGRESS', to: 'PENDING' },
            },
          ],
        },
      },
    });

    await prisma.ticket.create({
      data: {
        title: 'Request read-only access to staging analytics database',
        description: 'Need read-only credentials to verify weekly reporting metrics.',
        type: 'SERVICE_REQUEST',
        status: 'RESOLVED',
        priority: 'LOW',
        requesterId: evan.id,
        assigneeId: bob.id,
        teamId: softwareTeam.id,
        categoryId: accessCat.id,
        resolvedAt: new Date(),
        assignments: {
          create: {
            teamId: softwareTeam.id,
            assigneeId: bob.id,
            type: 'AUTO',
            note: 'Auto-assigned to Bob Software (Software & Access)',
          },
        },
        activities: {
          create: [
            {
              actorId: evan.id,
              action: 'TICKET_CREATED',
              metadata: { type: 'SERVICE_REQUEST', priority: 'LOW', category: accessCat.name },
            },
            {
              actorId: bob.id,
              action: 'STATUS_CHANGED',
              metadata: { from: 'IN_PROGRESS', to: 'RESOLVED' },
            },
          ],
        },
      },
    });

    console.log(`Seeded sample tickets starting at FD-${t1.ticketNumber}.`);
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
