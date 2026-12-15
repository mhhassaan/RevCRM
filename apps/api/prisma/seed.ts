// Synthetic demo data. Idempotent: wipes every table (FK-safe order) then recreates.
import 'dotenv/config';
import {
  PrismaClient, Role, LeadStatus, LeadSource, Priority, DealStage, TaskStatus, ActivityType, TaskSource,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const daysFromNow = (d: number) => new Date(Date.now() + d * DAY);

async function main() {
  // 1. Wipe in FK-safe order (children first)
  await prisma.automationRun.deleteMany();
  await prisma.activity.deleteMany();
  await prisma.task.deleteMany();
  await prisma.dealStageHistory.deleteMany();
  await prisma.deal.deleteMany();
  await prisma.lead.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.company.deleteMany();
  await prisma.user.deleteMany();

  // 2. Users
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@crm.local').toLowerCase();
  const adminPw = process.env.SEED_ADMIN_PASSWORD ?? 'Admin123!';
  const mk = (email: string, name: string, role: Role, pw: string) =>
    prisma.user.create({ data: { email, name, role, passwordHash: bcrypt.hashSync(pw, 10) } });
  const admin = await mk(adminEmail, 'Alex Admin', Role.ADMIN, adminPw);
  const sara = await mk('sara@crm.local', 'Sara Haddad', Role.SALES_REP, 'Sales123!');
  const omar = await mk('omar@crm.local', 'Omar Khalil', Role.SALES_REP, 'Sales123!');
  const reps = [sara, omar];

  // 3. Companies (created by various users)
  const companyData = [
    ['Acme Logistics', 'https://acme-logistics.example', 'Logistics'],
    ['Brightwave Media', 'https://brightwave.example', 'Marketing'],
    ['Cedar Health', 'https://cedarhealth.example', 'Healthcare'],
    ['Delta Manufacturing', 'https://delta-mfg.example', 'Manufacturing'],
    ['Evergreen Foods', 'https://evergreenfoods.example', 'Food & Beverage'],
    ['Falcon Fintech', 'https://falconfin.example', 'Finance'],
  ];
  const companies = [];
  for (let i = 0; i < companyData.length; i++) {
    const [name, website, industry] = companyData[i];
    companies.push(
      await prisma.company.create({
        data: { name, website, industry, createdById: [admin, sara, omar][i % 3].id },
      }),
    );
  }

  // 4. Contacts (12, two per company)
  const people = [
    ['Liam', 'Carter', 'Operations Manager'], ['Noor', 'Aziz', 'CEO'],
    ['Emma', 'Brooks', 'Marketing Director'], ['Yusuf', 'Demir', 'CTO'],
    ['Olivia', 'Evans', 'Head of Procurement'], ['Karim', 'Fares', 'COO'],
    ['Mia', 'Garcia', 'Sales Director'], ['Hadi', 'Nasser', 'Finance Manager'],
    ['Zoe', 'Ibrahim', 'Product Manager'], ['Ethan', 'Jones', 'IT Manager'],
    ['Layla', 'Mansour', 'Founder'], ['Noah', 'Peters', 'VP Engineering'],
  ];
  const contacts = [];
  for (let i = 0; i < people.length; i++) {
    const [firstName, lastName, jobTitle] = people[i];
    const co = companies[Math.floor(i / 2)];
    contacts.push(
      await prisma.contact.create({
        data: {
          firstName, lastName, jobTitle,
          email: `${firstName}.${lastName}@${new URL(co.website!).hostname}`.toLowerCase(),
          phone: `+1555010${String(i).padStart(2, '0')}`,
          companyId: co.id,
          createdById: [admin, sara, omar][i % 3].id,
        },
      }),
    );
  }

  // 5. Leads (30): spread across statuses / sources / priorities / owners
  const statuses = Object.values(LeadStatus);
  const sources = Object.values(LeadSource);
  const priorities = Object.values(Priority);
  const firstNames = ['Adam','Bella','Chris','Dina','Elias','Farah','Gus','Hana','Ivan','Jade','Kyle','Lena','Marc','Nina','Omid'];
  const lastNames = ['Stone','Rivera','Khan','Novak','Silva','Park','Moreau','Haddad','Weber','Lopez'];
  const leads = [];
  for (let i = 0; i < 30; i++) {
    const name = `${firstNames[i % 15]} ${lastNames[(i * 3) % 10]}`;
    const co = companies[i % companies.length];
    leads.push(
      await prisma.lead.create({
        data: {
          name,
          email: `${name.toLowerCase().replace(' ', '.')}${i}@example.com`,
          phone: `+1555020${String(i).padStart(2, '0')}`,
          companyName: i % 5 === 4 ? 'Independent consultant' : co.name,
          companyId: i % 5 === 4 ? null : co.id,
          contactId: i % 4 === 0 ? contacts[i % contacts.length].id : null,
          source: sources[i % sources.length],
          status: statuses[i % statuses.length],
          priority: priorities[(i * 2) % 3],
          ownerId: i % 10 === 9 ? null : reps[i % 2].id, // a few unowned
          notes: i % 3 === 0 ? 'Met at a trade show; interested in a demo.' : null,
          archivedAt: i === 29 ? daysFromNow(-3) : null,
          createdAt: daysFromNow(-(60 - i * 2)),
        },
      }),
    );
  }

  // 6. Deals (12) with stage history. Needs owned, non-archived leads.
  const dealStages = [
    DealStage.NEW_OPPORTUNITY, DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.IN_DISCUSSION,
    DealStage.PROPOSAL, DealStage.PROPOSAL, DealStage.NEGOTIATION, DealStage.NEGOTIATION,
    DealStage.WON, DealStage.WON, DealStage.WON, DealStage.LOST,
  ];
  const flow = [DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.PROPOSAL, DealStage.NEGOTIATION];
  const ownedLeads = leads.filter((l) => l.ownerId && !l.archivedAt);
  const deals = [];
  for (let i = 0; i < dealStages.length; i++) {
    const lead = ownedLeads[i * 2];
    const stage = dealStages[i];
    const closed = stage === DealStage.WON || stage === DealStage.LOST;
    const closedAt = closed ? daysFromNow(-(5 + i * 4)) : null; // within the last ~60 days
    const deal = await prisma.deal.create({
      data: {
        title: `${lead.companyName ?? 'Deal'} - ${['Platform license', 'Consulting package', 'Annual support', 'Pilot project'][i % 4]}`,
        value: 2500 + i * 4750.5,
        stage, closedAt,
        expectedCloseDate: closed ? null : daysFromNow(10 + i * 5),
        leadId: lead.id, companyId: lead.companyId, contactId: lead.contactId,
        ownerId: lead.ownerId!,
        createdAt: daysFromNow(-70 + i * 3),
      },
    });
    deals.push(deal);

    // History: creation, then each step up to the final stage
    const path = closed ? [...flow, stage] : flow.slice(0, flow.indexOf(stage) + 1);
    let from: DealStage | null = null;
    for (let s = 0; s < path.length; s++) {
      await prisma.dealStageHistory.create({
        data: {
          dealId: deal.id, fromStage: from, toStage: path[s], changedById: lead.ownerId!,
          changedAt: new Date(deal.createdAt.getTime() + s * 4 * DAY),
        },
      });
      from = path[s];
    }
  }

  // 7. Tasks: overdue, due soon, later, completed
  const taskTitles = ['Call to discuss requirements', 'Send proposal', 'Follow up on demo', 'Prepare contract', 'Schedule onsite meeting', 'Check in after trial'];
  for (let i = 0; i < 18; i++) {
    const lead = ownedLeads[i % ownedLeads.length];
    const done = i % 6 === 5;
    const offset = [-6, -2, 1, 3, 7, -1][i % 6]; // negative = overdue when still pending
    await prisma.task.create({
      data: {
        title: `${taskTitles[i % taskTitles.length]} - ${lead.name}`,
        description: i % 2 ? 'Auto-generated demo task.' : null,
        dueDate: daysFromNow(offset),
        status: done ? TaskStatus.COMPLETED : TaskStatus.PENDING,
        completedAt: done ? daysFromNow(-1) : null,
        assigneeId: lead.ownerId!, createdById: admin.id,
        source: i === 3 ? TaskSource.AUTOMATION : TaskSource.MANUAL,
        leadId: i % 3 === 2 ? null : lead.id,
        dealId: i % 3 === 2 ? deals.find((d) => d.leadId === lead.id)?.id ?? null : null,
        contactId: i % 3 === 2 && !deals.find((d) => d.leadId === lead.id) ? contacts[i % contacts.length].id : null,
      },
    });
  }

  // 8. Activity notes
  const kinds = Object.values(ActivityType);
  const bodies = ['Intro call went well.', 'Sent pricing overview by email.', 'Met on site, discussed timeline.', 'Left a voicemail.', 'Customer asked for a revised quote.'];
  for (let i = 0; i < 24; i++) {
    const lead = ownedLeads[i % ownedLeads.length];
    const deal = i % 3 === 0 ? deals.find((d) => d.leadId === lead.id) : undefined;
    await prisma.activity.create({
      data: {
        type: kinds[i % kinds.length], body: bodies[i % bodies.length],
        leadId: deal ? null : lead.id, dealId: deal?.id ?? null,
        authorId: lead.ownerId!, createdAt: daysFromNow(-(i % 20)),
      },
    });
  }

  console.log(`Seeded: 3 users, ${companies.length} companies, ${contacts.length} contacts, ${leads.length} leads, ${deals.length} deals.`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
