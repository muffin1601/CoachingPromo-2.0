import { NextResponse } from 'next/server';
import { CANONICAL_HOST, canonicalPathFor, canonicalRedirectUrl, goneAlternative, isPrivateIndexPath } from './lib/redirects.mjs';

export function middleware(request) {
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0].trim();
  const requestHost = forwardedHost || request.headers.get('host') || '';
  const hostname = requestHost.replace(/:\d+$/, '').replace(/\.$/, '').toLowerCase();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0].trim().toLowerCase();
  const protocol = forwardedProto || request.nextUrl.protocol.replace(':', '').toLowerCase();
  const destinationPath = canonicalPathFor(request.nextUrl.pathname);
  const needsCanonicalHost = hostname === 'coachingpromo.in';
  const isPublicHost = hostname === CANONICAL_HOST || needsCanonicalHost;
  const needsCanonicalProtocol = isPublicHost && protocol !== 'https';

  if (destinationPath || needsCanonicalHost || needsCanonicalProtocol) {
    const destination = canonicalRedirectUrl(request.url, destinationPath);
    return NextResponse.redirect(destination, 308);
  }

  const gone = goneAlternative(request.nextUrl.pathname);
  if (gone) {
    return new NextResponse(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Product discontinued | CoachingPromo</title></head><body style="font-family:Arial,sans-serif;max-width:640px;margin:48px auto;padding:0 16px"><h1>This product has been discontinued</h1><p>It is no longer available. Browse our current <a href="${gone.href}">${gone.label}</a> or <a href="/contact">contact us</a> for a similar option.</p></body></html>`,
      { status: 410, headers: { 'content-type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex' } },
    );
  }

  const response = NextResponse.next();
  if (isPrivateIndexPath(request.nextUrl.pathname)) {
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  return response;
}
