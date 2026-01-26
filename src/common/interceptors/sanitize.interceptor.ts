import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';

@Injectable()
export class SanitizeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest();

    if (request.body) {
      request.body = this.sanitizeObject(request.body);
    }

    if (request.query) {
      request.query = this.sanitizeObject(request.query);
    }

    if (request.params) {
      request.params = this.sanitizeObject(request.params);
    }

    return next.handle();
  }

  private sanitizeObject(obj: any): any {
    if (obj === null || obj === undefined) {
      return obj;
    }

    if (typeof obj === 'string') {
      return this.sanitizeString(obj);
    }

    if (Array.isArray(obj)) {
      return obj.map((item) => this.sanitizeObject(item));
    }

    if (typeof obj === 'object') {
      const sanitized: any = {};
      for (const key of Object.keys(obj)) {
        sanitized[key] = this.sanitizeObject(obj[key]);
      }
      return sanitized;
    }

    return obj;
  }

  private sanitizeString(str: string): string {
    if (!str) return str;

    // Remove script tags and their content
    let sanitized = str.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

    // Remove event handlers (onclick, onerror, onload, etc.)
    sanitized = sanitized.replace(/\s*on\w+\s*=\s*["'][^"']*["']/gi, '');
    sanitized = sanitized.replace(/\s*on\w+\s*=\s*[^\s>]+/gi, '');

    // Remove javascript: and data: URLs
    sanitized = sanitized.replace(/javascript\s*:/gi, '');
    sanitized = sanitized.replace(/data\s*:\s*text\/html/gi, '');

    // Remove vbscript: URLs (for older IE)
    sanitized = sanitized.replace(/vbscript\s*:/gi, '');

    // Encode potentially dangerous characters in specific contexts
    // but preserve them for legitimate use (like product descriptions)
    sanitized = sanitized
      .replace(/<\s*iframe/gi, '&lt;iframe')
      .replace(/<\s*object/gi, '&lt;object')
      .replace(/<\s*embed/gi, '&lt;embed')
      .replace(/<\s*link/gi, '&lt;link')
      .replace(/<\s*style/gi, '&lt;style')
      .replace(/<\s*meta/gi, '&lt;meta')
      .replace(/<\s*base/gi, '&lt;base')
      .replace(/<\s*form/gi, '&lt;form');

    // Remove expression() CSS (IE specific XSS vector)
    sanitized = sanitized.replace(/expression\s*\(/gi, '');

    // Remove url() in styles with javascript
    sanitized = sanitized.replace(/url\s*\(\s*["']?\s*javascript:/gi, 'url(');

    return sanitized.trim();
  }
}
