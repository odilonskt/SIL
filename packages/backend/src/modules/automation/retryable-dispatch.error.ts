/** Lançado depois de gravar o resultado do dispatch, para o BullMQ retentar os alvos pendentes. */
export class RetryableDispatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableDispatchError';
  }
}
