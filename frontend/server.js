const http = require("http");
const fs = require("fs");
const path = require("path");
const {preferredEncodings} = require('./asset-encoding.cjs');

const host = String(process.env.HOST || "0.0.0.0").trim() || "0.0.0.0";
const configuredPort = Number(process.env.PORT);
const port = String(process.env.PORT ?? '').trim() !== '' && Number.isInteger(configuredPort) && configuredPort >= 0 && configuredPort <= 65535 ? configuredPort : 4173;
const distDir = path.join(__dirname, "dist");
const indexFile = path.join(distDir, "index.html");

const CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const HTML_CACHE_CONTROL = "no-cache, no-store, must-revalidate";
const IMMUTABLE_ASSET_CACHE_CONTROL = "public, max-age=31536000, immutable";
const STATIC_CACHE_CONTROL = "public, max-age=3600";

const sendJson = (res, statusCode, payload) => {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
};

const resolveCacheControl = (filePath) => {
  if (filePath === path.join(distDir, 'asset-retention.json')) return HTML_CACHE_CONTROL;
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return HTML_CACHE_CONTROL;

  const relativePath = path
    .relative(distDir, filePath)
    .split(path.sep)
    .join("/");
  if (relativePath.startsWith("assets/")) {
    return IMMUTABLE_ASSET_CACHE_CONTROL;
  }

  return STATIC_CACHE_CONTROL;
};

const sendFile = async (req, res, filePath, statusCode = 200) => {
  try {
    // Apply the same boundary to direct assets and the SPA fallback.
    const [realRoot, realFile] = await Promise.all([
      fs.promises.realpath(distDir), fs.promises.realpath(filePath),
    ]);
    if (!isInsideDist(realFile, realRoot) || isInsideDist(realFile, path.join(realRoot, '.compressed'))) {
      sendJson(res, 404, { ok: false, error: 'not found' });
      return;
    }
    const original = await fs.promises.stat(realFile);
    let selected;
    for (const encoding of preferredEncodings(req.headers['accept-encoding'])) {
      if (encoding === 'identity') { selected = {file:realFile,stat:original}; break; }
      const candidate = path.join(distDir,'.compressed',path.relative(distDir,filePath)) + (encoding === 'br' ? '.br' : '.gz');
      try {
        const actual = await fs.promises.realpath(candidate);
        if (!isInsideDist(actual,realRoot)) continue;
        const stat = await fs.promises.stat(actual);
        if (stat.isFile() && stat.mtimeMs >= original.mtimeMs) { selected = {file:actual,stat,encoding}; break; }
      } catch (error) { if (!['ENOENT','ENOTDIR'].includes(error.code)) throw error; }
    }
    if (!selected) { sendJson(res,406,{ok:false,error:'no acceptable encoding'}); return; }
    const buffer = req.method === 'HEAD' ? null : await fs.promises.readFile(selected.file);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(statusCode, {
      "Content-Type": CONTENT_TYPES[ext] || "application/octet-stream",
      "Cache-Control": resolveCacheControl(filePath),
      "Content-Length": buffer?.length ?? selected.stat.size,
      "Vary": "Accept-Encoding",
      ...(selected.encoding ? {"Content-Encoding":selected.encoding} : {}),
    });
    res.end(buffer);
  } catch (error) {
    const missing = ['ENOENT', 'ENOTDIR'].includes(error.code);
    sendJson(res, missing ? 404 : 500, { ok: false, error: missing ? 'not found' : 'failed to read file' });
  }
};

const resolveStaticPath = (requestPath) => {
  const decodedPath = decodeURIComponent(String(requestPath || "/"));
  if (decodedPath.includes('\0')) throw new URIError('Invalid path');
  const normalizedPath = decodedPath.replace(/^\/+/, "");
  if (/^\.compressed(?:[\\/]|$)/i.test(normalizedPath)) return null;
  const absolutePath = path.resolve(distDir, normalizedPath);
  if (!isInsideDist(absolutePath) || path.relative(distDir,absolutePath).split(path.sep)[0].toLowerCase() === '.compressed') return null;
  return absolutePath;
};

const isInsideDist = (filePath, root = distDir) => {
  const relative = path.relative(root, filePath);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
};

const server = http.createServer(async (req, res) => {
 try {
  // Request Host is not needed to resolve a local resource.
  const requestUrl = new URL(req.url || "/", 'http://localhost');

  if (requestUrl.pathname === "/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  const requestedPath = resolveStaticPath(requestUrl.pathname);
  if (!requestedPath) {
    sendJson(res, 404, { ok: false, error: 'not found' });
    return;
  }
  let stat;
  try { stat = await fs.promises.stat(requestedPath); }
  catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error; }
  if (stat?.isFile()) {
    await sendFile(req, res, requestedPath);
    return;
  }

  const requestedExt = path.extname(requestUrl.pathname);
  if (requestedExt) {
    sendJson(res, 404, { ok: false, error: "not found" });
    return;
  }

  await sendFile(req, res, indexFile);
 } catch (error) {
   const malformed = error instanceof URIError || error.code === 'ERR_INVALID_URL';
   sendJson(res, malformed ? 400 : 500, { ok: false, error: malformed ? 'invalid URL' : 'failed to read file' });
 }
});

server.listen(port, host, () => {
  console.log(`Frontend running on http://${host}:${server.address().port}`);
});

let draining = false;
function shutdown() {
  if (draining) return;
  draining = true;
  server.close();
  setTimeout(() => server.closeAllConnections(), 25000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
