import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)));
const HOST = '127.0.0.1';
const parsedPort = Number.parseInt(process.env.PORT ?? '', 10);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535
  ? parsedPort
  : 5173;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
});

function isInsideRoot(targetPath, rootPath) {
  const rel = path.relative(rootPath, targetPath);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function sendText(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  res.end(message);
}

let realRootPromise = null;
function getRealRoot() {
  if (!realRootPromise) {
    realRootPromise = fs.realpath(ROOT_DIR);
  }
  return realRootPromise;
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'Method Not Allowed');
      return;
    }

    const requestUrl = new URL(req.url ?? '/', `http://${HOST}:${PORT}`);
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(requestUrl.pathname);
    } catch {
      sendText(res, 400, 'Bad Request');
      return;
    }

    if (decodedPath.includes('\0')) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    // Reject Windows backslash traversal attempts as well
    const normalizedWebPath = decodedPath.replace(/\\/g, '/');
    const relativeRequest = normalizedWebPath === '/'
      ? 'index.html'
      : normalizedWebPath.replace(/^\/+/, '');

    const resolvedPath = path.resolve(ROOT_DIR, relativeRequest);
    if (!isInsideRoot(resolvedPath, ROOT_DIR)) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    let realPath;
    try {
      realPath = await fs.realpath(resolvedPath);
    } catch {
      sendText(res, 404, 'Not Found');
      return;
    }

    const realRoot = await getRealRoot();
    if (!isInsideRoot(realPath, realRoot)) {
      sendText(res, 403, 'Forbidden');
      return;
    }

    const stat = await fs.stat(realPath);
    if (!stat.isFile()) {
      sendText(res, 404, 'Not Found');
      return;
    }

    const ext = path.extname(realPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });

    if (req.method === 'HEAD') {
      res.end();
      return;
    }

    const data = await fs.readFile(realPath);
    res.end(data);
  } catch (err) {
    sendText(res, 500, 'Internal Server Error');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`달빛 화투 서버 실행 중: http://${HOST}:${PORT}`);
});
