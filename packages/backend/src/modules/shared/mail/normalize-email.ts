// E-mail é único sem diferença de caixa (#76): toda entrada que busca ou grava User.email passa por aqui.
export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

// Para @Transform: só mexe em string; o resto o @IsEmail recusa.
export const normalizeEmailTransform = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? normalizeEmail(value) : value;
