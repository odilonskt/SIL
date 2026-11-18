/**
 * Teste de fumaça da Z-API contra uma instância REAL (nada simulado). Usa o mesmo gateway e as mesmas regras do módulo
 * `modules/zapi`, então o que passa aqui é o que o bot faz em produção.
 *
 * Por padrão SÓ LÊ: status, número do bot, grupos e a regra "bot admin + só admin fala". Para mandar UMA mensagem de
 * teste, defina `ZAPI_SMOKE_SEND=1` (o envio pula a guarda Redis de propósito: é uma mensagem só, no grupo de teste).
 *
 * Credenciais vêm de variáveis de ambiente, nunca de arquivo do repositório (o script não imprime nenhuma):
 *   ZAPI_SMOKE_INSTANCE_ID, ZAPI_SMOKE_TOKEN, ZAPI_SMOKE_CLIENT_TOKEN   (obrigatórias)
 *   ZAPI_SMOKE_GROUP_ID    ex.: 120363019502650977-group                 (opcional: confere o grupo)
 *   ZAPI_SMOKE_SEND=1                                                    (opcional: envia a mensagem de teste)
 *
 * Uso, a partir de packages/backend, com as variáveis no seu .env local:
 *   node --env-file=.env node_modules/.bin/ts-node --transpile-only prisma/scripts/zapi-smoke.ts
 */
import {
  describeProblems,
  findGroupProblems,
} from '../../src/modules/zapi/domain/group-eligibility';
import {
  DEFAULT_SEND_POLICY,
  brazilClock,
  isQuietHour,
} from '../../src/modules/zapi/domain/send-policy';
import { isValidGroupId, isValidInstanceAuth } from '../../src/modules/zapi/domain/zapi-credential';
import { ZapiResult } from '../../src/modules/zapi/domain/zapi.types';
import { ZapiHttpGateway } from '../../src/modules/zapi/infrastructure/zapi-http.gateway';

const TEST_MESSAGE = 'Teste de conexão do SIL: pode ignorar esta mensagem.';
const MAX_GROUPS_SHOWN = 15;

/** Motivo da falha com o status HTTP quando houver (nunca o corpo da resposta). */
const why = (result: ZapiResult<unknown>): string => {
  if (result.ok !== false) {
    return '';
  }
  return result.status === undefined ? result.reason : `${result.reason} ${result.status}`;
};

type Step = { name: string; ok: boolean; detail: string };
const steps: Step[] = [];

function record(name: string, ok: boolean, detail: string): boolean {
  steps.push({ name, ok, detail });
  console.log(`${ok ? 'OK    ' : 'FALHOU'} ${name}: ${detail}`);
  return ok;
}

function finish(): never {
  const failed = steps.filter((step) => !step.ok).length;
  console.log(`\n${steps.length - failed}/${steps.length} etapas ok`);
  process.exit(failed === 0 ? 0 : 1);
}

async function main(): Promise<void> {
  const auth = {
    instanceId: process.env.ZAPI_SMOKE_INSTANCE_ID ?? '',
    token: process.env.ZAPI_SMOKE_TOKEN ?? '',
    clientToken: process.env.ZAPI_SMOKE_CLIENT_TOKEN ?? '',
  };
  const groupId = process.env.ZAPI_SMOKE_GROUP_ID;
  const send = process.env.ZAPI_SMOKE_SEND === '1';

  if (!isValidInstanceAuth(auth)) {
    console.error(
      'Defina ZAPI_SMOKE_INSTANCE_ID, ZAPI_SMOKE_TOKEN e ZAPI_SMOKE_CLIENT_TOKEN (formato inválido ou ausente).',
    );
    process.exit(2);
  }
  if (groupId !== undefined && !isValidGroupId(groupId)) {
    console.error('ZAPI_SMOKE_GROUP_ID inválido (esperado algo como 120363019502650977-group).');
    process.exit(2);
  }

  const gateway = new ZapiHttpGateway();

  const status = await gateway.status(auth);
  if (
    !record(
      'status da instância',
      status.ok && status.data.connected,
      status.ok ? `connected=${String(status.data.connected)}` : `falha: ${why(status)}`,
    )
  ) {
    if (status.ok && !status.data.connected) {
      const qr = await gateway.pairingQr(auth);
      record(
        'QR Code de pareamento',
        qr.ok,
        qr.ok ? `tipo=${qr.data.kind} (escaneie na tela /bots/whatsapp)` : `falha: ${why(qr)}`,
      );
    }
    return finish();
  }

  const device = await gateway.device(auth);
  const botPhone = device.ok ? device.data.phone : '';
  record(
    'número do bot',
    device.ok,
    device.ok ? `termina em ...${botPhone.slice(-4)}` : `falha: ${why(device)}`,
  );

  const groups = await gateway.listGroups(auth);
  record(
    'listar grupos',
    groups.ok,
    groups.ok ? `${groups.data.length} grupo(s)` : `falha: ${why(groups)}`,
  );
  if (groups.ok) {
    groups.data
      .slice(0, MAX_GROUPS_SHOWN)
      .forEach((group) => console.log(`         - ${group.name || '(sem nome)'}  ${group.phone}`));
  }

  if (!groupId || !device.ok) {
    return finish();
  }

  const metadata = await gateway.groupMetadata(auth, groupId);
  if (
    !record(
      'metadados do grupo',
      metadata.ok,
      metadata.ok
        ? `"${metadata.data.subject}", adminOnlyMessage=${String(metadata.data.adminOnlyMessage)}`
        : `falha: ${why(metadata)}`,
    ) ||
    !metadata.ok
  ) {
    return finish();
  }

  const problems = findGroupProblems(metadata.data, botPhone);
  record(
    'regra do grupo (bot admin + só admin fala)',
    problems.length === 0,
    problems.length === 0
      ? 'aprovado'
      : describeProblems(problems)
          .map((p) => p.message)
          .join('; '),
  );

  if (send && problems.length === 0) {
    if (isQuietHour(brazilClock(new Date()).hour, DEFAULT_SEND_POLICY)) {
      record(
        'envio de teste',
        false,
        'fora do horário permitido (22h às 7h, Brasília); tente de dia',
      );
    } else {
      const sent = await gateway.sendToGroup(
        { ...auth, groupId, botPhone },
        { text: TEST_MESSAGE, delayMessageSeconds: 3, delayTypingSeconds: 2 },
      );
      record(
        'envio de teste',
        sent.ok,
        sent.ok ? 'mensagem aceita pela Z-API (confira no grupo)' : `falha: ${why(sent)}`,
      );
    }
  } else if (send) {
    record('envio de teste', false, 'não enviado: o grupo não passou na regra');
  }
  return finish();
}

main().catch((error: unknown) => {
  console.error(`Erro inesperado: ${error instanceof Error ? error.name : 'desconhecido'}`);
  process.exit(1);
});
