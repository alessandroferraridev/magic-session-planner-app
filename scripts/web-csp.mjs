/**
 * Post-export step of the web build (web.md "Build and hosting"): adds a
 * Content-Security-Policy meta tag to every exported HTML page, allowing
 * network access only to this origin and the configured API origin
 * (EXPO_PUBLIC_API_BASE_URL). Header-only directives (frame-ancestors) are
 * set in vercel.json.
 *
 * Usage: node scripts/web-csp.mjs <export dir>
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export function contentSecurityPolicy(apiBaseUrl) {
  const api = new URL(apiBaseUrl).origin;
  return [
    "default-src 'self'",
    "script-src 'self'",
    // React Native Web injects its generated styles at runtime.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${api}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

function htmlFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return htmlFiles(path);
    return name.endsWith('.html') ? [path] : [];
  });
}

export function injectCsp(html, policy) {
  if (html.includes('http-equiv="Content-Security-Policy"')) {
    throw new Error('Content-Security-Policy meta tag already present');
  }
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy}" />`;
  return html.replace(/<head>/i, `<head>\n    ${tag}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2];
  const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (!dir || !apiBaseUrl) {
    console.error('Usage: EXPO_PUBLIC_API_BASE_URL=<url> node scripts/web-csp.mjs <export dir>');
    process.exit(1);
  }
  const policy = contentSecurityPolicy(apiBaseUrl);
  const files = htmlFiles(dir);
  for (const file of files) writeFileSync(file, injectCsp(readFileSync(file, 'utf8'), policy));
  console.log(
    `CSP added to ${files.length} page(s): connect-src 'self' ${new URL(apiBaseUrl).origin}`,
  );
}
