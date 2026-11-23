import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ActivateBotTemplateDto, CreateBotTemplateDto } from './bot-template.dto';

const base = {
  name: 'Ofertas',
  description: 'd',
  body: 'Oferta {link}',
  categoryIds: ['6f1c1c6e-1b1a-4c3a-9b7a-1a2b3c4d5e6f'],
  platforms: ['TELEGRAM'],
  minTier: 'FREE',
  intervalMinutes: 5,
};

describe('DTOs de bots prontos', () => {
  it('modelo aceita intervalo de 5 e recusa 4', async () => {
    expect(await validate(plainToInstance(CreateBotTemplateDto, base))).toHaveLength(0);
    const errors = await validate(
      plainToInstance(CreateBotTemplateDto, { ...base, intervalMinutes: 4 }),
    );
    expect(errors.map((e) => e.property)).toEqual(['intervalMinutes']);
  });

  it('ativação exige connectionId UUID e intervalo >= 5', async () => {
    const errors = await validate(
      plainToInstance(ActivateBotTemplateDto, { connectionId: 'x', intervalMinutes: 1 }),
    );
    expect(errors.map((e) => e.property).sort()).toEqual(['connectionId', 'intervalMinutes']);
  });
});
