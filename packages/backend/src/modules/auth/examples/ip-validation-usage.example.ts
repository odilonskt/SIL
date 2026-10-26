/**
 * EXEMPLO: Como usar IP Validation em Login e Pagamento
 *
 * Este arquivo mostra como integrar validação de IP na sua aplicação
 * Copie os padrões para seus controllers/services
 */

// ============================================================================
// 1. USAR NO LOGIN (auth.controller.ts)
// ============================================================================

/**
 * @Post('login')
 * async login(@Body() dto: LoginDto, @Req() req: Request) {
 *   const ipAddress = this.extractIp(req);
 *   const userAgent = req.get('user-agent');
 *
 *   // VALIDAÇÃO 1: Verificar se IP é suspeito
 *   const ipCheck = await this.ipSecurityService.checkLoginAllowed(
 *     dto.email,
 *     ipAddress,
 *     userAgent
 *   );
 *
 *   if (!ipCheck.allowed) {
 *     // Registrar tentativa falhada
 *     await this.ipSecurityService.validateAndLogLogin(
 *       dto.email,
 *       ipAddress,
 *       userAgent,
 *       false,
 *       ipCheck.reason
 *     );
 *
 *     throw new ForbiddenException(
 *       'Muitas tentativas de login falhadas deste IP. Tente novamente em 15 minutos.'
 *     );
 *   }
 *
 *   try {
 *     // VALIDAÇÃO 2: Autenticar usuário
 *     const user = await this.authService.validateCredentials(dto);
 *
 *     if (!user) {
 *       // Registrar tentativa falhada
 *       await this.ipSecurityService.validateAndLogLogin(
 *         dto.email,
 *         ipAddress,
 *         userAgent,
 *         false,
 *         'invalid_password'
 *       );
 *
 *       throw new UnauthorizedException('Email ou senha inválidos');
 *     }
 *
 *     // VALIDAÇÃO 3: Validar por IP (nova localização, viagem impossível)
 *     const ipValidation = await IpValidationGuard.validateLogin(
 *       this.prisma,
 *       user.id,
 *       ipAddress,
 *       userAgent
 *     );
 *
 *     // Se exigir challenge (novo IP), solicitar 2FA ou confirmação de email
 *     if (ipValidation.requiresChallenge) {
 *       // Enviar email: "Novo login de São Paulo em 15 de setembro"
 *       await this.notificationService.sendNewIpAlert(user.email, {
 *         ipAddress,
 *         timestamp: new Date(),
 *       });
 *
 *       // Ou retornar token temporário que exige 2FA
 *       return {
 *         requiresChallenge: true,
 *         challengeType: '2fa',
 *         message: 'Confirmação necessária - verifique seu email ou autenticador',
 *       };
 *     }
 *
 *     // Registrar tentativa bem-sucedida
 *     await this.ipSecurityService.validateAndLogLogin(
 *       dto.email,
 *       ipAddress,
 *       userAgent,
 *       true
 *     );
 *
 *     // Gerar JWT token
 *     const token = this.jwtService.sign({
 *       userId: user.id,
 *       email: user.email,
 *       ipAddress, // Incluir IP no token para validação posterior
 *     });
 *
 *     return { token, user };
 *   } catch (error) {
 *     throw error;
 *   }
 * }
 */

// ============================================================================
// 2. USAR EM PAGAMENTO (payments.controller.ts)
// ============================================================================

/**
 * @Post('subscribe/:planId')
 * async subscribe(
 *   @CurrentUser() user: AuthenticatedUser,
 *   @Param('planId') planId: string,
 *   @Body() dto: SubscriptionDto,
 *   @Req() req: Request
 * ) {
 *   const ipAddress = this.extractIp(req);
 *
 *   // Obter valor do plano
 *   const plan = await this.plansService.findById(planId);
 *   if (!plan) {
 *     throw new NotFoundException('Plano não encontrado');
 *   }
 *
 *   // VALIDAÇÃO 1: Verificar risco do pagamento
 *   const ipValidation = await this.ipSecurityService.validatePayment(
 *     user.userId,
 *     ipAddress,
 *     plan.price
 *   );
 *
 *   // Se alto risco, rejeitar ou exigir verificação extra
 *   if (!ipValidation.allowed && ipValidation.riskLevel === 'high') {
 *     // Log para análise de fraude
 *     console.warn(`[FRAUD ALERT] High-risk payment attempt:`, {
 *       userId: user.userId,
 *       ipAddress,
 *       amount: plan.price,
 *       reasons: ipValidation.message,
 *     });
 *
 *     throw new ForbiddenException(
 *       'Esta transação foi bloqueada por motivos de segurança. Contate suporte.'
 *     );
 *   }
 *
 *   // Se risco médio, exigir verificação via SMS/Email
 *   if (ipValidation.requiresVerification) {
 *     // Enviar OTP via SMS
 *     const otp = this.generateOtp();
 *     await this.smsService.send(user.phoneNumber, `Seu código: ${otp}`);
 *
 *     // Salvar OTP temporariamente
 *     await this.cache.set(`otp:${user.userId}`, otp, 600); // 10 min
 *
 *     return {
 *       requiresVerification: true,
 *       verificationMethod: 'sms',
 *       message: 'Enviamos um código de segurança. Digite para confirmar.',
 *     };
 *   }
 *
 *   // VALIDAÇÃO 2: Processar pagamento
 *   try {
 *     const payment = await this.stripeService.createPaymentIntent({
 *       customerId: user.userId,
 *       amount: plan.price,
 *       currency: 'brl',
 *     });
 *
 *     // VALIDAÇÃO 3: Pós-pagamento - registrar sucesso
 *     await this.ipSecurityService.validateAndLogLogin(
 *       user.email,
 *       ipAddress,
 *       req.get('user-agent'),
 *       true,
 *       'payment_successful'
 *     );
 *
 *     return { clientSecret: payment.client_secret };
 *   } catch (error) {
 *     // Registrar falha
 *     await this.ipSecurityService.validateAndLogLogin(
 *       user.email,
 *       ipAddress,
 *       req.get('user-agent'),
 *       false,
 *       `payment_error: ${error.message}`
 *     );
 *
 *     throw error;
 *   }
 * }
 */

// ============================================================================
// 3. ENDPOINTS PARA USUÁRIO GERENCIAR IPS (user.controller.ts)
// ============================================================================

/**
 * @Get('security/ips')
 * async getMyIps(@CurrentUser() user: AuthenticatedUser) {
 *   const sessions = await this.ipSecurityService.getUserIpHistory(user.userId);
 *
 *   return sessions.map(session => ({
 *     ipAddress: session.ipAddress.slice(0, -2) + '**', // Ocultar último octeto
 *     device: parseUserAgent(session.userAgent),
 *     lastSeen: session.lastSeenAt,
 *     isAnomalous: session.isAnomalous,
 *     requestCount: session.requestCount,
 *   }));
 * }
 */

/**
 * @Post('security/ips/:ipAddress/trust')
 * async trustIp(
 *   @CurrentUser() user: AuthenticatedUser,
 *   @Param('ipAddress') ipAddress: string
 * ) {
 *   // Validar que o usuário realmente confia nesse IP
 *   // (ex: enviando código de confirmação por email primeiro)
 *
 *   await this.ipSecurityService.trustIp(user.userId, ipAddress);
 *
 *   await this.auditLogService.log({
 *     userId: user.userId,
 *     action: 'TRUSTED_IP',
 *     metadata: { ipAddress },
 *   });
 *
 *   return { message: 'IP marcado como confiável' };
 * }
 */

/**
 * @Post('security/ips/:ipAddress/revoke')
 * async revokeIp(
 *   @CurrentUser() user: AuthenticatedUser,
 *   @Param('ipAddress') ipAddress: string
 * ) {
 *   // Revogar IP (suspeita de roubo de conta)
 *   await this.ipSecurityService.revokeIp(user.userId, ipAddress);
 *
 *   // Logout todas as sessões desse IP
 *   await this.sessionService.logoutByIp(user.userId, ipAddress);
 *
 *   // Notificar usuário
 *   await this.emailService.send(user.email, {
 *     subject: 'Sessão removida por razões de segurança',
 *     template: 'ip_revoked',
 *     data: { ipAddress },
 *   });
 *
 *   await this.auditLogService.log({
 *     userId: user.userId,
 *     action: 'REVOKED_IP',
 *     metadata: { ipAddress },
 *   });
 *
 *   return { message: 'IP revogado. Você foi desconectado de todas as sessões.' };
 * }
 */

// ============================================================================
// 4. HELPERS
// ============================================================================

export function parseUserAgent(ua?: string): string {
  if (!ua) return 'Desconhecido';

  if (ua.includes('Chrome')) return 'Chrome';
  if (ua.includes('Safari')) return 'Safari';
  if (ua.includes('Firefox')) return 'Firefox';
  if (ua.includes('Mobile')) return 'Celular';

  return 'Outro';
}

export function generateOtp(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ============================================================================
// 5. NOTIFICAÇÕES AUTOMÁTICAS
// ============================================================================

/**
 * Quando um novo IP é detectado, enviar email automático:
 *
 * Template: "Novo login detectado"
 * Conteúdo:
 * - IP: 203.0.113.42 (São Paulo, Brasil)
 * - Dispositivo: Chrome no Windows
 * - Horário: 15:30 de hoje
 * - "Foi você? [Sim] [Não, revogar acesso]"
 *
 * Se o usuário clicar em "Não":
 * - IP é imediatamente revogado
 * - Todas as sessões desse IP são encerradas
 * - Recomendação para trocar senha
 */

export {};
