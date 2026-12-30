import { describe, expect, it } from 'vitest';
import { draftTitle } from './draftTitle.js';

describe('draftTitle', () => {
  it.each([
    ['text', '\n\n  Buy   bread\nand milk', 'Buy bread'],
    ['markdown', '# The **plan** for [today](http://x.y)\n\ntext', 'The plan for today'],
    ['markdown', '---\ntitle: x\n---\n\n- [ ] call Ana', 'call Ana'],
    ['json', 'just some notes', 'just some notes'],
    ['json', '[{"id":1,"id":2,"total":3,"more":4,"extra":5}]', 'id, total, more'],
    ['json', "{name: 'x', 'other': 1}", 'name, other'],
    ['yaml', '# service\nname: api\nports:\n  - port: 80\n', 'name, ports, port'],
    ['env', '# Azure\nexport API_URL=https://x.y\nTOKEN=abc', 'API_URL, TOKEN'],
  ])('%s: %j', (kind, text, title) => expect(draftTitle(text, kind)).toBe(title));

  it.each([
    ['json', '{"password":"hunter2"}'],
    ['json', '{"password": hunter2'],
    ['json', "{password: 'hunter2'}"],
    ['json', '"password": "hunter2"'],
    ['json', '["hunter2"]'],
    ['text', String.raw`"{\"password\": \"hunter2\"}"`],
    ['json', 'PASSWORD=hunter2'],
    ['text', 'notes\nPASSWORD=hunter2'],
    ['text', 'PASSWORD = hunter2'],
    ['env', 'PASSWORD="hunter2"'],
    ['yaml', 'password: hunter2'],
    ['yaml', 'hunter2'],
  ])('never shows a value of %s: %j', (kind, text) => expect(draftTitle(text, kind) ?? '').not.toContain('hunter2'));

  it('is null when nothing can name it', () => {
    for (const text of ['', '  \n', '{}', '[1, 2]', '---\n***']) expect(draftTitle(text, 'json')).toBeNull();
  });

  it('is short', () => {
    expect([...draftTitle('palabra '.repeat(30), 'text')].length).toBeLessThanOrEqual(40);
    expect(draftTitle('x'.repeat(5_000_000), 'text')).toHaveLength(40);
  });
});
