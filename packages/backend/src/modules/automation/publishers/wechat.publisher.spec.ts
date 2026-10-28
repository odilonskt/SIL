import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { WeChatPublisher } from './wechat.publisher';

describePublisherContract(
  'WeChatPublisher',
  () => new WeChatPublisher(),
  JSON.stringify({ appId: 'a', appSecret: 's', thumbMediaId: 't' }),
  undefined,
  { nonJson200Succeeds: false },
);
