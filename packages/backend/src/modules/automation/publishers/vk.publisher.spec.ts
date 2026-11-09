import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { VkPublisher } from './vk.publisher';

describePublisherContract(
  'VkPublisher',
  () => new VkPublisher(),
  JSON.stringify({ accessToken: 'tok' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"response":{"post_id":1}}' },
  },
);
