import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'crypto';

import { ConfigService } from '@nestjs/config';
import { User, UserProfile } from '../../../generated/prisma/client';
import { MailService } from '../shared/mail/mail.service';
import { sendMailBestEffort } from '../shared/mail/safe-send';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { RedisService } from '../shared/redis/redis.service';
import { AvatarStorageService } from './avatar-storage.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { TwoFactorService } from './two-factor.service';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { AllowedImageType } from './utils/image-signature.util';
import { resolveJwtExpiration } from './utils/jwt-expiration';
import { hashPassword, isLegacyHash, verifyPassword } from './utils/password.util';
import { normalizeEmail } from '../shared/mail/normalize-email';
import { hashRecipient } from '../shared/mail/pii/hash-recipient';
import { Prisma } from '../../../generated/prisma/client';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const TWO_FACTOR_PENDING_TTL = '5m';
const TWO_FACTOR_PENDING_TTL_SECONDS = 5 * 60;
const EMAIL_VERIFY_TTL = '24h';
// Reenvio do link ao tentar entrar sem verificar: no máximo um a cada 5 minutos por conta, para o login não virar
// máquina de spam na caixa de entrada de terceiros.
const EMAIL_VERIFY_RESEND_SECONDS = 5 * 60;
// Limite de erros de senha por e-mail (#40). Vale para qualquer e-mail digitado, exista ou não, para a resposta não
// revelar contas. Janela fixa: depois de 15 min sem estourar o contador, volta a zero.
// A trava principal é por e-mail + IP: quem erra a senha bloqueia só a si mesmo, e um atacante não consegue trancar a
// conta da vítima. O contador só por e-mail (chave antiga) fica como teto contra ataque distribuído, bem mais alto:
// um único IP para em LOGIN_FAILURE_LIMIT e nunca o alcança sozinho.
const LOGIN_FAILURE_LIMIT = 10;
const LOGIN_FAILURE_LIMIT_PER_EMAIL = 50;
const LOGIN_FAILURE_WINDOW_SECONDS = 15 * 60;
// Tentativas de código 2FA (#809): mesmo desenho do login por senha, para o pendingToken não virar bruteforce de TOTP
// (6 dígitos) dentro dos 5 min de vida. Trava principal por conta + IP (quem tem só a senha da vítima não a tranca);
// teto por conta, bem mais alto, contra ataque distribuído.
const TWO_FACTOR_FAILURE_LIMIT = LOGIN_FAILURE_LIMIT;
const TWO_FACTOR_FAILURE_LIMIT_PER_ACCOUNT = LOGIN_FAILURE_LIMIT_PER_EMAIL;
const TWO_FACTOR_EXPIRED_MESSAGE = 'Sessão de verificação expirada, faça login novamente';

// Resposta única do cadastro, para e-mail novo e já cadastrado (sem enumeração).
const REGISTER_MESSAGE =
  'Se o e-mail puder ser cadastrado, enviamos um link para confirmá-lo. Confira sua caixa de entrada.';
const INVALID_VERIFY_LINK = 'Link inválido ou expirado';
// Vínculo OAuth por e-mail: token de uso único, no máximo 3 e-mails por conta por hora e 5 tentativas por token em 10 min.
const OAUTH_LINK_TOKEN_TTL_MS = 30 * 60 * 1000;
const OAUTH_LINK_MAX_EMAILS_PER_HOUR = 3;
const OAUTH_LINK_ATTEMPT_LIMIT = 5;
const OAUTH_LINK_ATTEMPT_WINDOW_SECONDS = 10 * 60;
// Mesma resposta para token inexistente, adulterado, expirado ou já usado.
const INVALID_OAUTH_LINK = 'Link inválido ou expirado';

type UserWithProfile = User & { profile: UserProfile | null };

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private mailService: MailService,
    private planAccess: PlanAccessService,
    private twoFactorService: TwoFactorService,
    private avatarStorage: AvatarStorageService,
    private redis: RedisService,
  ) {}

  async login(loginDto: LoginDto, meta: RequestMeta = {}) {
    const { email, password } = loginDto;

    const emailKey = this.loginFailureKey(email);
    const ipKey = this.loginFailureKey(email, meta.ip ?? 'unknown');
    const [ipFailures, emailFailures] = await Promise.all([
      this.redis.getCounter(ipKey),
      this.redis.getCounter(emailKey),
    ]);
    if (ipFailures >= LOGIN_FAILURE_LIMIT || emailFailures >= LOGIN_FAILURE_LIMIT_PER_EMAIL) {
      throw new HttpException(
        'Muitas tentativas de login. Tente novamente em alguns minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { profile: true },
    });

    if (!user || !user.password) {
      // Gasta o mesmo tempo de um hash de verdade: sem isso, "e-mail não existe" responde mais rápido que
      // "senha errada" e a diferença enumera contas (#40).
      await verifyPassword(await this.getDummyHash(), password);
      await this.registerLoginFailure(ipKey, emailKey);
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const passwordMatch = await verifyPassword(user.password, password);
    if (!passwordMatch) {
      await this.registerLoginFailure(ipKey, emailKey);
      throw new UnauthorizedException('Credenciais inválidas');
    }
    // Só depois da senha, com a mesma resposta: não revela que a conta existe nem que foi desativada (BR-USER-004).
    this.assertAccountActive(user);
    await this.redis.deleteKeys(ipKey, emailKey);

    if (isLegacyHash(user.password)) {
      const upgradedHash = await hashPassword(password);
      await this.prisma.user.update({
        where: { id: user.id },
        data: { password: upgradedHash },
      });
    }

    // Só depois de a senha estar certa: quem erra a senha nunca sabe se a conta está verificada.
    const unverified = await this.blockUnverified(user);
    if (unverified) {
      return unverified;
    }

    if (user.twoFactorEnabled) {
      return this.issueTwoFactorChallenge(user.id);
    }

    return this.finishLogin(user, meta);
  }

  // Chave do contador de erros: e-mail (e IP, se vier) entram só como hash, para não ficar legíveis no Redis.
  // Sem IP é a chave antiga, só por e-mail.
  private loginFailureKey(email: string, ip?: string): string {
    const base = `auth:login-failures:${this.hashToken(email)}`;
    return ip === undefined ? base : `${base}:${this.hashToken(ip)}`;
  }

  private async registerLoginFailure(...keys: string[]): Promise<void> {
    await Promise.all(
      keys.map((k) => this.redis.incrementCounter(k, LOGIN_FAILURE_WINDOW_SECONDS)),
    );
  }

  private dummyHash?: Promise<string>;

  // Hash descartável para igualar o tempo do caminho "e-mail não existe". Gerado uma vez, com os mesmos parâmetros
  // do hash real (argon2id padrão), então a verificação custa o mesmo.
  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
    return this.dummyHash;
  }

  // Conta sem e-mail comprovado não abre sessão (#76). Chamado só depois da credencial validada (senha, 2FA ou
  // provedor): devolve `{ requiresEmailVerification }` e reenvia o link no máximo a cada 5 min por conta.
  private async blockUnverified(user: {
    id: string;
    email: string;
    emailVerifiedAt: Date | null;
  }): Promise<{ requiresEmailVerification: true } | null> {
    if (user.emailVerifiedAt) {
      return null;
    }
    if (await this.redis.claimOnce(`auth:verify-resend:${user.id}`, EMAIL_VERIFY_RESEND_SECONDS)) {
      void this.sendVerificationInBackground(user);
    }
    return { requiresEmailVerification: true };
  }

  private signEmailVerificationToken(user: { id: string; email: string }): string {
    return this.jwtService.sign(
      { sub: user.id, email: user.email, purpose: 'email-verify' },
      { expiresIn: EMAIL_VERIFY_TTL, secret: this.configService.get('JWT_SECRET') },
    );
  }

  // Envio sem `await` na resposta (latência não pode revelar nada) e sem e-mail no log.
  private async sendVerificationInBackground(user: { id: string; email: string }): Promise<void> {
    try {
      const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
      const token = this.signEmailVerificationToken(user);
      await this.mailService.sendEmailVerificationEmail(
        user.email,
        `${frontendUrl}/verify-email?token=${token}`,
      );
    } catch (err) {
      this.logger.error(`Falha ao enviar e-mail de verificação: ${(err as Error).message}`);
    }
  }

  private async sendAccountExistsInBackground(email: string): Promise<void> {
    try {
      const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
      await this.mailService.sendAccountExistsEmail(email, `${frontendUrl}/forgot-password`);
    } catch (err) {
      this.logger.error(`Falha ao enviar aviso de conta existente: ${(err as Error).message}`);
    }
  }

  // Ainda não emite sessão nenhuma — só um token de curta duração que só
  // serve pra provar, no passo seguinte, que a senha (ou o login social) já
  // foi conferido. Usado por `login` e por `oauthLogin` — login social não
  // pode pular o 2FA só porque entrou por um provedor em vez de senha
  // (fix-oauth-account-takeover).
  private issueTwoFactorChallenge(userId: string): { requires2FA: true; pendingToken: string } {
    const pendingToken = this.jwtService.sign(
      { sub: userId, purpose: '2fa-pending', jti: randomUUID() },
      { expiresIn: TWO_FACTOR_PENDING_TTL, secret: this.configService.get('JWT_SECRET') },
    );
    return { requires2FA: true, pendingToken };
  }

  async completeTwoFactorLogin(pendingToken: string, code: string, meta: RequestMeta = {}) {
    let payload: { sub: string; purpose: string };
    try {
      payload = this.jwtService.verify(pendingToken, {
        secret: this.configService.get('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException(TWO_FACTOR_EXPIRED_MESSAGE);
    }

    if (payload.purpose !== '2fa-pending') {
      throw new UnauthorizedException('Token de verificação inválido');
    }

    // Conta a tentativa ANTES de conferir o código (INCR atômico): uma rajada paralela não passa do limite. Chaves só
    // com hash do IP e id interno do usuário. O contador por conta (teto alto) cobre ataque distribuído.
    const ipKey = `auth:2fa-failures:${payload.sub}:${this.hashToken(meta.ip ?? 'unknown')}`;
    const accountKey = `auth:2fa-failures:${payload.sub}`;
    const [ipAttempts, accountAttempts] = await Promise.all([
      this.redis.incrementCounter(ipKey, LOGIN_FAILURE_WINDOW_SECONDS),
      this.redis.incrementCounter(accountKey, LOGIN_FAILURE_WINDOW_SECONDS),
    ]);
    if (
      ipAttempts > TWO_FACTOR_FAILURE_LIMIT ||
      accountAttempts > TWO_FACTOR_FAILURE_LIMIT_PER_ACCOUNT
    ) {
      throw new HttpException(
        'Muitas tentativas de verificação. Tente novamente em alguns minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // Uso único (#809): o mesmo pendingToken não conclui dois logins nos 5 min de validade. A reserva vem ANTES de
    // `verifyCode`, que gasta o código de backup: um token já resgatado (ou uma requisição concorrente) é recusado sem
    // consumir outro código. Código errado devolve a reserva, para um erro de digitação não obrigar a refazer o login.
    // Redis fora = falha aberta (ver `claimOnce`).
    const pendingKey = `auth:2fa-pending:${createHash('sha256').update(pendingToken).digest('hex')}`;
    if (!(await this.redis.claimOnce(pendingKey, TWO_FACTOR_PENDING_TTL_SECONDS))) {
      throw new UnauthorizedException('Sessão de verificação expirada, faça login novamente');
    }

    let isValidCode = false;
    try {
      isValidCode = await this.twoFactorService.verifyCode(payload.sub, code);
    } finally {
      if (!isValidCode) {
        await this.redis.release(pendingKey);
      }
    }
    if (!isValidCode) {
      throw new UnauthorizedException('Código de verificação inválido');
    }
    await this.redis.deleteKeys(ipKey, accountKey);

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { profile: true },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }
    this.assertAccountActive(user);

    const unverified = await this.blockUnverified(user);
    if (unverified) {
      return unverified;
    }

    return this.finishLogin(user, meta);
  }

  private assertAccountActive(user: { isActive: boolean }): void {
    if (!user.isActive) {
      throw new UnauthorizedException('Credenciais inválidas');
    }
  }

  private async finishLogin(user: UserWithProfile, meta: RequestMeta) {
    // Verifica ANTES de logar este login — senão o próprio registro que
    // estamos prestes a criar apareceria como "já visto" na consulta.
    const isNewDevice = await this.isNewDeviceOrIp(user.id, meta);

    await this.logAuthEvent('LOGIN', user.id, meta);

    if (isNewDevice) {
      await this.logAuthEvent('NEW_DEVICE_LOGIN', user.id, meta);
      try {
        await this.mailService.sendNewDeviceLoginEmail(user.email, meta);
      } catch (err) {
        // Falha no envio não pode impedir o login — só fica no log.
        this.logger.error(`Falha ao enviar e-mail de novo dispositivo: ${err}`);
      }
    }

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  async disableTwoFactor(userId: string, password: string): Promise<{ message: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { password: true },
    });

    if (user && !user.password) {
      throw new BadRequestException(
        'Sua conta entra só com login social. Crie uma senha em "Esqueci minha senha" para desativar o 2FA',
      );
    }
    if (!user?.password || !(await verifyPassword(user.password, password))) {
      throw new UnauthorizedException('Senha incorreta');
    }

    await this.twoFactorService.disable(userId);
    return { message: '2FA desativado com sucesso' };
  }

  /**
   * Cadastro com resposta única (#76): a mesma resposta para e-mail novo e já cadastrado, sem sessão. A conta nasce
   * sem plano e sem `emailVerifiedAt`; plano e acesso só depois do link enviado ao e-mail. Quem cadastra o e-mail de
   * outra pessoa não ganha nada: o link cai na caixa do dono. O hash roda nos dois caminhos para o tempo não revelar
   * se o e-mail já existe.
   */
  async register(registerDto: RegisterDto, meta: RequestMeta = {}) {
    const { email, password, name } = registerDto;

    const hashedPassword = await hashPassword(password);
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      void this.sendAccountExistsInBackground(email);
      return { message: REGISTER_MESSAGE };
    }

    let user: UserWithProfile;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          password: hashedPassword,
          name,
          role: 'USER',
          profile: {
            create: {},
          },
        },
        include: { profile: true },
      });
    } catch (err) {
      // Corrida: dois cadastros do mesmo e-mail ao mesmo tempo. O perdedor responde como "já existe", nunca 500.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        void this.sendAccountExistsInBackground(email);
        return { message: REGISTER_MESSAGE };
      }
      throw err;
    }

    await this.logAuthEvent('USER_CREATED', user.id, meta);
    await this.recordReferralSignup(user.id, registerDto.ref);
    void this.sendVerificationInBackground(user);

    return { message: REGISTER_MESSAGE };
  }

  /**
   * Confirma o e-mail pelo link (#76). Idempotente: o mesmo link de novo responde 200 sem mexer em nada. Nunca abre
   * sessão: quem clica ainda precisa entrar (e passar pelo 2FA, se tiver). O link só vale para o e-mail atual da conta.
   */
  async verifyEmail(token: string): Promise<{ message: string }> {
    let payload: { sub?: string; email?: string; purpose?: string };
    try {
      payload = this.jwtService.verify(token, { secret: this.configService.get('JWT_SECRET') });
    } catch {
      throw new BadRequestException(INVALID_VERIFY_LINK);
    }
    if (payload.purpose !== 'email-verify' || !payload.sub || !payload.email) {
      throw new BadRequestException(INVALID_VERIFY_LINK);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        subscription: { select: { id: true } },
      },
    });
    if (!user || user.email !== payload.email) {
      throw new BadRequestException(INVALID_VERIFY_LINK);
    }

    if (!user.emailVerifiedAt) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date() },
      });
    }
    if (!user.subscription) {
      await this.planAccess.assignFreePlan(user.id);
    }

    return { message: 'E-mail confirmado. Agora é só entrar.' };
  }

  // Indicação nunca quebra nem revela nada no cadastro: ref inexistente,
  // inativo ou auto-indicação são ignorados em silêncio.
  private async recordReferralSignup(userId: string, ref?: string) {
    if (!ref) {
      return;
    }
    try {
      const code = await this.prisma.referralCode.findUnique({
        where: { code: ref },
        select: { id: true, userId: true, active: true },
      });
      if (!code || !code.active || code.userId === userId) {
        return;
      }
      await this.prisma.referralSignup.create({
        data: { referredUserId: userId, referralCodeId: code.id },
      });
    } catch (error) {
      this.logger.warn(`Falha ao registrar indicação: ${(error as Error).message}`);
    }
  }

  async oauthLogin(profile: OAuthProfile, meta: RequestMeta = {}) {
    if (!profile.email) {
      throw new UnauthorizedException('Não foi possível obter o e-mail da conta do provedor');
    }
    const email = normalizeEmail(profile.email);

    const existingAccount = await this.prisma.oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
        },
      },
      select: { userId: true },
    });

    let userId = existingAccount?.userId;
    let isNewUser = false;

    if (!userId) {
      const existingUser = await this.prisma.user.findUnique({
        where: { email },
        select: { id: true, emailVerifiedAt: true, isActive: true },
      });

      if (existingUser) {
        // Vínculo imediato a conta JÁ existente só quando os dois lados provam o e-mail: o provedor afirma
        // verificação E o dono da conta local já comprovou a posse (emailVerifiedAt). Provedor sem verificação:
        // recusa genérica, sem e-mail e sem revelar se a conta existe. Provedor verificado e conta local NÃO
        // verificada (possível pré-sequestro por senha): nada é vinculado agora; um link de uso único vai ao e-mail
        // da conta e só a confirmação cria o vínculo (`confirmOAuthLink`).
        if (!profile.emailVerified) {
          throw new UnauthorizedException('Credenciais inválidas');
        }
        // Antes de vincular ou mandar o link: conta desativada não é alterada por um login recusado.
        this.assertAccountActive(existingUser);
        if (!existingUser.emailVerifiedAt) {
          await this.requestOAuthLinkConfirmation(existingUser.id, email, profile);
          return { requiresLinkConfirmation: true as const };
        }
        userId = existingUser.id;
      } else {
        userId = (
          await this.prisma.user.create({
            data: {
              email,
              name: profile.name ?? email,
              role: 'USER',
              // Só quando o PROVEDOR afirma verificação — se o Google
              // não afirmar, a conta nasce não verificada e só poderá ser vinculada a
              // outra depois de uma redefinição de senha provando o e-mail.
              emailVerifiedAt: profile.emailVerified ? new Date() : null,
              profile: { create: {} },
            },
            select: { id: true },
          })
        ).id;
        isNewUser = true;
      }

      await this.prisma.oAuthAccount.create({
        data: {
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          userId,
        },
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { profile: true },
    });
    // Antes da auditoria: conta desativada com vínculo antigo não entra como "LOGIN".
    this.assertAccountActive(user);

    if (isNewUser) {
      await this.planAccess.assignFreePlan(userId);
    }

    await this.logAuthEvent(isNewUser ? 'USER_CREATED' : 'LOGIN', userId, meta);

    return this.openOAuthSession(user);
  }

  // Fim comum do login social (direto ou após confirmar o vínculo): e-mail comprovado e 2FA antes de abrir sessão.
  private async openOAuthSession(user: UserWithProfile) {
    this.assertAccountActive(user);

    // Microsoft e Meta nunca afirmam e-mail verificado: a conta nasce sem `emailVerifiedAt` e só entra depois do link.
    const unverified = await this.blockUnverified(user);
    if (unverified) {
      return unverified;
    }

    // Login social não pode pular o segundo fator: quem conhece o e-mail de
    // uma conta e controla um login social com o mesmo e-mail (vínculo já
    // existente, ou recém-permitido acima) não pode entrar sem o 2FA que o
    // dono ativou (fix-oauth-account-takeover).
    if (user.twoFactorEnabled) {
      return this.issueTwoFactorChallenge(user.id);
    }

    const token = await this.issueSession(user);
    return {
      user: this.sanitizeUser(user),
      access_token: token,
    };
  }

  // Emite o token de vínculo e manda o link ao e-mail da conta. Nunca lança nem muda a resposta ao cliente: falha
  // e limite estourado só são logados (sem e-mail em claro), para não revelar nada a quem chama.
  private async requestOAuthLinkConfirmation(
    userId: string,
    email: string,
    profile: OAuthProfile,
  ): Promise<void> {
    try {
      const sentLastHour = await this.prisma.oAuthLinkToken.count({
        where: { userId, createdAt: { gt: new Date(Date.now() - 60 * 60 * 1000) } },
      });
      if (sentLastHour >= OAUTH_LINK_MAX_EMAILS_PER_HOUR) {
        this.logger.warn(`Limite de e-mails de vínculo OAuth atingido (user=${userId})`);
        return;
      }

      const rawToken = randomBytes(32).toString('hex');
      await this.prisma.oAuthLinkToken.create({
        data: {
          userId,
          provider: profile.provider,
          providerAccountId: profile.providerAccountId,
          tokenHash: this.hashToken(rawToken),
          expiresAt: new Date(Date.now() + OAUTH_LINK_TOKEN_TTL_MS),
        },
      });

      // A tela do front (`/auth/vincular`) lê o token da URL e chama POST /auth/oauth/confirm-link.
      const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
      await this.mailService.sendOAuthLinkConfirmationEmail(
        email,
        `${frontendUrl}/auth/vincular?token=${rawToken}`,
      );
      await this.logAuthEvent('OAUTH_LINK_REQUESTED', userId, {});
    } catch (err) {
      this.logger.error(
        `Falha ao enviar confirmação de vínculo OAuth (to=${hashRecipient(email)}): ${(err as Error).message}`,
      );
    }
  }

  /**
   * Confirma o vínculo pelo link do e-mail. A conta local nunca provou o e-mail (pode ter sido criada por um
   * pré-sequestrador com senha), então a confirmação zera a senha, derruba sessões e tokens de reset e deixa só o
   * dono do e-mail, via Google, com acesso. Falha sempre com a mesma resposta (inexistente, adulterado, expirado, usado).
   */
  async confirmOAuthLink(token: string, meta: RequestMeta = {}) {
    const tokenHash = this.hashToken(token);
    const attempts = await this.redis.incrementCounter(
      `auth:oauth-link-attempts:${tokenHash}`,
      OAUTH_LINK_ATTEMPT_WINDOW_SECONDS,
    );
    if (attempts > OAUTH_LINK_ATTEMPT_LIMIT) {
      throw new BadRequestException(INVALID_OAUTH_LINK);
    }

    const linkToken = await this.prisma.oAuthLinkToken.findUnique({
      where: { tokenHash },
      include: { user: { select: { isActive: true } } },
    });
    // Link emitido antes da desativação não zera senha nem 2FA (mesma regra do reset de senha).
    if (
      !linkToken ||
      linkToken.usedAt ||
      linkToken.expiresAt <= new Date() ||
      !linkToken.user?.isActive
    ) {
      throw new BadRequestException(INVALID_OAUTH_LINK);
    }

    try {
      await this.prisma.$transaction(async (tx) => {
        // Consome o token primeiro: dois cliques simultâneos não passam os dois.
        const claimed = await tx.oAuthLinkToken.updateMany({
          where: { id: linkToken.id, usedAt: null, expiresAt: { gt: new Date() } },
          data: { usedAt: new Date() },
        });
        if (claimed.count !== 1) {
          throw new BadRequestException(INVALID_OAUTH_LINK);
        }
        // Violação de unicidade (conta do provedor já vinculada a outro usuário) derruba a transação inteira.
        // Só o Google confirmado fica vinculado: vínculos antigos de outro provedor eram do pré-sequestrador.
        await tx.oAuthAccount.deleteMany({ where: { userId: linkToken.userId } });
        await tx.oAuthAccount.create({
          data: {
            provider: linkToken.provider,
            providerAccountId: linkToken.providerAccountId,
            userId: linkToken.userId,
          },
        });
        await tx.user.update({
          where: { id: linkToken.userId },
          data: {
            password: null,
            emailVerifiedAt: new Date(),
            twoFactorSecret: null,
            twoFactorEnabled: false,
          },
        });
        // 2FA e chaves de API configurados antes da verificação não são do dono do e-mail.
        await tx.twoFactorBackupCode.deleteMany({ where: { userId: linkToken.userId } });
        await tx.apiKey.updateMany({
          where: { userId: linkToken.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.session.deleteMany({ where: { userId: linkToken.userId } });
        await tx.passwordResetToken.deleteMany({ where: { userId: linkToken.userId } });
        await tx.oAuthLinkToken.deleteMany({
          where: { userId: linkToken.userId, id: { not: linkToken.id } },
        });
      });
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      this.logger.warn(
        `Vínculo OAuth não confirmado (user=${linkToken.userId}): ${(err as Error).message}`,
      );
      throw new BadRequestException(INVALID_OAUTH_LINK);
    }

    await this.logAuthEvent('OAUTH_LINK_CONFIRMED', linkToken.userId, meta);

    const user = await this.prisma.user.findUnique({
      where: { id: linkToken.userId },
      include: { profile: true },
    });
    if (!user) {
      throw new BadRequestException(INVALID_OAUTH_LINK);
    }
    return this.openOAuthSession(user);
  }

  async logout(res: any, currentToken?: string) {
    res.clearCookie('access_token', {
      httpOnly: true,
      secure: this.configService.get('NODE_ENV') === 'production',
      sameSite: 'strict',
    });

    if (currentToken) {
      await this.prisma.session.deleteMany({
        where: { token: this.hashToken(currentToken) },
      });
    }

    return { message: 'Logout realizado com sucesso' };
  }

  // Uma sessão só é válida se, além de a assinatura/expiração do JWT
  // baterem, existir uma linha correspondente em Session — é essa linha
  // que permite revogar um token já emitido (logout, troca de senha,
  // desativação de conta) antes da expiração natural dele.
  async isSessionActive(rawToken: string): Promise<boolean> {
    const session = await this.prisma.session.findFirst({
      where: {
        token: this.hashToken(rawToken),
        expiresAt: { gt: new Date() },
        user: { isActive: true },
      },
      select: { id: true },
    });
    return !!session;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async validateUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        _count: {
          select: {
            feedbacks: true,
            likes: true,
          },
        },
      },
    });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    return this.sanitizeUser(user);
  }

  async updateProfile(userId: string, data: UpdateProfileDto) {
    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: {
        bio: data.bio,
        phone: data.phone,
        website: data.website,
      },
      create: {
        userId,
        bio: data.bio,
        phone: data.phone,
        website: data.website,
      },
    });
    return profile;
  }

  async updateAvatar(userId: string, buffer: Buffer, type: AllowedImageType) {
    const existing = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { imageUrl: true },
    });

    const imageUrl = await this.avatarStorage.save(buffer, type);

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: { imageUrl },
      create: { userId, imageUrl },
    });

    await this.avatarStorage.delete(existing?.imageUrl);
    return profile;
  }

  async removeAvatar(userId: string) {
    const existing = await this.prisma.userProfile.findUnique({
      where: { userId },
      select: { imageUrl: true },
    });

    const profile = await this.prisma.userProfile.upsert({
      where: { userId },
      update: { imageUrl: null },
      create: { userId, imageUrl: null },
    });

    await this.avatarStorage.delete(existing?.imageUrl);
    return profile;
  }

  async forgotPassword(dto: ForgotPasswordDto, meta: RequestMeta = {}) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true, email: true, isActive: true },
    });

    // Sempre retorna a mesma mensagem genérica, exista ou não o usuário,
    // pra não permitir enumerar e-mails cadastrados. O trabalho do caminho
    // "existe" (token, e-mail, auditoria) roda sem `await`: se a resposta o
    // esperasse, a latência revelaria se a conta existe. O e-mail sai pela fila
    // `email-outbound` (com retry); falha aqui só é logada.
    if (user && user.isActive) {
      void this.issuePasswordResetInBackground(user, meta);
    }

    return {
      message: 'Se o e-mail existir em nossa base, enviaremos instruções de redefinição de senha.',
    };
  }

  private async issuePasswordResetInBackground(
    user: { id: string; email: string },
    meta: RequestMeta,
  ): Promise<void> {
    try {
      const rawToken = randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_TTL_MS);

      await this.prisma.$transaction([
        this.prisma.passwordResetToken.deleteMany({ where: { userId: user.id } }),
        this.prisma.passwordResetToken.create({
          data: { userId: user.id, tokenHash: this.hashResetToken(rawToken), expiresAt },
        }),
      ]);

      const frontendUrl = this.configService.get<string>('FRONTEND_URL') || 'http://localhost:3000';
      try {
        await this.mailService.sendPasswordResetEmail(
          user.email,
          `${frontendUrl}/reset-password?token=${rawToken}`,
        );
      } catch (err) {
        this.logger.error(`Falha ao enviar e-mail de redefinição de senha: ${err}`);
      }
      await this.logAuthEvent('PASSWORD_RESET_REQUESTED', user.id, meta);
    } catch (err) {
      this.logger.error(`Falha ao processar pedido de redefinição de senha: ${err}`);
    }
  }

  async resetPassword(dto: ResetPasswordDto, meta: RequestMeta = {}) {
    const resetToken = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: this.hashResetToken(dto.token) },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        usedAt: true,
        user: { select: { emailVerifiedAt: true, isActive: true } },
      },
    });

    if (
      !resetToken ||
      resetToken.usedAt ||
      resetToken.expiresAt < new Date() ||
      !resetToken.user?.isActive
    ) {
      throw new BadRequestException('Token inválido ou expirado');
    }

    const hashedPassword = await hashPassword(dto.password);
    // Esta é a primeira prova de posse do e-mail: o link só chegou à caixa
    // de entrada dele. Se a conta nasceu por OAuth sem verificação (ou nunca
    // teve o e-mail comprovado), quem mantinha um vínculo OAuth anterior
    // pode ter sido um atacante de pré-sequestro — apaga os vínculos na
    // mesma transação pra não deixá-lo com acesso (fix-oauth-account-takeover,
    // design.md Decisão 2).
    const wasUnverified = !resetToken.user?.emailVerifiedAt;

    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: resetToken.userId },
        data: { password: hashedPassword, emailVerifiedAt: new Date() },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: resetToken.id },
        data: { usedAt: new Date() },
      }),
      this.prisma.passwordResetToken.deleteMany({
        where: { userId: resetToken.userId, id: { not: resetToken.id } },
      }),
      this.prisma.session.deleteMany({ where: { userId: resetToken.userId } }),
      ...(wasUnverified
        ? [this.prisma.oAuthAccount.deleteMany({ where: { userId: resetToken.userId } })]
        : []),
    ]);

    await this.logAuthEvent('PASSWORD_RESET_COMPLETED', resetToken.userId, meta);

    return { message: 'Senha redefinida com sucesso.' };
  }

  private hashResetToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    meta: RequestMeta = {},
    currentToken?: string,
  ) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, password: true },
    });

    if (!user || !user.password) {
      throw new BadRequestException('Esta conta não tem senha definida (login via provedor OAuth)');
    }

    const passwordMatch = await verifyPassword(user.password, dto.currentPassword);
    if (!passwordMatch) {
      throw new UnauthorizedException('Senha atual incorreta');
    }

    const hashedPassword = await hashPassword(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password: hashedPassword },
    });
    // Derruba qualquer outra sessão ativa (ex.: um token vazado) sem
    // deslogar quem acabou de trocar a senha nesta mesma sessão.
    await this.prisma.session.deleteMany({
      where: {
        userId,
        ...(currentToken ? { token: { not: this.hashToken(currentToken) } } : {}),
      },
    });

    await this.logAuthEvent('PASSWORD_CHANGED', userId, meta);
    // A senha já foi trocada e as outras sessões já caíram: falha no aviso não pode virar 500 para
    // quem trocou a senha com sucesso (finishLogin segue a mesma regra).
    await sendMailBestEffort(this.logger, 'auth.password-changed', () =>
      this.mailService.sendPasswordChangedEmail(user.email),
    );

    return { message: 'Senha alterada com sucesso' };
  }

  private async issueSession(user: any): Promise<string> {
    // `jti` aleatório: sem ele, dois logins do mesmo usuário no mesmo segundo
    // (`iat` tem resolução de segundos) geram o mesmo JWT, e o hash colide no
    // `Session.token @unique`.
    const payload = {
      email: user.email,
      sub: user.id,
      role: user.role,
      name: user.name,
      jti: randomUUID(),
    };
    const expiration = resolveJwtExpiration(this.configService.get('JWT_EXPIRATION'));
    const token = this.jwtService.sign(payload, {
      expiresIn: expiration.value,
      secret: this.configService.get('JWT_SECRET'),
    });

    await this.prisma.session.create({
      data: {
        userId: user.id,
        token: this.hashToken(token),
        expiresAt: new Date(Date.now() + expiration.ms),
      },
    });

    return token;
  }

  private sanitizeUser(user: any) {
    const { password, twoFactorSecret, ...safeUser } = user;
    return safeUser;
  }

  private async logAuthEvent(
    action:
      | 'LOGIN'
      | 'NEW_DEVICE_LOGIN'
      | 'USER_CREATED'
      | 'PASSWORD_RESET_REQUESTED'
      | 'PASSWORD_RESET_COMPLETED'
      | 'PASSWORD_CHANGED'
      | 'OAUTH_LINK_REQUESTED'
      | 'OAUTH_LINK_CONFIRMED',
    userId: string,
    meta: RequestMeta,
  ) {
    await this.prisma.auditLog.create({
      data: {
        action,
        entity: 'User',
        entityId: userId,
        userId,
        ip: meta.ip,
        userAgent: meta.userAgent,
      },
    });
  }

  // "Novo dispositivo" aqui é heurístico (IP ou user-agent nunca vistos
  // antes pra essa conta em LOGIN/USER_CREATED) — não é fingerprinting de
  // dispositivo de verdade, só um sinal razoável pra avisar o usuário sem
  // guardar dado novo nenhum além do que já é logado em todo login.
  private async isNewDeviceOrIp(userId: string, meta: RequestMeta): Promise<boolean> {
    if (!meta.ip && !meta.userAgent) {
      return false;
    }

    const seenBefore = await this.prisma.auditLog.findFirst({
      where: {
        userId,
        action: { in: ['LOGIN', 'USER_CREATED'] },
        OR: [
          ...(meta.ip ? [{ ip: meta.ip }] : []),
          ...(meta.userAgent ? [{ userAgent: meta.userAgent }] : []),
        ],
      },
      select: { id: true },
    });

    return !seenBefore;
  }
}
