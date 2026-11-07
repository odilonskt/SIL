import { describePublisherContract } from '../../../__mocks__/publisher-contract';
import { PostizPublisher } from './postiz.publisher';

describePublisherContract(
  'PostizPublisher',
  () => new PostizPublisher(),
  JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x' }),
  undefined,
  {
    nonJson200Succeeds: false,
    unconfirmed200Succeeds: false,
    confirmation: { body: '[{"postId":"p1","integration":"i"}]' },
  },
);

describe('PostizPublisher (baseUrl inválida)', () => {
  it.each(['nao-e-url', 'localhost:3000', 'ftp://x.example'])(
    'baseUrl %j: falha permanente sem chamar fetch',
    async (baseUrl) => {
      const fetchSpy = jest.spyOn(global, 'fetch');

      const result = await new PostizPublisher().publish(
        JSON.stringify({ apiKey: 'k', integrationId: 'i', type: 'x', baseUrl }),
        { message: 'oferta' },
      );

      expect(result).toMatchObject({ success: false });
      expect(result.retryable).not.toBe(true);
      expect(fetchSpy).not.toHaveBeenCalled();
      fetchSpy.mockRestore();
    },
  );
});
