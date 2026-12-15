import { AiInvalidResponseException } from './ai.errors';
import { parseJsonObject, validateEmailDraft, validateSummary } from './ai.parsing';

describe('AI response parsing', () => {
  it('parses plain and ```json fenced output', () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonObject('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(parseJsonObject('```\n{"a":1}\n```')).toEqual({ a: 1 });
  });

  it.each(['not json', '', '[1,2]', '"str"', 'null', '{broken'])('rejects %p', (raw) => {
    expect(() => parseJsonObject(raw)).toThrow(AiInvalidResponseException);
  });

  describe('validateSummary', () => {
    it('trims and returns the shape', () => {
      expect(validateSummary('{"summary":"  Hi  ","followUps":[" a ","b"]}')).toEqual({ summary: 'Hi', followUps: ['a', 'b'] });
    });
    it('caps lengths and number of follow-ups', () => {
      const raw = JSON.stringify({ summary: 's'.repeat(5000), followUps: Array.from({ length: 9 }, () => 'f'.repeat(900)) });
      const out = validateSummary(raw);
      expect(out.summary).toHaveLength(2000);
      expect(out.followUps).toHaveLength(5);
      expect(out.followUps[0]).toHaveLength(300);
    });
    it.each([
      '{"followUps":["a"]}', '{"summary":"   ","followUps":[]}', '{"summary":"x"}',
      '{"summary":"x","followUps":"a"}', '{"summary":"x","followUps":[1]}', '{"summary":5,"followUps":[]}',
    ])('rejects %p', (raw) => expect(() => validateSummary(raw)).toThrow(AiInvalidResponseException));
  });

  describe('validateEmailDraft', () => {
    it('accepts a valid draft (also fenced)', () => {
      expect(validateEmailDraft('```json\n{"subject":" Hello ","body":" Hi there "}\n```')).toEqual({ subject: 'Hello', body: 'Hi there' });
    });
    it('caps the subject at 150 characters', () => {
      expect(validateEmailDraft(JSON.stringify({ subject: 's'.repeat(300), body: 'b' })).subject).toHaveLength(150);
    });
    it.each(['{"subject":"","body":"b"}', '{"subject":"s","body":"  "}', '{"subject":"s"}', '{"body":"b"}', '{"subject":1,"body":"b"}'])(
      'rejects %p', (raw) => expect(() => validateEmailDraft(raw)).toThrow(AiInvalidResponseException));
  });
});
