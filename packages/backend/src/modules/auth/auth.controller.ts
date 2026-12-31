import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { AuthService } from './auth.service';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { ChangePasswordDto } from './dto/change-password.dto';
import { ConfirmOAuthLinkDto } from './dto/confirm-oauth-link.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import {
  DisableTwoFactorDto,
  EnableTwoFactorDto,
  VerifyTwoFactorLoginDto,
} from './dto/two-factor.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { TwoFactorService } from './two-factor.service';
import { isLocalEnv } from '../../config/node-env';
import { openToken, sealToken } from './utils/cookie-token-crypto';
import { detectImageType } from './utils/image-signature.util';
import { resolveJwtExpiration } from './utils/jwt-expiration';

const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;

// O callback OAuth é um redirect de navegador: não dá pra devolver JSON nem
// pôr o pendingToken do 2FA na URL (vazaria em histórico/logs). Ele viaja
// num cookie httpOnly de curta duração, só pro endpoint que o consome
// (fix-oauth-account-takeover, design.md Decisão 4).
const TWO_FACTOR_PENDING_COOKIE = 'oauth_2fa_pending';
const TWO_FACTOR_PENDING_COOKIE_PATH = '/api/v1/auth/2fa/login';
const TWO_FACTOR_PENDING_COOKIE_TTL_MS = 5 * 60 * 1000;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly twoFactorService: TwoFactorService,
  ) {}

  // 202 e a mesma mensagem para e-mail novo e já cadastrado, sem cookie: a conta só abre sessão depois do link
  // enviado ao e-mail (#76).
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  async register(
    @Body() registerDto: RegisterDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.register(registerDto, { ip, userAgent });
  }

  @Public()
  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  async verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto.token);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() loginDto: LoginDto,
    @Res() res: Response,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authService.login(loginDto, { ip, userAgent });

    if ('requires2FA' in result || 'requiresEmailVerification' in result) {
      return res.json(result);
    }

    this.setAuthCookie(res, result.access_token);
    return res.json({
      message: 'Login realizado com sucesso',
      user: result.user,
    });
  }

  // Confirma o vínculo de um login social pelo link enviado ao e-mail (token de uso único). Rota pública; mantém os dois
  // throttlers globais e aperta o `default` por IP; o limite por token fica no serviço.
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('oauth/confirm-link')
  @HttpCode(HttpStatus.OK)
  async confirmOAuthLink(
    @Body() dto: ConfirmOAuthLinkDto,
    @Res() res: Response,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authService.confirmOAuthLink(dto.token, { ip, userAgent });

    if ('requires2FA' in result) {
      // Mesmo contrato do callback OAuth: o pendingToken só viaja no cookie httpOnly, nunca no corpo.
      this.setTwoFactorPendingCookie(res, result.pendingToken);
      return res.json({ requires2FA: true });
    }
    if ('requiresEmailVerification' in result) {
      return res.json(result);
    }
    this.setAuthCookie(res, result.access_token);
    return res.json({ message: 'Login realizado com sucesso', user: result.user });
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('2fa/login')
  @HttpCode(HttpStatus.OK)
  async verifyTwoFactorLogin(
    @Body() dto: VerifyTwoFactorLoginDto,
    @Res() res: Response,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
    @Req() req: Request,
  ) {
    // O login social manda o pendingToken só por cookie (nunca na URL do
    // redirect); o login por senha continua mandando no corpo. Sem nenhum
    // dos dois, `completeTwoFactorLogin` recusa com a mesma mensagem de
    // sessão de verificação expirada.
    // O cookie vai lacrado (`sealToken`); cookie em claro (formato antigo) não abre e vira token vazio, recusado adiante.
    const pendingCookie: unknown = req.cookies?.[TWO_FACTOR_PENDING_COOKIE];
    const pendingToken =
      dto.pendingToken ??
      openToken(pendingCookie, this.configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY')) ??
      '';

    const result = await this.authService.completeTwoFactorLogin(pendingToken, dto.code, {
      ip,
      userAgent,
    });
    res.clearCookie(TWO_FACTOR_PENDING_COOKIE, { path: TWO_FACTOR_PENDING_COOKIE_PATH });
    if ('requiresEmailVerification' in result) {
      return res.json(result);
    }
    this.setAuthCookie(res, result.access_token);

    return res.json({
      message: 'Login realizado com sucesso',
      user: result.user,
    });
  }

  @Post('2fa/setup')
  @HttpCode(HttpStatus.OK)
  async setupTwoFactor(@CurrentUser() user: AuthenticatedUser) {
    return this.twoFactorService.setup(user.userId, user.email);
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  async enableTwoFactor(@CurrentUser() user: AuthenticatedUser, @Body() dto: EnableTwoFactorDto) {
    const backupCodes = await this.twoFactorService.enable(user.userId, dto.code);
    return { message: '2FA ativado com sucesso', backupCodes };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('2fa/disable')
  @HttpCode(HttpStatus.OK)
  async disableTwoFactor(@CurrentUser() user: AuthenticatedUser, @Body() dto: DisableTwoFactorDto) {
    return this.authService.disableTwoFactor(user.userId, dto.password);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(
    @Body() forgotPasswordDto: ForgotPasswordDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.forgotPassword(forgotPasswordDto, { ip, userAgent });
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(
    @Body() resetPasswordDto: ResetPasswordDto,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.resetPassword(resetPasswordDto, { ip, userAgent });
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() changePasswordDto: ChangePasswordDto,
    @Req() req: Request,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    return this.authService.changePassword(
      user.userId,
      changePasswordDto,
      { ip, userAgent },
      this.openCookie(req),
    );
  }

  @Public()
  @UseGuards(GoogleAuthGuard)
  @Get('google')
  async googleAuth() {
    // Redireciona para o consentimento do Google via GoogleAuthGuard
  }

  @Public()
  @UseGuards(GoogleAuthGuard)
  @Get('google/callback')
  async googleAuthCallback(@Req() req: Request, @Res() res: Response) {
    return this.handleOAuthCallback(req, res);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res() res: Response) {
    const result = await this.authService.logout(res, this.openCookie(req));
    return res.json(result);
  }

  @Get('me')
  async getProfile(@CurrentUser() user: any) {
    return await this.authService.validateUser(user.userId);
  }

  @Put('profile')
  async updateProfile(@CurrentUser() user: any, @Body() updateProfileDto: UpdateProfileDto) {
    return await this.authService.updateProfile(user.userId, updateProfileDto);
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('profile/avatar')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('avatar', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_AVATAR_SIZE_BYTES },
    }),
  )
  async uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('Envie uma imagem no campo "avatar"');
    }

    // Nunca confia no `mimetype` declarado pelo multipart (controlado pelo
    // cliente) — confere os magic bytes de verdade antes de salvar.
    const type = detectImageType(file.buffer);
    if (!type) {
      throw new BadRequestException('Formato de imagem inválido — envie um JPEG, PNG ou WEBP');
    }

    return this.authService.updateAvatar(user.userId, file.buffer, type);
  }

  @Delete('profile/avatar')
  @HttpCode(HttpStatus.OK)
  async removeAvatar(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.removeAvatar(user.userId);
  }

  private openCookie(req: Request) {
    return openToken(
      req.cookies?.access_token,
      this.configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY'),
    );
  }

  private setTwoFactorPendingCookie(res: Response, pendingToken: string) {
    res.cookie(
      TWO_FACTOR_PENDING_COOKIE,
      sealToken(pendingToken, this.configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY')),
      {
        httpOnly: true,
        secure: !isLocalEnv(this.configService.get<string>('NODE_ENV')),
        sameSite: 'strict',
        path: TWO_FACTOR_PENDING_COOKIE_PATH,
        maxAge: TWO_FACTOR_PENDING_COOKIE_TTL_MS,
      },
    );
  }

  private setAuthCookie(res: Response, accessToken: string) {
    // Alerta #21 (clear-text-storage): falso positivo, o valor gravado já é `sealToken` (AES-256-GCM; chave obrigatória em produção).
    res.cookie(
      'access_token',
      sealToken(accessToken, this.configService.get<string>('JWT_COOKIE_ENCRYPTION_KEY')),
      {
        httpOnly: true,
        secure: !isLocalEnv(this.configService.get<string>('NODE_ENV')),
        sameSite: 'strict',
        maxAge: resolveJwtExpiration(this.configService.get('JWT_EXPIRATION')).ms,
      },
    );
  }

  private async handleOAuthCallback(req: Request, res: Response) {
    const frontendUrl = this.configService.get('FRONTEND_URL') || 'http://localhost:3000';

    let result: Awaited<ReturnType<typeof this.authService.oauthLogin>>;
    try {
      result = await this.authService.oauthLogin(req.user as OAuthProfile, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
      });
    } catch (err) {
      // Vínculo recusado (pré-sequestro, provedor não verificado, perfil
      // sem e-mail) nunca aparece pro navegador como um 401 cru: vira um
      // redirect genérico, como qualquer outra recusa do fluxo — não revela
      // por que foi recusado (fix-oauth-account-takeover).
      if (err instanceof UnauthorizedException) {
        return res.redirect(`${frontendUrl}/login?error=oauth_unavailable`);
      }
      throw err;
    }

    if ('requires2FA' in result) {
      this.setTwoFactorPendingCookie(res, result.pendingToken);
      return res.redirect(`${frontendUrl}/login?requires2fa=1`);
    }

    if ('requiresEmailVerification' in result) {
      return res.redirect(`${frontendUrl}/login?verify=1`);
    }

    // Google verificado + conta local sem e-mail comprovado: sem sessão; o link de confirmação foi ao e-mail da conta.
    if ('requiresLinkConfirmation' in result) {
      return res.redirect(`${frontendUrl}/login?link=1`);
    }

    this.setAuthCookie(res, result.access_token);
    return res.redirect(`${frontendUrl}/dashboard`);
  }
}
