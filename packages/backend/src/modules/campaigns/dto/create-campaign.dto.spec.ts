import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCampaignDto, UpdateCampaignDto } from './create-campaign.dto';

const VALID_CREATE = {
  name: 'Ofertas',
  templateId: '3f1c2a4e-1b2c-4d3e-8f9a-0b1c2d3e4f5a',
  connectionId: '4f1c2a4e-1b2c-4d3e-8f9a-0b1c2d3e4f5a',
  intervalMinutes: 60,
  productIds: ['5f1c2a4e-1b2c-4d3e-8f9a-0b1c2d3e4f5a'],
};

const cooldownErrors = async (
  cls: typeof CreateCampaignDto | typeof UpdateCampaignDto,
  body: object,
) =>
  (await validate(plainToInstance(cls, body))).filter((e) => e.property === 'repeatCooldownHours');

describe('repeatCooldownHours (#125)', () => {
  it.each([0, 721, 1.5, '24'])('recusa %p no create e no update', async (value) => {
    expect(
      await cooldownErrors(CreateCampaignDto, { ...VALID_CREATE, repeatCooldownHours: value }),
    ).toHaveLength(1);
    expect(await cooldownErrors(UpdateCampaignDto, { repeatCooldownHours: value })).toHaveLength(1);
  });

  it.each([1, 24, 720])('aceita %p', async (value) => {
    expect(
      await cooldownErrors(CreateCampaignDto, { ...VALID_CREATE, repeatCooldownHours: value }),
    ).toHaveLength(0);
    expect(await cooldownErrors(UpdateCampaignDto, { repeatCooldownHours: value })).toHaveLength(0);
  });

  it('ausente fica undefined: o banco aplica o padrão de 24', async () => {
    const dto = plainToInstance(CreateCampaignDto, VALID_CREATE);
    expect(await cooldownErrors(CreateCampaignDto, VALID_CREATE)).toHaveLength(0);
    expect(dto.repeatCooldownHours).toBeUndefined();
  });
});
