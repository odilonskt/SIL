import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WhatsAppPublisher } from './whatsapp.publisher';

describePublisherContract(
  'WhatsAppPublisher',
  () => new WhatsAppPublisher(),
  JSON.stringify({ phoneNumberId: '1', accessToken: 'tok', to: '5511' }),
);
