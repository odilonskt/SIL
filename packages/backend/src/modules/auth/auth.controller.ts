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
import { FacebookAuthGuard } from './guards/facebook-auth.guard';
import { GoogleAuthGuard } from './guards/google-auth.guard';
import { MicrosoftAuthGuard } from './guards/microsoft-auth.guard';
import { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { OAuthProfile } from './strategies/oauth-profile.interface';
import { TwoFactorService } from './two-factor.service';
import { detectImageType } from './utils/image-signature.util';
import { resolveJwtExpiration } from './utils/jwt-expiration';

const MAX_AVATAR_SIZE_BYTES = 5 * 1024 * 1024;

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
    private readonly twoFactorService: TwoFactorService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('register')
  async register(
    @Body() registerDto: RegisterDto,
    @Res() res: Response,
    @Ip() ip: string,
    @Headers('user-agent') userAgent: string,
  ) {
    const result = await this.authService.register(registerDto, {
      ip,
      userAgent,
    });
    this.setAuthCookie(res, result.access_token);

    return res.status(HttpStatus.CREATED).json({
      message: 'Usuário registrado com sucesso',
      user: result.user,
    });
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

    if ('requires2FA' in result) {
      return res.json(result);
    }

    this.setAuthCookie(res, result.access_token);
    return res.json({
      message: 'Login realizado com sucesso',
      user: result.user,
    });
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
  ) {
    const result = await this.authService.completeTwoFactorLogin(dto.pendingToken, dto.code, {
      ip,
      userAgent,
    });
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

  @Post('2fa/enable')
  @HttpCode(HttpStatus.OK)
  async enableTwoFactor(@CurrentUser() user: AuthenticatedUser, @Body() dto: EnableTwoFactorDto) {
    const backupCodes = await this.twoFactorService.enable(user.userId, dto.code);
    return { message: '2FA ativado com sucesso', backupCodes };
  }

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
      req.cookies?.access_token,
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

  @Public()
  @UseGuards(MicrosoftAuthGuard)
  @Get('microsoft')
  async microsoftAuth() {
    // Redireciona para o consentimento da Microsoft via MicrosoftAuthGuard
  }

  @Public()
  @UseGuards(MicrosoftAuthGuard)
  @Get('microsoft/callback')
  async microsoftAuthCallback(@Req() req: Request, @Res() res: Response) {
    return this.handleOAuthCallback(req, res);
  }

  @Public()
  @UseGuards(FacebookAuthGuard)
  @Get('meta')
  async metaAuth() {
    // Redireciona para o consentimento da Meta via FacebookAuthGuard
  }

  @Public()
  @UseGuards(FacebookAuthGuard)
  @Get('meta/callback')
  async metaAuthCallback(@Req() req: Request, @Res() res: Response) {
    return this.handleOAuthCallback(req, res);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Req() req: Request, @Res() res: Response) {
    const result = await this.authService.logout(res, req.cookies?.access_token);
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

  private setAuthCookie(res: Response, accessToken: string) {
    res.cookie('access_token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: resolveJwtExpiration(this.configService.get('JWT_EXPIRATION')).ms,
    });
  }

  private async handleOAuthCallback(req: Request, res: Response) {
    const result = await this.authService.oauthLogin(req.user as OAuthProfile, {
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setAuthCookie(res, result.access_token);

    const frontendUrl = this.configService.get('FRONTEND_URL') || 'http://localhost:3000';
    return res.redirect(`${frontendUrl}/dashboard`);
  }
}
