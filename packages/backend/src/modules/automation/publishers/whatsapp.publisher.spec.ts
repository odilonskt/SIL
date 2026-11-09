import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WhatsAppPublisher } from './whatsapp.publisher';

describePublisherContract(
  'WhatsAppPublisher',
  () => new WhatsAppPublisher(),
  JSON.stringify({ phoneNumberId: '1', accessToken: 'tok', to: '5511' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: {
      body: '{"messaging_product":"whatsapp","contacts":[{"input":"5511","wa_id":"5511"}],"messages":[{"id":"wamid.ABC"}]}',
    },
  },
);
