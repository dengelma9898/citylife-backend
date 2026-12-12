import { createHash } from 'node:crypto';
import {
  CallHandler,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request, Response } from 'express';
import { EMPTY, Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { HTTP_CACHE_KEY } from '../decorators/http-cache.decorator';

const CACHE_CONTROL_VALUE = 'private, no-cache';
const VARY_VALUE = 'Authorization';
const ETAG_HASH_LENGTH = 32;
const CACHEABLE_METHODS = new Set(['GET', 'HEAD']);
const ENTITY_TAG_TOKEN_PATTERN = /(?:[\s,]*((?:W\/)?"[^"]*")\s*(?:,|$))|[\s,]+$/y;

/**
 * Computes weak ETags and handles conditional If-None-Match requests for routes
 * decorated with @HttpCache().
 */
@Injectable()
export class HttpCacheInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  /**
   * Intercepts decorated read requests to attach cache headers and short-circuit 304 responses.
   */
  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.isCacheEnabled(context)) {
      return next.handle();
    }
    const httpContext = context.switchToHttp();
    const request = httpContext.getRequest<Request>();
    if (!CACHEABLE_METHODS.has(request.method.toUpperCase())) {
      return next.handle();
    }
    const response = httpContext.getResponse<Response>();
    return next
      .handle()
      .pipe(switchMap(payload => this.handleResponse(request, response, payload)));
  }

  private isCacheEnabled(context: ExecutionContext): boolean {
    return Boolean(
      this.reflector.getAllAndOverride<boolean>(HTTP_CACHE_KEY, [
        context.getHandler(),
        context.getClass(),
      ]),
    );
  }

  private handleResponse(
    request: Request,
    response: Response,
    payload: unknown,
  ): Observable<unknown> {
    if (response.statusCode !== HttpStatus.OK || payload === undefined || response.headersSent) {
      return of(payload);
    }
    const etag = this.computeWeakEtag(payload);
    if (!etag) {
      return of(payload);
    }
    this.setCacheHeaders(response, etag);
    if (this.matchesIfNoneMatch(request.headers['if-none-match'], etag)) {
      response.status(HttpStatus.NOT_MODIFIED).end();
      return EMPTY;
    }
    return of(payload);
  }

  private setCacheHeaders(response: Response, etag: string): void {
    response.setHeader('ETag', etag);
    response.setHeader('Cache-Control', CACHE_CONTROL_VALUE);
    response.vary(VARY_VALUE);
  }

  private computeWeakEtag(payload: unknown): string | undefined {
    const serialized = JSON.stringify(payload);
    if (serialized === undefined) {
      return undefined;
    }
    const digest = createHash('sha256').update(serialized).digest('hex').slice(0, ETAG_HASH_LENGTH);
    return `W/"${digest}"`;
  }

  private matchesIfNoneMatch(headerValue: string | string[] | undefined, etag: string): boolean {
    if (!headerValue) {
      return false;
    }
    const rawHeader = Array.isArray(headerValue) ? headerValue.join(',') : headerValue;
    if (rawHeader.trim() === '*') {
      return true;
    }
    const targetOpaqueTag = this.stripWeakPrefix(etag);
    const candidateTags = this.parseEntityTags(rawHeader);
    return candidateTags.some(candidate => this.stripWeakPrefix(candidate) === targetOpaqueTag);
  }

  private parseEntityTags(rawHeader: string): string[] {
    const matcher = new RegExp(ENTITY_TAG_TOKEN_PATTERN.source, 'y');
    const tags: string[] = [];
    while (matcher.lastIndex < rawHeader.length) {
      const match = matcher.exec(rawHeader);
      if (!match) {
        return [];
      }
      if (match[1] !== undefined) {
        tags.push(match[1]);
      }
    }
    return tags;
  }

  private stripWeakPrefix(entityTag: string): string {
    return entityTag.replace(/^W\//, '');
  }
}
