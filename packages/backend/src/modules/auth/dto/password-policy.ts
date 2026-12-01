/**
 * Política de senha (#40): 10 a 128 caracteres. O teto existe porque o hash (argon2id) custa CPU e memória
 * proporcionais à entrada: sem ele, uma senha de megabytes vira ataque de negação de serviço no login e no cadastro.
 * O login só aplica o teto: contas antigas com senha curta continuam entrando, e a troca é quem exige o mínimo.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
