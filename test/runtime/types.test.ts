import { defineMessages } from '../../src/runtime';

import type {
  MessageFormatter,
  MessageObject,
  LocaleDictionary,
} from '../../src/runtime';

describe('public types', () => {
  it('exports the message types from the package entry point', () => {
    const message: MessageObject = { id: 'greeting', default: 'Hello' };
    const messages = defineMessages({ greeting: message });
    const format: MessageFormatter = (id) =>
      typeof id === 'string' ? id : id.id;
    const dictionary: LocaleDictionary = { greeting: 'Hello' };

    expect(format(messages.greeting)).toBe('greeting');
    expect(dictionary.greeting).toBe('Hello');
  });
});
