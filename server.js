'use strict';

const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_BODY_BYTES = 64 * 1024;
const SESSION_COOKIE = 'th_session';
const SESSION_TTL_SEC = 60 * 60 * 24 * 7;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const PUBLIC_PREFIXES = ['web/', 'checkout/', 'orders/', 'account/', 'img/'];
const PUBLIC_FILES = new Set(['index.html']);
const CLEAN_ROUTES = {
  '/': '/index.html',
  '/cart': '/web/web.html',
  '/checkout': '/checkout/checkout.html',
  '/orders': '/orders/orders.html',
  '/account': '/account/code.html',
};

function stripAccents(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[\s.-]/g, '').trim();
}

function isValidPhone(phone) {
  return /^0\d{9,10}$/.test(normalizePhone(phone));
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, stored) {
  const parts = String(stored || '').split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const actual = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function toSafeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone || '',
    address: user.address || '',
    createdAt: user.createdAt,
  };
}

function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function createSessionHelpers(secret) {
  function sign(userId) {
    const payload = Buffer.from(
      JSON.stringify({ uid: userId, exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SEC })
    ).toString('base64url');
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    return `${payload}.${sig}`;
  }

  function verify(token) {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, sig] = parts;
    const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
      if (!data.uid || data.exp < Math.floor(Date.now() / 1000)) return null;
      return data.uid;
    } catch {
      return null;
    }
  }

  return { sign, verify };
}

function sendJson(res, statusCode, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'SAMEORIGIN',
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(Object.assign(new Error('Dữ liệu gửi lên quá lớn'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(Object.assign(new Error('Dữ liệu JSON phải là một đối tượng'), { statusCode: 400 }));
        }
        resolve(parsed);
      } catch {
        reject(Object.assign(new Error('Dữ liệu JSON không hợp lệ'), { statusCode: 400 }));
      }
    });
    req.on('error', () => reject(Object.assign(new Error('Lỗi đọc dữ liệu yêu cầu'), { statusCode: 400 })));
  });
}

function createJsonStore(dataDir) {
  const writeQueues = new Map();

  async function read(filename) {
    const filePath = path.join(dataDir, filename);
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  }

  function write(filename, data) {
    const filePath = path.join(dataDir, filename);
    const prev = writeQueues.get(filename) || Promise.resolve();
    const next = prev.then(async () => {
      const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
      await fs.rename(tmpPath, filePath);
    });
    writeQueues.set(filename, next.catch(() => {}));
    return next;
  }

  return { read, write };
}

function generateOrderId() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `ORD-${y}${m}${d}-${rand}`;
}

function createApp(options = {}) {
  const rootDir = path.resolve(options.rootDir || __dirname);
  const dataDir = path.resolve(options.dataDir || path.join(rootDir, 'data'));
  // shortcut: ephemeral secret resets sessions on server restart; use a fixed env secret in production
  const sessionSecret = options.sessionSecret || crypto.randomBytes(32);
  const session = createSessionHelpers(sessionSecret);
  const store = createJsonStore(dataDir);

  async function getCurrentUser(req) {
    const cookies = parseCookies(req.headers.cookie);
    const userId = session.verify(cookies[SESSION_COOKIE]);
    if (!userId) return null;
    const users = await store.read('users.json');
    return users.find((u) => u.id === userId) || null;
  }

  function sessionCookieHeader(userId) {
    const token = session.sign(userId);
    return `${SESSION_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SEC}`;
  }

  function clearCookieHeader() {
    return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
  }

  async function handleApi(req, res, urlObj) {
    const { pathname, searchParams } = urlObj;
    const method = req.method;

    if (method === 'GET' && pathname === '/api/health') {
      return sendJson(res, 200, { status: 'ok', timestamp: new Date().toISOString() });
    }

    if (method === 'GET' && pathname === '/api/products') {
      const products = await store.read('products.json');
      const q = stripAccents(searchParams.get('q') || '').trim();
      const category = (searchParams.get('category') || '').trim();
      const bestSeller = searchParams.get('bestSeller');

      const filtered = products.filter((p) => {
        if (category && category !== 'all' && stripAccents(p.category) !== stripAccents(category)) {
          return false;
        }
        if (bestSeller === 'true' && !p.bestSeller) {
          return false;
        }
        if (q) {
          const haystack = stripAccents(`${p.name} ${p.color} ${p.material} ${p.category}`);
          if (!haystack.includes(q)) return false;
        }
        return true;
      });
      return sendJson(res, 200, { products: filtered });
    }

    if (method === 'GET' && pathname === '/api/orders') {
      const orders = await store.read('orders.json');
      const mine = searchParams.get('mine') === 'true';
      if (mine) {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, 401, { error: 'Vui lòng đăng nhập để xem đơn hàng của bạn.' });
        return sendJson(res, 200, { orders: orders.filter((o) => o.userId === user.id) });
      }
      return sendJson(res, 200, { orders });
    }

    if (method === 'POST' && pathname === '/api/orders') {
      const body = await readJsonBody(req);
      const customer = body.customer || {};
      const fullName = String(customer.fullName || '').trim();
      const phone = normalizePhone(customer.phone);
      const region = String(customer.region || '').trim();
      const address = String(customer.address || '').trim();
      const paymentMethod = String(body.paymentMethod || '').trim();
      const rawItems = Array.isArray(body.items) ? body.items : [];

      const errors = {};
      if (fullName.length < 2) errors.fullName = 'Vui lòng nhập họ và tên (tối thiểu 2 ký tự).';
      if (!isValidPhone(phone)) errors.phone = 'Số điện thoại không hợp lệ (10–11 chữ số, bắt đầu bằng 0).';
      if (region.length < 2) errors.region = 'Vui lòng nhập Tỉnh/Thành phố và Quận/Huyện.';
      if (address.length < 4) errors.address = 'Vui lòng nhập địa chỉ cụ thể.';
      if (!['cod', 'online'].includes(paymentMethod)) {
        errors.paymentMethod = 'Vui lòng chọn hình thức thanh toán hợp lệ.';
      }
      if (rawItems.length === 0) {
        errors.items = 'Giỏ hàng đang trống.';
      }
      if (Object.keys(errors).length > 0) {
        return sendJson(res, 400, { error: 'Thông tin đặt hàng chưa hợp lệ.', fields: errors });
      }

      const products = await store.read('products.json');
      const productMap = new Map(products.map((p) => [p.id, p]));
      const verifiedItems = [];
      let total = 0;

      for (const item of rawItems) {
        const product = productMap.get(String(item.productId || ''));
        const quantity = Number(item.quantity);
        if (!product) {
          return sendJson(res, 400, { error: `Sản phẩm không tồn tại: ${item.productId}` });
        }
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
          return sendJson(res, 400, { error: `Số lượng không hợp lệ cho sản phẩm ${product.name}` });
        }
        const lineTotal = product.price * quantity;
        total += lineTotal;
        verifiedItems.push({
          productId: product.id,
          name: product.name,
          image: product.image,
          unitPrice: product.price,
          quantity,
          lineTotal,
        });
      }

      const currentUser = await getCurrentUser(req);
      const order = {
        id: generateOrderId(),
        userId: currentUser ? currentUser.id : null,
        customer: { fullName, phone, region, address },
        paymentMethod,
        paymentLabel: paymentMethod === 'online' ? 'Thanh toán online (giả lập)' : 'Thanh toán khi nhận hàng (COD)',
        status: 'Đã tiếp nhận',
        items: verifiedItems,
        total,
        createdAt: new Date().toISOString(),
      };

      const orders = await store.read('orders.json');
      orders.unshift(order);
      await store.write('orders.json', orders);

      return sendJson(res, 201, { order });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const fullName = String(body.fullName || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const phone = normalizePhone(body.phone);
      const address = String(body.address || '').trim();

      const errors = {};
      if (fullName.length < 2) errors.fullName = 'Họ tên cần tối thiểu 2 ký tự.';
      if (!isValidEmail(email)) errors.email = 'Email không đúng định dạng.';
      if (password.length < 6) errors.password = 'Mật khẩu cần tối thiểu 6 ký tự.';
      if (phone && !isValidPhone(phone)) errors.phone = 'Số điện thoại không hợp lệ.';

      if (Object.keys(errors).length > 0) {
        return sendJson(res, 400, { error: 'Thông tin đăng ký chưa hợp lệ.', fields: errors });
      }

      const users = await store.read('users.json');
      if (users.some((u) => u.email === email)) {
        return sendJson(res, 409, { error: 'Email này đã được đăng ký.' });
      }

      const newUser = {
        id: `usr_${crypto.randomBytes(6).toString('hex')}`,
        fullName,
        email,
        phone,
        address,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };

      users.push(newUser);
      await store.write('users.json', users);

      return sendJson(
        res,
        201,
        { user: toSafeUser(newUser) },
        { 'Set-Cookie': sessionCookieHeader(newUser.id) }
      );
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!email || !password) {
        return sendJson(res, 400, { error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
      }

      const users = await store.read('users.json');
      const user = users.find((u) => u.email === email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Email hoặc mật khẩu không đúng.' });
      }

      return sendJson(
        res,
        200,
        { user: toSafeUser(user) },
        { 'Set-Cookie': sessionCookieHeader(user.id) }
      );
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = await getCurrentUser(req);
      return sendJson(res, 200, { user: toSafeUser(user) });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookieHeader() });
    }

    return sendJson(res, 404, { error: 'API không tồn tại.' });
  }

  async function handleStatic(req, res, pathname) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Method Not Allowed');
    }

    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Bad Request');
    }

    const mapped = CLEAN_ROUTES[decoded] || decoded;
    const relPath = path.posix.normalize(mapped).replace(/^\/+/, '');

    if (relPath.startsWith('..') || relPath.includes('/..')) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }

    const isAllowed =
      PUBLIC_FILES.has(relPath) || PUBLIC_PREFIXES.some((prefix) => relPath.startsWith(prefix));
    if (!isAllowed) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }

    const fullPath = path.resolve(rootDir, relPath);
    if (!fullPath.startsWith(rootDir + path.sep) && fullPath !== rootDir) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Forbidden');
    }

    try {
      const stat = await fs.stat(fullPath);
      if (!stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Not Found');
      }
      const ext = path.extname(fullPath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const content = await fs.readFile(fullPath);
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': content.length,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'SAMEORIGIN',
      });
      if (req.method === 'HEAD') return res.end();
      return res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
  }

  return http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (urlObj.pathname.startsWith('/api/')) {
        await handleApi(req, res, urlObj);
      } else {
        await handleStatic(req, res, urlObj.pathname);
      }
    } catch (err) {
      const status = err.statusCode || 500;
      const message = status >= 500 ? 'Lỗi máy chủ nội bộ.' : err.message;
      sendJson(res, status, { error: message });
    }
  });
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3000;
  const server = createApp();
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`Server dang chay tai http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
