import { UnauthorizedException } from '@nestjs/common';
import { ApiKeyRequest } from '../guards/api-key.guard';

// Defesa em profundidade: ApiKeyGuard sempre preenche apiKeyUserId antes do
// handler. Se por erro de configuração a rota rodar sem o guard, negar em vez
// de chamar o service com userId undefined (o Prisma ignora campos undefined
// no where, o que viraria "todos os usuários").
export function requireApiKeyUserId(request: ApiKeyRequest): string {
  const userId = request.apiKeyUserId;
  if (!userId) {
    throw new UnauthorizedException('Chave de API inválida');
  }
  return userId;
}
