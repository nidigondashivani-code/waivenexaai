import { detect, normalize } from '#app/services/support/dialogue.js';
import { KnowledgeService } from '#app/services/support/knowledge.service.js';
import { productGuides } from '#app/services/support/product-guides.js';
import { embed, localizedAnswer, nearest } from '#app/services/support/retrieval.js';

const knowledge = new KnowledgeService();
const visitor = { role: 'visitor', permissions: new Set<string>() };

describe('Support product guides', () => {
  for (const guide of productGuides) {
    it.each(guide.questions)('answers %s', question => {
      const query = normalize(question);
      const hit = nearest(embed(query), false);
      expect(hit?.answer).toBe(guide.answer);
      expect(hit?.score).toBeGreaterThan(0.99);
      expect(knowledge.retrieve(query, visitor, hit?.topic)[0]?.id).toBe(guide.topic);
      const lang = detect(query);
      if (lang !== 'en') expect(localizedAnswer(hit, lang)).toBeTruthy();
    });
  }

  it.each([
    ['How can I add an employee to my organization?', 'team'],
    ['How do I create an AI voice employee?', 'agents'],
    ['Department dropdown not working', 'team'],
    ['How do I reset my password?', 'reset'],
  ])('routes unseen wording: %s', (question, topic) => {
    const query = normalize(question);
    const hit = nearest(embed(query), false);
    const hint = hit && hit.score >= 0.78 ? hit.topic : undefined;
    expect(knowledge.retrieve(query, visitor, hint)[0]?.id).toBe(topic);
  });

  it('keeps dashboard links permission scoped', () => {
    const member = { role: 'MEMBER', organizationId: 'org', permissions: new Set<string>() };
    expect(knowledge.retrieve('department', member)[0]?.link).toBeUndefined();
    member.permissions.add('member:read');
    expect(knowledge.retrieve('department', member)[0]?.link).toBe('/dashboard/users');
  });
});
