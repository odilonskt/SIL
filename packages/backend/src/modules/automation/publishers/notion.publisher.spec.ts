import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { NotionPublisher } from './notion.publisher';

describePublisherContract(
  'NotionPublisher',
  () => new NotionPublisher(),
  JSON.stringify({ token: 'tok', parentPageId: 'p' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"object":"page","id":"page-id"}' },
  },
);
