import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { ownerScope } from '../common/utils/ownership';
import { LeadsService } from '../leads/leads.service';
import { AI_PROVIDER, AiMessage, AiProvider } from './ai.provider';
import { validateEmailDraft, validateSummary } from './ai.parsing';
import { buildLeadContext } from './lead-context';
import { EmailDraftDto, EmailPurpose, EmailTone } from './dto/email-draft.dto';

const FACTS_RULE =
  'Use only the facts provided. If information is missing, say it is unknown. ' +
  'Never invent names, numbers, dates, or commitments.';

const PURPOSE_TEXT: Record<EmailPurpose, string> = {
  INTRO: 'an introduction email',
  FOLLOW_UP: 'a follow-up email',
  PROPOSAL: 'an email accompanying a proposal',
  CHECK_IN: 'a friendly check-in email',
};
const TONE_TEXT: Record<EmailTone, string> = {
  FRIENDLY: 'friendly and warm',
  PROFESSIONAL: 'professional',
  CONCISE: 'very concise (under 100 words)',
};

/**
 * AI features. Read-only by design: they load the lead, ask the provider and return text.
 * Nothing here writes to the database, and nothing is sent anywhere automatically.
 */
@Injectable()
export class AiService {
  constructor(
    private prisma: PrismaService,
    private leads: LeadsService,
    @Inject(AI_PROVIDER) private provider: AiProvider,
  ) {}

  async summarizeLead(id: string, user: AuthUser) {
    const context = await this.loadContext(id, user);
    const messages: AiMessage[] = [
      {
        role: 'system',
        content:
          `You are a sales assistant inside RevCRM. ${FACTS_RULE} ` +
          'Reply with a JSON object: {"summary": string (a concise paragraph), "followUps": string[] (2 to 4 short suggested follow-up actions)}.',
      },
      { role: 'user', content: `Summarize this lead.\n\n${context}` },
    ];
    const { summary, followUps } = validateSummary(await this.provider.complete(messages, { json: true, maxTokens: 600 }));
    return { summary, followUps, generatedAt: new Date().toISOString(), model: this.provider.model };
  }

  async draftEmail(id: string, user: AuthUser, dto: EmailDraftDto) {
    const context = await this.loadContext(id, user);
    const purpose = dto.purpose ?? EmailPurpose.FOLLOW_UP;
    const tone = dto.tone ?? EmailTone.PROFESSIONAL;
    const firstName = user.name.trim().split(/\s+/)[0];
    const messages: AiMessage[] = [
      {
        role: 'system',
        content:
          `You are a sales assistant inside RevCRM that drafts emails for a sales rep. ${FACTS_RULE} ` +
          `Do not use placeholders such as [Your Name]; sign off with the rep's first name: ${firstName}. ` +
          'Do not claim facts that are not in the context. ' +
          'Reply with a JSON object: {"subject": string (max 150 characters), "body": string (plain text)}.',
      },
      {
        role: 'user',
        content:
          `Write ${PURPOSE_TEXT[purpose]} to this lead. Tone: ${TONE_TEXT[tone]}.` +
          (dto.instructions ? `\nExtra instructions from the rep: ${dto.instructions}` : '') +
          `\n\n${context}`,
      },
    ];
    const { subject, body } = validateEmailDraft(await this.provider.complete(messages, { json: true, maxTokens: 800 }));
    return { subject, body, generatedAt: new Date().toISOString(), model: this.provider.model };
  }

  /** Access check first (other rep's lead => 404), then load only what the context needs. */
  private async loadContext(id: string, user: AuthUser): Promise<string> {
    // One query: ownerScope in the WHERE is the access check (other rep's lead => 404)
    const lead = await this.prisma.lead.findFirst({
      where: { id, ...ownerScope(user) },
      include: {
        company: { select: { name: true, industry: true } },
        owner: { select: { name: true } },
        activities: { orderBy: { createdAt: 'desc' }, take: 10, select: { type: true, body: true, createdAt: true } },
        deals: {
          where: { archivedAt: null },
          select: { title: true, stage: true, value: true, expectedCloseDate: true },
        },
        tasks: { where: { status: 'PENDING' }, orderBy: { dueDate: 'asc' }, select: { title: true, dueDate: true } },
      },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    return buildLeadContext(lead);
  }
}
