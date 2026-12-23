import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import http from 'node:http';
import { extname, join, resolve } from 'node:path';

import { chromium, firefox, webkit } from 'playwright';

import { game, legacy, pageSuffixes } from './game-paths.mjs';

export const root = resolve('dist');

export function host(dir = root, cache = false) {
  // Upgrade tests can start on a pre-rename snapshot of the website.
  const target = [game, legacy].find(({ page }) => existsSync(join(dir, page)));
  const route = target?.route ?? game.route;
  const server = http.createServer((req, res) => {
    const { pathname, search } = new URL(req.url, 'http://localhost');
    if (target === game) {
      let destination;
      if (pageSuffixes.some(suffix => pathname === legacy.route + suffix)) destination = game.route;
      if (pathname.startsWith('/' + legacy.assets + '/'))
        destination = '/' + game.assets + pathname.slice(legacy.assets.length + 1);
      if (destination) {
        res.writeHead(308, { Location: destination + search });
        return res.end();
      }
    }
    const requested = decodeURIComponent(pathname);
    let path = requested.slice(1);
    if (requested === route || requested === route + '/') path = target?.page ?? 'index.html';
    else if (!target && requested.startsWith(route + '/')) path = requested.slice(route.length + 1);
    const file = resolve(dir, path || 'index.html');
    if (!file.startsWith(dir + '/') || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      return res.end();
    }
    const mime = {
      '.mjs': 'text/javascript',
      '.html': 'text/html',
      '.js': 'text/javascript',
      '.css': 'text/css',
      '.webp': 'image/webp',
      '.mp3': 'audio/mpeg',
      '.woff2': 'font/woff2',
      '.svg': 'image/svg+xml',
      '.glb': 'model/gltf-binary',
      '.txt': 'text/plain'
    }[extname(file)];
    const immutable =
      cache && target && ['packs', 'build'].some(dir => path.startsWith(target.assets + '/' + dir + '/'));
    res.writeHead(200, {
      'Content-Type': (mime || 'application/octet-stream') + (file.endsWith('.html') ? '; charset=utf-8' : ''),
      'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache'
    });
    createReadStream(file).pipe(res);
  });
  return new Promise(done =>
    server.listen(0, '127.0.0.1', () => done({ url: 'http://127.0.0.1:' + server.address().port + route, server }))
  );
}

export async function setup({
  channel = 'chrome',
  url,
  viewport = { width: 1440, height: 900 },
  mobile = false,
  recordVideo,
  init,
  headed = false
} = {}) {
  const local = url ? null : await host(process.env.SITE ? resolve(process.env.SITE) : root);
  const engine = { webkit, firefox }[channel] ?? chromium;
  local?.server.unref();
  const executablePath = (channel === 'msedge' && process.env.EDGE_PATH) || undefined;
  const edge =
    channel === 'msedge' ? { chromiumSandbox: true, args: process.env.EDGE_METAL ? ['--use-angle=metal'] : [] } : {};
  const browser = await engine
    .launch({ channel: engine === chromium ? channel : undefined, executablePath, ...edge, headless: !headed })
    .catch(error => {
      local?.server.close();
      throw error;
    });
  const ctx = await browser.newContext({
    viewport,
    hasTouch: mobile,
    recordVideo,
    isMobile: mobile && channel !== 'firefox'
  });
  const page = await ctx.newPage();
  const errors = [],
    requests = [];
  page.on('console', m => {
    if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 1200));
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', e => {
    console.log('ERROR', e.stack);
    errors.push(e.message);
  });
  page.on('response', r => {
    if (r.status() >= 400) {
      errors.push(r.url());
      console.log(r.status(), r.url());
    }
  });
  page.on('request', r => requests.push(r.url()));
  if (init) await init(page);
  const go = async () => {
    const start = performance.now(),
      first = requests.length;
    const pending = new Set();
    if (process.env.TRACE_LOAD) {
      const path = r => new URL(r.url()).pathname;
      page.on('request', r => pending.add(path(r)));
      page.on('requestfinished', r => pending.delete(path(r)));
      page.on('requestfailed', r => {
        pending.delete(path(r));
        console.log('Request failed', path(r), r.failure()?.errorText);
      });
    }
    await page.goto(url || local.url, { timeout: url ? 75000 : 30000 });
    const progress =
      process.env.TRACE_LOAD &&
      setInterval(async () => {
        const label = await page
          .locator('#load-state')
          .textContent({ timeout: 2000 })
          .catch(() => '-');
        console.log('Loading', Math.round(performance.now() - start), label, pending.size, [...pending].slice(0, 3));
      }, 8000);
    try {
      await page
        .locator('body[data-screen=home] #loader[hidden]')
        .waitFor({ state: 'attached', timeout: url ? 90000 : 30000 });
      if (process.env.TRACE_LOAD)
        console.log(
          'Longest loads',
          await page.evaluate(() =>
            performance
              .getEntriesByType('resource')
              .sort((a, b) => b.duration - a.duration)
              .slice(0, 5)
              .map(r => [
                r.name.split('/').at(-1),
                Math.round(r.responseStart - r.startTime),
                Math.round(r.duration),
                r.encodedBodySize
              ])
          )
        );
    } finally {
      if (progress) clearInterval(progress);
    }
    await page.evaluate(() => document.fonts.ready);
    console.log(
      'Ready in',
      Math.round(performance.now() - start),
      'ms,',
      requests.slice(first).filter(u => /^https?:/.test(u)).length,
      'HTTP requests'
    );
  };
  const close = async () => {
    await ctx.close();
    await browser.close();
    local?.server.close();
  };
  const shot = async (name, ms = 0) => {
    if (ms) await page.waitForTimeout(ms);
    mkdirSync('.work/views', { recursive: true });
    const file = join('.work/views', name + (name.endsWith('.png') ? '' : '.jpg'));
    await page.screenshot({ path: file, quality: file.endsWith('.jpg') ? 94 : undefined });
  };
  return { go, page, browser, ctx, shot, errors, requests, close };
}
