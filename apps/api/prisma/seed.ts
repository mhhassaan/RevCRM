// Synthetic demo data. Idempotent: wipes every table (FK-safe order) then recreates.
import 'dotenv/config';
import {
  PrismaClient, Lead, Role, LeadStatus, LeadSource, Priority, DealStage, TaskStatus, ActivityType, TaskSource,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AUTOMATION_RULES, RULE_KEYS } from '../src/automation/automation-rules';

const prisma = new PrismaClient();
const DAY = 86_400_000;
const daysFromNow = (d: number) => new Date(Date.now() + d * DAY);

async function main() {
  // 1. Wipe in FK-safe order (children first)
  await prisma.notification.deleteMany();
  await prisma.automationRun.deleteMany();
  await prisma.activity.deleteMany();
  await prisma.task.deleteMany();
  await prisma.dealStageHistory.deleteMany();
  await prisma.deal.deleteMany();
  await prisma.leadStatusHistory.deleteMany();
  await prisma.lead.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.company.deleteMany();
  await prisma.user.deleteMany();

  // Automation rule settings are configuration, so they are not wiped; upsert resets them to the defaults
  for (const key of RULE_KEYS) {
    const defaults = { enabled: true, dueInDays: AUTOMATION_RULES[key].defaultDueInDays, updatedById: null };
    await prisma.automationRule.upsert({ where: { key }, create: { key, ...defaults }, update: defaults });
  }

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
  const leads: Lead[] = [];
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
          createdAt: daysFromNow(-(60 - i * 2 + ((i * 7) % 5) - 2)), // uneven spacing so the trend chart looks real
        },
      }),
    );
  }

  // 5b. Status history: each lead's path up to its current status (null -> New first), spaced from createdAt
  const statusPath: Record<LeadStatus, LeadStatus[]> = {
    NEW: [LeadStatus.NEW],
    CONTACTED: [LeadStatus.NEW, LeadStatus.CONTACTED],
    QUALIFIED: [LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.QUALIFIED],
    CONVERTED: [LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.QUALIFIED, LeadStatus.CONVERTED],
    LOST: [LeadStatus.NEW, LeadStatus.CONTACTED, LeadStatus.LOST],
  };
  for (const lead of leads) {
    const path = statusPath[lead.status];
    await prisma.leadStatusHistory.createMany({
      data: path.map((to, k) => ({
        leadId: lead.id, fromStatus: k === 0 ? null : path[k - 1], toStatus: to,
        changedById: lead.ownerId ?? admin.id,
        changedAt: new Date(Math.min(Date.now() - 60_000, lead.createdAt.getTime() + k * 2 * DAY)),
      })),
    });
  }

  // 6. Deals. Every owned QUALIFIED / CONVERTED lead gets one (so the pages look populated),
  // plus two extra deals on CONTACTED leads. Leads that are unowned or archived are skipped.
  const flow = [DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.PROPOSAL, DealStage.NEGOTIATION];
  const eligible = leads.filter((l) => l.ownerId && !l.archivedAt);
  const dealLeads = [
    ...eligible.filter((l) => l.status === LeadStatus.QUALIFIED || l.status === LeadStatus.CONVERTED),
    ...eligible.filter((l) => l.status === LeadStatus.CONTACTED).slice(0, 2),
  ];
  const dealStages = [
    DealStage.NEW_OPPORTUNITY, DealStage.IN_DISCUSSION, DealStage.PROPOSAL, DealStage.NEGOTIATION,
    DealStage.WON, DealStage.WON, DealStage.LOST, DealStage.NEGOTIATION,
    DealStage.WON, DealStage.PROPOSAL, DealStage.WON, DealStage.IN_DISCUSSION,
    DealStage.NEW_OPPORTUNITY, DealStage.NEW_OPPORTUNITY,
  ];
  const deals = [];
  for (let i = 0; i < dealLeads.length; i++) {
    const lead = dealLeads[i];
    const stage = dealStages[i % dealStages.length];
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

  // 7. Tasks: overdue, due soon, later, completed.
  // Every deal lead gets a lead task and a deal task; a few extra lead/contact tasks add variety.
  const taskTitles = ['Call to discuss requirements', 'Send proposal', 'Follow up on demo', 'Prepare contract', 'Schedule onsite meeting', 'Check in after trial'];
  const offsets = [-6, -2, 1, 3, 7, -1, 2, -4]; // negative = overdue when still pending
  let n = 0;
  const makeTask = (lead: (typeof leads)[number], link: { leadId?: string; dealId?: string; contactId?: string }) => {
    const done = n % 6 === 5;
    const task = prisma.task.create({
      data: {
        title: `${taskTitles[n % taskTitles.length]} - ${lead.name}`,
        description: n % 2 ? 'Demo task.' : null,
        dueDate: daysFromNow(offsets[n % offsets.length]),
        status: done ? TaskStatus.COMPLETED : n % 11 === 10 ? TaskStatus.CANCELLED : TaskStatus.PENDING,
        completedAt: done ? daysFromNow(-1) : null,
        assigneeId: lead.ownerId!, createdById: admin.id,
        source: TaskSource.MANUAL,
        ...link,
      },
    });
    n++;
    return task;
  };
  for (const deal of deals) {
    const lead = dealLeads.find((l) => l.id === deal.leadId)!;
    await makeTask(lead, { leadId: lead.id });
    await makeTask(lead, { dealId: deal.id });
  }
  for (let i = 0; i < 6; i++) {
    const lead = eligible[(i * 4) % eligible.length];
    await makeTask(lead, i % 2 ? { contactId: contacts[(i * 3) % contacts.length].id } : { leadId: lead.id });
  }

  // 7b. Automation history, as if the rules had run: every Qualified lead got its follow-up task
  // and every won deal its kick-off task, each with the AutomationRun row that makes the rule
  // fire only once (so the Automations page shows real run counts).
  for (const lead of leads.filter((l) => l.status === 'QUALIFIED' && !l.archivedAt)) {
    const at = new Date(lead.createdAt.getTime() + DAY);
    const task = await prisma.task.create({
      data: {
        title: `Follow up with qualified lead: ${lead.name}`,
        description: 'Created automatically because this lead was marked as Qualified.',
        dueDate: new Date(at.getTime() + 2 * DAY), assigneeId: lead.ownerId ?? admin.id,
        createdById: null, source: TaskSource.AUTOMATION, leadId: lead.id, createdAt: at,
        ...(at.getTime() < Date.now() - 10 * DAY ? { status: TaskStatus.COMPLETED, completedAt: new Date(at.getTime() + DAY) } : {}),
      },
    });
    await prisma.automationRun.create({ data: { rule: 'LEAD_QUALIFIED_FOLLOW_UP', entityId: lead.id, taskId: task.id, createdAt: at } });
  }
  for (const deal of deals.filter((d) => d.stage === 'WON' && d.closedAt)) {
    const task = await prisma.task.create({
      data: {
        title: `Kick-off: ${deal.title}`, description: 'Created automatically because this deal was won.',
        dueDate: new Date(deal.closedAt!.getTime() + DAY), assigneeId: deal.ownerId,
        createdById: null, source: TaskSource.AUTOMATION, dealId: deal.id, createdAt: deal.closedAt!,
        status: TaskStatus.COMPLETED, completedAt: new Date(deal.closedAt!.getTime() + DAY),
      },
    });
    await prisma.automationRun.create({ data: { rule: 'DEAL_WON_KICKOFF', entityId: deal.id, taskId: task.id, createdAt: deal.closedAt! } });
  }

  // 8. Activity notes: every deal lead has notes on the lead, every deal has notes on the deal
  const kinds = Object.values(ActivityType);
  const bodies = ['Intro call went well.', 'Sent pricing overview by email.', 'Met on site, discussed timeline.', 'Left a voicemail.', 'Customer asked for a revised quote.'];
  let a = 0;
  const makeNote = (ownerId: string, parent: { leadId?: string; dealId?: string }) =>
    prisma.activity.create({
      data: {
        type: kinds[a % kinds.length], body: bodies[a % bodies.length], ...parent,
        authorId: ownerId, createdAt: daysFromNow(-((a++ * 3) % 25)),
      },
    });
  for (const deal of deals) {
    const lead = dealLeads.find((l) => l.id === deal.leadId)!;
    await makeNote(lead.ownerId!, { leadId: lead.id });
    await makeNote(lead.ownerId!, { leadId: lead.id });
    await makeNote(lead.ownerId!, { dealId: deal.id });
    await makeNote(lead.ownerId!, { dealId: deal.id });
  }
  for (const lead of eligible.filter((l) => l.status === LeadStatus.NEW || l.status === LeadStatus.CONTACTED).slice(0, 6)) {
    await makeNote(lead.ownerId!, { leadId: lead.id });
  }

  // 9. Notifications: a few per rep so the bell shows a count (reps' own leads/deals/tasks only)
  const minsAgo = (m: number) => new Date(Date.now() - m * 60_000);
  for (const rep of reps) {
    const lead = leads.find((l) => l.ownerId === rep.id && l.status === LeadStatus.QUALIFIED) ?? leads.find((l) => l.ownerId === rep.id)!;
    const deal = deals.find((d) => d.ownerId === rep.id)!;
    const task = await prisma.task.findFirstOrThrow({ where: { assigneeId: rep.id, status: TaskStatus.PENDING }, orderBy: { dueDate: 'asc' } });
    await prisma.notification.createMany({
      data: [
        { userId: rep.id, type: 'LEAD_ASSIGNED', title: `Lead assigned to you: ${lead.name}`, leadId: lead.id, actorId: admin.id, createdAt: minsAgo(12) },
        { userId: rep.id, type: 'TASK_ASSIGNED', title: `Task assigned to you: ${task.title}`, taskId: task.id, actorId: admin.id, createdAt: minsAgo(95) },
        { userId: rep.id, type: 'DEAL_STAGE_CHANGED', title: `${deal.title} moved from Negotiation to Won`, dealId: deal.id, actorId: admin.id, createdAt: minsAgo(60 * 26) },
        { userId: rep.id, type: 'AUTOMATION_TASK_CREATED', title: `Follow up with qualified lead: ${lead.name}`, body: 'Created automatically when the lead was qualified.', leadId: lead.id, actorId: admin.id, createdAt: minsAgo(60 * 24 * 3), readAt: minsAgo(60 * 24 * 2) },
      ],
    });
  }

  console.log(`Seeded: 3 users, ${companies.length} companies, ${contacts.length} contacts, ${leads.length} leads, ${deals.length} deals, ${n} tasks, ${a} activities.`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
