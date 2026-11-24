/**
 * Teste de fumaça do Omni Z-API contra um canal REAL (nada simulado). Usa o mesmo gateway e as mesmas regras do módulo
 * `modules/zapi`, então o que passa aqui é o que o bot faz em produção.
 *
 * Por padrão SÓ LÊ: estado do canal, número conectado e, se desconectado, o QR Code. Para mandar UMA mensagem de
 * teste a um grupo, defina `ZAPI_SMOKE_GROUP_ID` e `ZAPI_SMOKE_SEND=1` (o envio pula a guarda Redis de propósito: é
 * uma mensagem só, no grupo de teste; o Omni não permite conferir se o número é admin do grupo).
 *
 * Credenciais vêm de variáveis de ambiente, nunca de arquivo do repositório (o script não imprime nenhuma):
 *   ZAPI_SMOKE_CHANNEL_ID, ZAPI_SMOKE_SECRET_KEY    (obrigatórias; Secret Key em Segurança no painel do Omni)
 *   ZAPI_SMOKE_GROUP_ID                              (opcional; identificador do grupo no WhatsApp)
 *   ZAPI_SMOKE_SEND=1                                (opcional; envia a mensagem de teste)
 *
 * Uso, a partir de packages/backend, com as variáveis no seu .env local:
 *   node --env-file=.env node_modules/.bin/ts-node --transpile-only prisma/scripts/zapi-smoke.ts
 */
import {
  DEFAULT_SEND_POLICY,
  brazilClock,
  isQuietHour,
} from '../../src/modules/zapi/domain/send-policy';
import { isValidChannelAuth, isValidGroupId } from '../../src/modules/zapi/domain/zapi-credential';
import { ZapiResult } from '../../src/modules/zapi/domain/zapi.types';
import { ZapiHttpGateway } from '../../src/modules/zapi/infrastructure/zapi-http.gateway';

const TEST_MESSAGE = 'Teste de conexão do SIL: pode ignorar esta mensagem.';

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
    channelId: process.env.ZAPI_SMOKE_CHANNEL_ID ?? '',
    secretKey: process.env.ZAPI_SMOKE_SECRET_KEY ?? '',
  };
  const groupId = process.env.ZAPI_SMOKE_GROUP_ID;
  const send = process.env.ZAPI_SMOKE_SEND === '1';

  if (!isValidChannelAuth(auth)) {
    console.error(
      'Defina ZAPI_SMOKE_CHANNEL_ID e ZAPI_SMOKE_SECRET_KEY (formato inválido ou ausente).',
    );
    process.exit(2);
  }
  if (groupId !== undefined && !isValidGroupId(groupId)) {
    console.error('ZAPI_SMOKE_GROUP_ID inválido.');
    process.exit(2);
  }

  const gateway = new ZapiHttpGateway();

  const status = await gateway.channelStatus(auth);
  if (status.ok === false) {
    record('estado do canal', false, `falha: ${why(status)}`);
    return finish();
  }
  record('estado do canal', true, `connected=${String(status.data.connected)}`);
  record(
    'tipo do canal',
    status.data.isQrWhatsapp,
    status.data.isQrWhatsapp
      ? 'WhatsApp por QR Code (Z_API_WHATSAPP)'
      : 'não é Z_API_WHATSAPP; crie um canal WhatsApp por QR Code',
  );
  if (status.data.phone) {
    record('número do canal', true, `termina em ...${status.data.phone.slice(-4)}`);
  }

  if (!status.data.connected) {
    const qr = await gateway.pairingQr(auth);
    record(
      'QR Code de pareamento',
      qr.ok === true,
      qr.ok === true ? 'QR gerado (escaneie na tela /bots/whatsapp)' : `falha: ${why(qr)}`,
    );
    return finish();
  }

  if (send && groupId) {
    if (isQuietHour(brazilClock(new Date()).hour, DEFAULT_SEND_POLICY)) {
      record(
        'envio de teste',
        false,
        'fora do horário permitido (22h às 7h, Brasília); tente de dia',
      );
    } else {
      const sent = await gateway.sendToGroup(
        { ...auth, groupId, adminDeclaredAt: new Date().toISOString() },
        { text: TEST_MESSAGE },
      );
      record(
        'envio de teste ao grupo',
        sent.ok === true,
        sent.ok === true ? 'aceito pelo Omni (confira no grupo)' : `falha: ${why(sent)}`,
      );
    }
  } else if (send) {
    record('envio de teste', false, 'defina ZAPI_SMOKE_GROUP_ID para enviar');
  }
  return finish();
}

main().catch((error: unknown) => {
  console.error(`Erro inesperado: ${error instanceof Error ? error.name : 'desconhecido'}`);
  process.exit(1);
});
