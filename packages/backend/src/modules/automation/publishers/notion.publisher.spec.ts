import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { NotionPublisher } from './notion.publisher';

describePublisherContract(
  'NotionPublisher',
  () => new NotionPublisher(),
  JSON.stringify({ token: 'tok', parentPageId: 'p' }),
);
