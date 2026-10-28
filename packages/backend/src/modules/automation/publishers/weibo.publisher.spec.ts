import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WeiboPublisher } from './weibo.publisher';

describePublisherContract(
  'WeiboPublisher',
  () => new WeiboPublisher(),
  JSON.stringify({ accessToken: 'tok' }),
);
