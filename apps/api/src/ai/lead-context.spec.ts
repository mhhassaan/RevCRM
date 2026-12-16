import { buildLeadContext, LeadForAi } from './lead-context';

const base = {
  name: 'Jane Doe', companyName: 'Free Text Co', company: { name: 'Acme', industry: 'Software' },
  status: 'QUALIFIED', priority: 'HIGH', source: 'REFERRAL', notes: 'Interested in the pro plan',
  owner: { name: 'Sara Rep' },
  activities: [
    { type: 'CALL', body: 'Discussed pricing', createdAt: new Date('2026-01-05T10:00:00Z') },
    { type: 'NOTE', body: 'Sent brochure', createdAt: new Date('2026-01-07T10:00:00Z') },
  ],
  deals: [{ title: 'Pro plan', stage: 'PROPOSAL', value: 5000, expectedCloseDate: new Date('2026-02-01T00:00:00Z') }],
  tasks: [{ title: 'Send quote', dueDate: new Date('2026-01-10T00:00:00Z') }],
} as unknown as LeadForAi;

describe('buildLeadContext', () => {
  it('includes the useful fields', () => {
    const text = buildLeadContext(base);
    for (const s of ['Jane Doe', 'Acme (industry: Software)', 'Status: Qualified', 'Priority: High', 'Source: Referral', '[Call 2026-01-05', 'Interested in the pro plan',
      'Discussed pricing', 'Pro plan, stage Proposal, value 5000', '2026-02-01', 'Send quote', 'first name: Sara']) {
      expect(text).toContain(s);
    }
    expect(text).not.toContain('Rep'); // only the first name of the owner
  });

  it('never contains email or phone, even if the object carries them', () => {
    const leaky = { ...base, email: 'jane@secret.com', phone: '+1 555 0100', contact: { email: 'c@secret.com', phone: '999' } };
    const text = buildLeadContext(leaky as unknown as LeadForAi);
    for (const s of ['jane@secret.com', '555 0100', 'c@secret.com', '999']) expect(text).not.toContain(s);
  });

  it('lists newest activities first and keeps at most 10', () => {
    const many = Array.from({ length: 15 }, (_, i) => ({
      type: 'NOTE', body: `note-${i}`, createdAt: new Date(Date.UTC(2026, 0, 1 + i)),
    }));
    const text = buildLeadContext({ ...base, activities: many } as unknown as LeadForAi);
    expect(text).toContain('note-14');
    expect(text).toContain('note-5');
    expect(text).not.toContain('note-4');
    expect(text.indexOf('note-14')).toBeLessThan(text.indexOf('note-13'));
  });

  it('says unknown/none for missing data', () => {
    const text = buildLeadContext({ ...base, company: null, companyName: null, notes: null, owner: null, activities: [], deals: [], tasks: [] } as unknown as LeadForAi);
    expect(text).toContain('Company: unknown');
    expect(text).toContain('Notes: none');
  });

  it('truncates very long activity text', () => {
    const text = buildLeadContext({ ...base, activities: [{ type: 'NOTE', body: 'x'.repeat(1000), createdAt: new Date() }] } as unknown as LeadForAi);
    expect(text).not.toContain('x'.repeat(400));
  });
});
