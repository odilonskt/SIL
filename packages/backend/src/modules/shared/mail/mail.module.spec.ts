import { ConfigService } from '@nestjs/config';
import { EmailProvider } from './interfaces/email-provider.interface';
import { EmailProviderRegistry } from './email-provider.registry';
import { EMAIL_PROVIDER_CLASSES } from './mail.module';

const fakeConfig = { get: () => undefined } as unknown as ConfigService;

/** As classes de `EMAIL_PROVIDER_CLASSES` hoje só pedem `ConfigService`; se uma nova depender
 * de outra coisa, este helper (e o teste) deixam de compilar — aviso cedo, não silencioso. */
function instantiate(ProviderClass: (typeof EMAIL_PROVIDER_CLASSES)[number]): EmailProvider {
  return new ProviderClass(fakeConfig);
}

describe('MailModule — wiring (sanity check, sem bootar Nest/Redis de verdade)', () => {
  it('EMAIL_PROVIDER_CLASSES declara exatamente um provider por nome, sem duplicar', () => {
    const seen = new Map<string, string>();

    for (const ProviderClass of EMAIL_PROVIDER_CLASSES) {
      const instance = instantiate(ProviderClass);
      expect(instance.name).toBeTruthy();

      const owner = seen.get(instance.name);
      expect(owner).toBeUndefined();
      seen.set(instance.name, ProviderClass.name);
    }

    expect(seen.size).toBe(EMAIL_PROVIDER_CLASSES.length);
  });

  it('todos os providers reais registram no EmailProviderRegistry sem erro', () => {
    const instances = EMAIL_PROVIDER_CLASSES.map(instantiate);
    const registry = new EmailProviderRegistry(instances);

    expect(() => registry.onModuleInit()).not.toThrow();
  });

  it('hoje existe exatamente o provider "smtp" (ponto de extensão da issue #161 ainda vazio)', () => {
    expect(EMAIL_PROVIDER_CLASSES.length).toBe(1);
    expect(instantiate(EMAIL_PROVIDER_CLASSES[0]).name).toBe('smtp');
  });
});
