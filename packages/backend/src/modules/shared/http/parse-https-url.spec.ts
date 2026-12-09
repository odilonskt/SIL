import { BadRequestException } from '@nestjs/common';
import { parseHttpsUrl } from './parse-https-url';

describe('parseHttpsUrl', () => {
  it('aceita https, com a porta padrão escrita ou não', () => {
    expect(parseHttpsUrl(' https://shopee.com.br/p-i.1.2 ').hostname).toBe('shopee.com.br');
    expect(parseHttpsUrl('https://shopee.com.br:443/p-i.1.2').hostname).toBe('shopee.com.br');
  });

  it.each([
    ['http://shopee.com.br/p', 'https://'],
    ['ftp://shopee.com.br/p', 'https://'],
    ['javascript:alert(1)', 'https://'],
    ['https://user:pass@shopee.com.br/p', 'usuário ou senha'],
    ['https://user@shopee.com.br/p', 'usuário ou senha'],
    ['https://shopee.com.br:8443/p', 'porta'],
    ['não é url', 'inválida'],
  ])('recusa %s', (raw, fragment) => {
    expect(() => parseHttpsUrl(raw)).toThrow(BadRequestException);
    expect(() => parseHttpsUrl(raw)).toThrow(fragment);
  });
});
