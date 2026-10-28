import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { TelegramPublisher } from './telegram.publisher';

describePublisherContract(
  'TelegramPublisher',
  () => new TelegramPublisher(),
  JSON.stringify({ botToken: 'tok', chatId: '1' }),
);
