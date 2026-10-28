import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { InstagramPublisher } from './instagram.publisher';

describePublisherContract(
  'InstagramPublisher',
  () => new InstagramPublisher(),
  JSON.stringify({ igUserId: '1', accessToken: 'tok' }),
  { message: 'oferta', imageUrl: 'https://img.example/a.png' },
  { nonJson200Succeeds: false },
);
