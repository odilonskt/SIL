import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WeiboPublisher } from './weibo.publisher';

describePublisherContract(
  'WeiboPublisher',
  () => new WeiboPublisher(),
  JSON.stringify({ accessToken: 'tok' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '{"idstr":"4297000000000000","text":"oferta"}' },
  },
);
