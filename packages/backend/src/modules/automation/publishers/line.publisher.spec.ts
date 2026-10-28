import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { LinePublisher } from './line.publisher';

describePublisherContract(
  'LinePublisher',
  () => new LinePublisher(),
  JSON.stringify({ channelAccessToken: 'tok' }),
);
