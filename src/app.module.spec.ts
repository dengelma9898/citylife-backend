import * as fs from 'node:fs';
import * as path from 'node:path';
import { RequestMethod, Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MetadataScanner, ModulesContainer, Reflector } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { AppModule } from './app.module';
import { HTTP_CACHE_KEY } from './core/decorators/http-cache.decorator';
import { IS_PUBLIC_KEY } from './core/decorators/public.decorator';
import { ROLES_KEY } from './core/decorators/roles.decorator';
import { FirebaseService } from './firebase/firebase.service';
import { FirebaseStorageService } from './firebase/firebase-storage.service';

const MUTATION_METHODS = new Set<RequestMethod>([
  RequestMethod.POST,
  RequestMethod.PUT,
  RequestMethod.PATCH,
  RequestMethod.DELETE,
]);

/**
 * Mutation routes intentionally without `@Roles(...)` (self-owned/authenticated-user actions
 * or legacy routes pending role-guard audit). Any new mutation route must either declare
 * `@Roles(...)` / `@Public()` or be consciously added here after verifying ownership checks.
 */
const ALLOWLISTED_MUTATION_ROUTES_WITHOUT_ROLES = new Set<string>([
  'DELETE /business-categories/:id',
  'DELETE /direct-chats/:chatId/messages/:messageId',
  'DELETE /direct-chats/:id',
  'DELETE /event-categories/:id',
  'DELETE /events/:id',
  'DELETE /feature-requests/:id/images',
  'DELETE /feature-requests/:id/vote',
  'DELETE /job-offer-categories/:id',
  'DELETE /job-offers/:id',
  'DELETE /keywords/:id',
  'DELETE /news/:id',
  'DELETE /users/:id/blocked-users/:blockedUserId',
  'DELETE /users/:id/business-profile',
  'DELETE /users/:id/fcm-token/:deviceId',
  'DELETE /users/:id/profile',
  'PATCH /business-categories/:id',
  'PATCH /chatrooms/:id/image',
  'PATCH /contact/user/:userId/request/:id',
  'PATCH /contact/user/:userId/request/:id/processed',
  'PATCH /direct-chats/:chatId/messages/:messageId',
  'PATCH /direct-chats/:chatId/messages/:messageId/reactions',
  'PATCH /direct-chats/:id/confirm',
  'PATCH /event-categories/:id',
  'PATCH /event-categories/:id/fallback-images',
  'PATCH /event-categories/:id/fallback-images/remove',
  'PATCH /events/:id',
  'PATCH /events/:id/images',
  'PATCH /events/:id/images/remove',
  'PATCH /events/:id/title-image',
  'PATCH /job-offer-categories/:id',
  'PATCH /job-offer-categories/:id/fallback-images',
  'PATCH /job-offer-categories/:id/fallback-images/remove',
  'PATCH /job-offers/:id',
  'PATCH /job-offers/:id/company-logo',
  'PATCH /job-offers/:id/images',
  'PATCH /job-offers/:id/images/remove',
  'PATCH /keywords/:id',
  'PATCH /news/:id/images',
  'PATCH /news/:id/poll-vote',
  'PATCH /news/:id/react',
  'PATCH /users/:id/business-profile',
  'PATCH /users/:id/favorites/businesses/:businessId',
  'PATCH /users/:id/favorites/events/:eventId',
  'PATCH /users/:id/profile',
  'POST /business-categories',
  'POST /contact/:id/response',
  'POST /contact/business',
  'POST /contact/business-claim',
  'POST /contact/feedback',
  'POST /contact/general',
  'POST /curated-spots/:id/my-user-rating',
  'POST /direct-chats',
  'POST /direct-chats/:chatId/messages',
  'POST /event-categories',
  'POST /events',
  'POST /events/businesses/:id',
  'POST /events/import/csv',
  'POST /events/users/:id',
  'POST /feature-requests',
  'POST /feature-requests/:id/images',
  'POST /feature-requests/:id/vote',
  'POST /job-offer-categories',
  'POST /job-offers',
  'POST /keywords',
  'POST /news/image',
  'POST /news/poll',
  'POST /news/text',
  'POST /taxi-stands/:id/phone-click',
  'POST /users/:id/blocked-users',
  'POST /users/:id/business-profile',
  'POST /users/:id/fcm-token',
  'POST /users/:id/profile',
  'POST /users/:id/profile/picture',
  'POST /wallet/personalized/:userId',
  'PUT /news/:id',
  'PUT /users/:id/business-profile',
]);

/**
 * Approved opt-in `@HttpCache()` routes (ADR-0002). Any addition or removal requires
 * conscious review so sensitive, admin, user-private, binary, and mutation routes stay excluded.
 */
const APPROVED_HTTP_CACHE_ROUTES = new Set<string>([
  'GET /app-settings',
  'GET /bootstrap',
  'GET /business-categories',
  'GET /business-categories/with-keywords',
  'GET /businesses',
  'GET /businesses/:id',
  'GET /christmas-markets',
  'GET /christmas-markets/:id',
  'GET /curated-spots',
  'GET /curated-spots/:id',
  'GET /curated-spots/kids',
  'GET /curated-spots/search',
  'GET /downtime',
  'GET /event-categories',
  'GET /events',
  'GET /events/:id',
  'GET /events/count',
  'GET /feature-flags',
  'GET /feature-flags/:flag',
  'GET /keywords',
  'GET /legal-documents/type/:type/latest',
  'GET /news',
  'GET /news/:id',
  'GET /taxi-stands',
  'GET /taxi-stands/:id',
  'GET /taxi-stands/feature-status',
]);

const EXCLUDED_HTTP_CACHE_PREFIXES = [
  '/health',
  '/wallet',
  '/direct-chats',
  '/chatrooms',
  '/users',
  '/curated-spots/admin',
];

const EXCLUDED_HTTP_CACHE_EXACT_PATHS = new Set<string>([
  '/events/export',
  '/events/pending',
  '/curated-spots/:id/my-user-rating',
  '/businesses/pending-approvals/count',
  '/users/:id/pass-stats',
]);

interface ScannedRoute {
  method: RequestMethod;
  path: string;
  route: string;
  hasHttpCache: boolean;
}

function findModuleClassNames(directory: string): string[] {
  const names: string[] = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      names.push(...findModuleClassNames(fullPath));
    } else if (entry.name.endsWith('.module.ts') && entry.name !== 'app.module.ts') {
      const content = fs.readFileSync(fullPath, 'utf8');
      const match = content.match(/export class (\w+Module)\b/);
      if (match) {
        names.push(match[1]);
      }
    }
  }
  return names;
}

function normalizeRoutePath(controllerPath: string, methodPath: string): string {
  const joined = [controllerPath, methodPath]
    .map((segment) => segment.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
  return `/${joined}`;
}

function isUnguardedMutationHandler(
  handler: (...args: unknown[]) => unknown,
  metatype: Type<unknown>,
  reflector: Reflector,
): RequestMethod | null {
  const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
  if (requestMethod === undefined || !MUTATION_METHODS.has(requestMethod)) {
    return null;
  }
  const roles = reflector.getAllAndOverride<string[]>(ROLES_KEY, [handler, metatype]);
  const isPublic = reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, metatype]);
  if ((roles && roles.length > 0) || isPublic) {
    return null;
  }
  return requestMethod;
}

function collectControllerUnguardedRoutes(
  instance: object,
  metatype: Type<unknown>,
  scanner: MetadataScanner,
  reflector: Reflector,
): string[] {
  const controllerPath = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
  const prototype = Object.getPrototypeOf(instance) as Record<string, unknown>;
  const routes: string[] = [];
  for (const methodName of scanner.getAllMethodNames(prototype)) {
    const handler = prototype[methodName];
    if (typeof handler !== 'function') {
      continue;
    }
    const requestMethod = isUnguardedMutationHandler(
      handler as (...args: unknown[]) => unknown,
      metatype,
      reflector,
    );
    if (requestMethod === null) {
      continue;
    }
    const methodPath = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
    routes.push(`${RequestMethod[requestMethod]} ${normalizeRoutePath(controllerPath, methodPath)}`);
  }
  return routes;
}

function collectUnguardedMutationRoutes(moduleRef: TestingModule): string[] {
  const container = moduleRef.get(ModulesContainer);
  const scanner = new MetadataScanner();
  const reflector = moduleRef.get(Reflector);
  const unguarded: string[] = [];
  for (const nestModule of container.values()) {
    for (const wrapper of nestModule.controllers.values()) {
      const instance = wrapper.instance as object | undefined;
      if (instance && wrapper.metatype) {
        unguarded.push(
          ...collectControllerUnguardedRoutes(
            instance,
            wrapper.metatype as Type<unknown>,
            scanner,
            reflector,
          ),
        );
      }
    }
  }
  return unguarded.sort();
}

function toScannedRoute(
  handler: (...args: unknown[]) => unknown,
  metatype: Type<unknown>,
  controllerPath: string,
  reflector: Reflector,
): ScannedRoute | null {
  const requestMethod = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
  if (requestMethod === undefined) {
    return null;
  }
  const methodPath = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
  const normalizedPath = normalizeRoutePath(controllerPath, methodPath);
  const hasHttpCache =
    reflector.getAllAndOverride<boolean>(HTTP_CACHE_KEY, [handler, metatype]) === true;
  return {
    method: requestMethod,
    path: normalizedPath,
    route: `${RequestMethod[requestMethod]} ${normalizedPath}`,
    hasHttpCache,
  };
}

function collectControllerRoutes(
  metatype: Type<unknown>,
  scanner: MetadataScanner,
  reflector: Reflector,
): ScannedRoute[] {
  const controllerPath = String(Reflect.getMetadata(PATH_METADATA, metatype) ?? '');
  const prototype = metatype.prototype as Record<string, unknown>;
  const routes: ScannedRoute[] = [];
  for (const methodName of scanner.getAllMethodNames(prototype)) {
    const handler = prototype[methodName];
    if (typeof handler !== 'function') {
      continue;
    }
    const route = toScannedRoute(
      handler as (...args: unknown[]) => unknown,
      metatype,
      controllerPath,
      reflector,
    );
    if (route) {
      routes.push(route);
    }
  }
  return routes;
}

function collectAllScannedRoutes(moduleRef: TestingModule): ScannedRoute[] {
  const container = moduleRef.get(ModulesContainer);
  const scanner = new MetadataScanner();
  const reflector = moduleRef.get(Reflector);
  const routes: ScannedRoute[] = [];
  for (const nestModule of container.values()) {
    for (const wrapper of nestModule.controllers.values()) {
      if (typeof wrapper.metatype === 'function') {
        routes.push(
          ...collectControllerRoutes(wrapper.metatype as Type<unknown>, scanner, reflector),
        );
      }
    }
  }
  return routes;
}

function isExcludedHttpCachePath(routePath: string): boolean {
  if (EXCLUDED_HTTP_CACHE_EXACT_PATHS.has(routePath)) {
    return true;
  }
  return EXCLUDED_HTTP_CACHE_PREFIXES.some(
    prefix => routePath === prefix || routePath.startsWith(`${prefix}/`),
  );
}

describe('AppModule architecture checks', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(FirebaseService)
      .useValue({
        getFirestore: jest.fn(),
        getAuth: jest.fn(),
        getStorage: jest.fn(),
        getClientAuth: jest.fn(),
        getClientStorage: jest.fn(),
      })
      .overrideProvider(FirebaseStorageService)
      .useValue({
        uploadFile: jest.fn(),
        deleteFile: jest.fn(),
      })
      .compile();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('compiles the full NestJS module graph without orphaned modules', () => {
    const container = moduleRef.get(ModulesContainer);
    const registeredModules = new Set(
      Array.from(container.values())
        .map((nestModule) => nestModule.metatype?.name)
        .filter((name): name is string => Boolean(name)),
    );
    const moduleFiles = findModuleClassNames(__dirname);
    const orphaned = moduleFiles.filter((name) => !registeredModules.has(name));
    expect(orphaned).toEqual([]);
  });

  it('requires explicit @Roles() or allowlisted self-ownership on every mutation route', () => {
    const unguarded = collectUnguardedMutationRoutes(moduleRef);
    const unexpected = unguarded.filter(
      (route) => !ALLOWLISTED_MUTATION_ROUTES_WITHOUT_ROLES.has(route),
    );
    const stale = Array.from(ALLOWLISTED_MUTATION_ROUTES_WITHOUT_ROLES).filter(
      (route) => !unguarded.includes(route),
    );
    expect(unexpected).toEqual([]);
    expect(stale).toEqual([]);
  });

  it('annotates exactly the approved read-heavy GET routes with @HttpCache()', () => {
    const cachedRoutes = collectAllScannedRoutes(moduleRef)
      .filter(entry => entry.hasHttpCache)
      .map(entry => entry.route)
      .sort();
    const unexpected = cachedRoutes.filter(route => !APPROVED_HTTP_CACHE_ROUTES.has(route));
    const missing = Array.from(APPROVED_HTTP_CACHE_ROUTES).filter(
      route => !cachedRoutes.includes(route),
    );
    expect(unexpected).toEqual([]);
    expect(missing).toEqual([]);
  });

  it('keeps excluded sensitive, admin, binary, and mutation routes free of @HttpCache()', () => {
    const allRoutes = collectAllScannedRoutes(moduleRef);
    const cachedMutations = allRoutes
      .filter(entry => entry.hasHttpCache && MUTATION_METHODS.has(entry.method))
      .map(entry => entry.route);
    const cachedExcluded = allRoutes
      .filter(entry => entry.hasHttpCache && isExcludedHttpCachePath(entry.path))
      .map(entry => entry.route);
    const presentExcludedPaths = new Set(allRoutes.map(entry => entry.path));
    for (const excludedPath of EXCLUDED_HTTP_CACHE_EXACT_PATHS) {
      expect(presentExcludedPaths.has(excludedPath)).toBe(true);
    }
    for (const prefix of EXCLUDED_HTTP_CACHE_PREFIXES) {
      expect(
        allRoutes.some(entry => entry.path === prefix || entry.path.startsWith(`${prefix}/`)),
      ).toBe(true);
    }
    expect(cachedMutations).toEqual([]);
    expect(cachedExcluded).toEqual([]);
  });
});
