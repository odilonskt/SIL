import { isGuildAdmin, MANAGE_GUILD_PERMISSION_BITS } from './guild-admin.policy';

describe('isGuildAdmin', () => {
  it.each([
    ['Administrador (bit 3)', '8'],
    ['Gerenciar Servidor (bit 5)', '32'],
    ['os dois bits', '40'],
    ['bitfield de 64 bits com Administrador (acima de 2^53)', '9223372036854775816'],
    ['Administrador entre várias outras permissões', '2251799813685256'],
  ])('%s é admin', (_label, permissions) => {
    expect(isGuildAdmin(permissions)).toBe(true);
  });

  it.each([
    ['sem nenhuma permissão', '0'],
    ['só enviar mensagens e ver canal (bits 10 e 11)', '3072'],
    ['Gerenciar Webhooks (bit 29) não basta', '536870912'],
    ['ausente', undefined],
    ['vazio', ''],
    ['não numérico', 'abc'],
    ['negativo (complemento de dois teria todos os bits)', '-1'],
    ['com sinal positivo', '+8'],
    ['decimal', '8.5'],
    ['hexadecimal', '0x8'],
    ['com espaços', ' 8 '],
  ])('%s não é admin', (_label, permissions) => {
    expect(isGuildAdmin(permissions)).toBe(false);
  });

  it('o valor registrado em default_member_permissions é o de Gerenciar Servidor', () => {
    expect(MANAGE_GUILD_PERMISSION_BITS).toBe('32');
  });
});
