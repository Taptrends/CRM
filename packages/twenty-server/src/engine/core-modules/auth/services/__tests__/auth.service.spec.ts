import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { type Request } from 'express';

import { type ApplicationRegistrationEntity } from 'src/engine/core-modules/application/application-registration/application-registration.entity';
import { ApplicationRegistrationService } from 'src/engine/core-modules/application/application-registration/application-registration.service';
import { OAuthDiscoveryController } from 'src/engine/core-modules/application/application-oauth/controllers/oauth-discovery.controller';
import { AppTokenEntity } from 'src/engine/core-modules/app-token/app-token.entity';
import { type AuthorizeAppInput } from 'src/engine/core-modules/auth/dto/authorize-app.input';
import { AuthSsoService } from 'src/engine/core-modules/auth/services/auth-sso.service';
import { AuthService } from 'src/engine/core-modules/auth/services/auth.service';
import { CreateSSOConnectedAccountService } from 'src/engine/core-modules/auth/services/create-sso-connected-account.service';
import { SignInUpService } from 'src/engine/core-modules/auth/services/sign-in-up.service';
import { AccessTokenService } from 'src/engine/core-modules/auth/token/services/access-token.service';
import { LoginTokenService } from 'src/engine/core-modules/auth/token/services/login-token.service';
import { RefreshTokenService } from 'src/engine/core-modules/auth/token/services/refresh-token.service';
import { SSOExchangeTokenService } from 'src/engine/core-modules/auth/token/services/sso-exchange-token.service';
import { type AuthContextUser } from 'src/engine/core-modules/auth/types/auth-context.type';
import { DomainServerConfigService } from 'src/engine/core-modules/domain/domain-server-config/services/domain-server-config.service';
import { WorkspaceDomainsService } from 'src/engine/core-modules/domain/workspace-domains/services/workspace-domains.service';
import { EmailService } from 'src/engine/core-modules/email/email.service';
import { EventLogEmitterService } from 'src/engine/core-modules/event-logs/emit/event-log-emitter.service';
import { FeatureFlagService } from 'src/engine/core-modules/feature-flag/services/feature-flag.service';
import { GuardRedirectService } from 'src/engine/core-modules/guard-redirect/services/guard-redirect.service';
import { I18nService } from 'src/engine/core-modules/i18n/i18n.service';
import { TwentyConfigService } from 'src/engine/core-modules/twenty-config/twenty-config.service';
import { UserSessionService } from 'src/engine/core-modules/user-session/services/user-session.service';
import { UserWorkspaceService } from 'src/engine/core-modules/user-workspace/user-workspace.service';
import { UserService } from 'src/engine/core-modules/user/services/user.service';
import { UserEntity } from 'src/engine/core-modules/user/user.entity';
import { WorkspaceInvitationService } from 'src/engine/core-modules/workspace-invitation/services/workspace-invitation.service';
import { WorkspaceEntity } from 'src/engine/core-modules/workspace/workspace.entity';
import { PermissionsService } from 'src/engine/metadata-modules/permissions/permissions.service';

const buildMockRequest = (host: string, protocol = 'https'): Request =>
  ({
    protocol,
    get: (header: string) =>
      header.toLowerCase() === 'host' ? host : undefined,
  }) as unknown as Request;

describe('AuthService.generateAuthorizationCode', () => {
  let authService: AuthService;
  let applicationRegistrationService: {
    findOneByClientId: jest.Mock;
  };

  const mockRegistration = {
    oAuthClientId: 'client-123',
    oAuthClientSecretHash: 'hashed-secret',
    oAuthRedirectUris: ['http://localhost:3000/callback'],
    oAuthScopes: ['read'],
  } as ApplicationRegistrationEntity;

  const authorizeAppInput: AuthorizeAppInput = {
    clientId: 'client-123',
    redirectUrl: 'http://localhost:3000/callback',
    state: 'state-xyz',
  };

  const user = { id: 'user-1' } as AuthContextUser;
  const workspace = { id: 'workspace-1' } as WorkspaceEntity;

  beforeEach(async () => {
    applicationRegistrationService = {
      findOneByClientId: jest.fn().mockResolvedValue(mockRegistration),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: AccessTokenService, useValue: {} },
        { provide: SSOExchangeTokenService, useValue: {} },
        { provide: WorkspaceDomainsService, useValue: {} },
        { provide: DomainServerConfigService, useValue: {} },
        { provide: RefreshTokenService, useValue: {} },
        { provide: LoginTokenService, useValue: {} },
        { provide: GuardRedirectService, useValue: {} },
        { provide: UserWorkspaceService, useValue: {} },
        { provide: WorkspaceInvitationService, useValue: {} },
        { provide: AuthSsoService, useValue: {} },
        { provide: UserService, useValue: {} },
        { provide: SignInUpService, useValue: {} },
        { provide: PermissionsService, useValue: {} },
        { provide: getRepositoryToken(WorkspaceEntity), useValue: {} },
        { provide: getRepositoryToken(UserEntity), useValue: {} },
        { provide: TwentyConfigService, useValue: {} },
        { provide: EmailService, useValue: {} },
        {
          provide: getRepositoryToken(AppTokenEntity),
          useValue: {
            create: jest.fn((data) => data),
            save: jest.fn().mockResolvedValue(undefined),
          },
        },
        { provide: I18nService, useValue: {} },
        {
          provide: EventLogEmitterService,
          useValue: { createContext: jest.fn() },
        },
        {
          provide: ApplicationRegistrationService,
          useValue: applicationRegistrationService,
        },
        { provide: FeatureFlagService, useValue: {} },
        { provide: CreateSSOConnectedAccountService, useValue: {} },
        { provide: UserSessionService, useValue: {} },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  it('includes an `iss` parameter matching the request base URL, alongside the existing `code` and `state`', async () => {
    const request = buildMockRequest('app.example.com');

    const result = await authService.generateAuthorizationCode(
      authorizeAppInput,
      user,
      workspace,
      request,
    );

    const redirectUrl = new URL(result.redirectUrl);

    expect(redirectUrl.searchParams.get('iss')).toBe('https://app.example.com');
    expect(redirectUrl.searchParams.get('code')).toMatch(/^[0-9a-f]{84}$/);
    expect(redirectUrl.searchParams.get('state')).toBe('state-xyz');
  });

  it('sets `iss` to the same issuer value the OAuth discovery endpoint advertises for the same request', async () => {
    const request = buildMockRequest('app.example.com');

    const result = await authService.generateAuthorizationCode(
      authorizeAppInput,
      user,
      workspace,
      request,
    );

    const discoveryModule: TestingModule = await Test.createTestingModule({
      providers: [
        OAuthDiscoveryController,
        {
          provide: TwentyConfigService,
          useValue: {
            get: jest.fn().mockReturnValue('https://api.example.com'),
          },
        },
        {
          provide: DomainServerConfigService,
          useValue: {
            getBaseUrl: jest
              .fn()
              .mockReturnValue(new URL('https://app.example.com')),
          },
        },
        {
          provide: ApplicationRegistrationService,
          useValue: { findOneByUniversalIdentifier: jest.fn() },
        },
      ],
    }).compile();

    const discoveryController = discoveryModule.get<OAuthDiscoveryController>(
      OAuthDiscoveryController,
    );

    const metadata =
      await discoveryController.getAuthorizationServerMetadata(request);

    const redirectUrl = new URL(result.redirectUrl);

    expect(redirectUrl.searchParams.get('iss')).toBe(metadata.issuer);
  });
});
