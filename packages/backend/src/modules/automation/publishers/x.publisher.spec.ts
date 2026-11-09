import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { XPublisher } from './x.publisher';

describePublisherContract(
  'XPublisher',
  () => new XPublisher(),
  JSON.stringify({
    consumerKey: 'a',
    consumerSecret: 'b',
    accessToken: 'c',
    accessTokenSecret: 'd',
  }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { status: 201, body: '{"data":{"id":"1445880548472328192","text":"oferta"}}' },
  },
);
describe('XPublisher (credencial incompleta)', () => {
  const full = { consumerKey: 'a', consumerSecret: 'b', accessToken: 'c', accessTokenSecret: 'd' };

  it.each([
    ['objeto vazio', {}],
    ['sem accessTokenSecret', { ...full, accessTokenSecret: undefined }],
    ['campo não-string', { ...full, consumerKey: 123 }],
  ])('%s: falha permanente sem lançar e sem chamar fetch', async (_name, cred) => {
    const fetchSpy = jest.spyOn(global, 'fetch');

    const result = await new XPublisher().publish(JSON.stringify(cred), { message: 'oferta' });

    expect(result).toMatchObject({ success: false });
    expect(result.retryable).not.toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
