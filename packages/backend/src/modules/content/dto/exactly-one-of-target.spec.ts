import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PreviewContentTemplateDto } from './preview-content-template.dto';
import { CreateChannelSignatureDto } from './create-channel-signature.dto';
import { AutoCopyDto } from './auto-copy.dto';

// Mesmas opções do ValidationPipe global (main.ts): campo sem decorador é recusado.
describe.each([
  ['PreviewContentTemplateDto', PreviewContentTemplateDto, { templateId: true }],
  ['CreateChannelSignatureDto', CreateChannelSignatureDto, { body: false }],
  ['AutoCopyDto', AutoCopyDto, { affiliateLinkId: true }],
] as const)('%s: só com `platform`', (_name, Dto, required) => {
  it('é aceito pelo ValidationPipe global', () => {
    const base = Object.fromEntries(
      Object.entries(required).map(([field, isId]) => [
        field,
        isId ? '69177134-c7b7-40f7-94be-0f867623a68d' : 'oi',
      ]),
    );
    const errors = validateSync(
      plainToInstance(Dto as new () => object, { ...base, platform: 'TELEGRAM' }),
      { whitelist: true, forbidNonWhitelisted: true },
    );
    expect(errors).toEqual([]);
  });
});

/**
 * QA regression (validar-templates-de-conteudo): the "exactly one of
 * connectionId/platform" validators (ExactlyOnePreviewChannelConstraint,
 * ExactlyOneSignatureTargetConstraint) are declared with `@Validate(...)`
 * on the SAME property that also has `@IsOptional()`. class-validator's
 * `@IsOptional()` skips *every* validator on that property, including the
 * custom one, whenever the property's own value is undefined. So the
 * "neither connectionId nor platform set" case is never rejected by these
 * DTOs — only the "both set" case is actually caught.
 *
 * Reproduced live with real v4 UUIDs (not just malformed test fixtures).
 * See the `[qa]` issue filed for this defect for downstream impact:
 * ContentTemplatesController preview resolves `platform` as `undefined`
 * (silently passes `getChannelCharLimit(undefined)` -> `undefined`, so the
 * over-limit warning silently never fires), and ChannelSignatureService
 * .create would reach Prisma with connectionId=null AND platform=null,
 * tripping the DB-level `ChannelSignature_target_check` CHECK constraint
 * as an unhandled 500 instead of a clean 400.
 */
const VALID_TEMPLATE_ID = '69177134-c7b7-40f7-94be-0f867623a68d';
const VALID_CONNECTION_ID = '0f506be1-366c-474a-a758-35e5b3c6fe38';

describe('PreviewContentTemplateDto — ExactlyOnePreviewChannel', () => {
  it('rejects both connectionId and platform set', () => {
    const errors = validateSync(
      plainToInstance(PreviewContentTemplateDto, {
        templateId: VALID_TEMPLATE_ID,
        connectionId: VALID_CONNECTION_ID,
        platform: 'TELEGRAM',
      }),
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  // FAILS today: @IsOptional() on `platform` short-circuits the custom
  // validator when `platform` itself is undefined, so "neither" passes.
  it('rejects neither connectionId nor platform set', () => {
    const errors = validateSync(
      plainToInstance(PreviewContentTemplateDto, { templateId: VALID_TEMPLATE_ID }),
    );
    expect(errors.length).toBeGreaterThan(0);
  });
});

describe('CreateChannelSignatureDto — ExactlyOneSignatureTarget', () => {
  it('rejects both connectionId and platform set', () => {
    const errors = validateSync(
      plainToInstance(CreateChannelSignatureDto, {
        body: 'oi',
        connectionId: VALID_CONNECTION_ID,
        platform: 'TELEGRAM',
      }),
    );
    expect(errors.length).toBeGreaterThan(0);
  });

  // FAILS today: same @IsOptional() short-circuit as above.
  it('rejects neither connectionId nor platform set', () => {
    const errors = validateSync(plainToInstance(CreateChannelSignatureDto, { body: 'oi' }));
    expect(errors.length).toBeGreaterThan(0);
  });
});
