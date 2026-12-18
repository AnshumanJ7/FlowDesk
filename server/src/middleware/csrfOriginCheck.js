import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const ALLOWED_ORIGIN = new URL(env.CLIENT_URL).origin;

function extractOrigin(headerValue) {
  if (!headerValue) return null;
  try {
    return new URL(headerValue).origin;
  } catch {
    return null;
  }
}

export function csrfOriginCheck(req, _res, next) {
  if (!MUTATING_METHODS.has(req.method)) {
    return next();
  }

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  // If browser sends Origin or Referer, strictly require it to match our frontend origin
  if (originHeader || refererHeader) {
    const requestOrigin = extractOrigin(originHeader) || extractOrigin(refererHeader);
    if (requestOrigin !== ALLOWED_ORIGIN) {
      return next(new AppError('Invalid request origin', 403, 'CSRF_ORIGIN_MISMATCH'));
    }
  }

  // Reject form-encoded cross-site payloads on body-carrying requests
  const contentLength = Number(req.get('content-length') || 0);
  const hasBody = contentLength > 0 || Boolean(req.get('transfer-encoding'));
  if (hasBody && !req.is('application/json')) {
    return next(
      new AppError('Content-Type must be application/json', 415, 'UNSUPPORTED_MEDIA_TYPE'),
    );
  }

  return next();
}
