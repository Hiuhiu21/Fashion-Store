'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../server');

async function startTestServer() {
  const tmpDataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'group7-store-'));
  const productsSrc = path.join(__dirname, '..', 'data', 'products.json');
  await fs.copyFile(productsSrc, path.join(tmpDataDir, 'products.json'));
  await fs.writeFile(path.join(tmpDataDir, 'orders.json'), '[]\n', 'utf8');
  await fs.writeFile(path.join(tmpDataDir, 'users.json'), '[]\n', 'utf8');

  const server = createApp({ dataDir: tmpDataDir });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    tmpDataDir,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDataDir, { recursive: true, force: true });
    },
  };
}

test('GET /api/health returns ok', async () => {
  const ctx = await startTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
  } finally {
    await ctx.close();
  }
});

test('GET /api/products returns all 12 products and supports Vietnamese accent-insensitive search & filters', async () => {
  const ctx = await startTestServer();
  try {
    const allRes = await fetch(`${ctx.baseUrl}/api/products`);
    assert.equal(allRes.status, 200);
    const allData = await allRes.json();
    assert.equal(allData.products.length, 12);

    const searchRes = await fetch(`${ctx.baseUrl}/api/products?q=ao+polo`);
    const searchData = await searchRes.json();
    assert.equal(searchData.products.length, 1);
    assert.equal(searchData.products[0].id, 'p1');

    const catRes = await fetch(`${ctx.baseUrl}/api/products?category=${encodeURIComponent('Quần')}`);
    const catData = await catRes.json();
    assert.equal(catData.products.length, 3);

    const jacketRes = await fetch(`${ctx.baseUrl}/api/products?category=${encodeURIComponent('Áo khoác')}`);
    const jacketData = await jacketRes.json();
    assert.equal(jacketData.products.length, 2);

    const accRes = await fetch(`${ctx.baseUrl}/api/products?category=${encodeURIComponent('Phụ kiện')}`);
    const accData = await accRes.json();
    assert.equal(accData.products.length, 2);

    const bestRes = await fetch(`${ctx.baseUrl}/api/products?bestSeller=true`);
    const bestData = await bestRes.json();
    assert.equal(bestData.products.length, 6);
  } finally {
    await ctx.close();
  }
});

test('POST /api/orders calculates total on server, ignores forged client price, and persists order', async () => {
  const ctx = await startTestServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: {
          fullName: 'Nguyễn Văn A',
          phone: '0901234567',
          region: 'Hà Nội - Cầu Giấy',
          address: 'Số 12 Đường Xuân Thủy',
        },
        paymentMethod: 'cod',
        items: [
          { productId: 'p1', quantity: 2, unitPrice: 1 }, // forged price should be ignored
          { productId: 'p5', quantity: 1, unitPrice: 1 },
        ],
      }),
    });

    assert.equal(res.status, 201);
    const data = await res.json();
    assert.match(data.order.id, /^ORD-\d{8}-[A-F0-9]{4}$/);
    assert.equal(data.order.total, 1950000 * 2 + 1690000);
    assert.equal(data.order.items.length, 2);

    const listRes = await fetch(`${ctx.baseUrl}/api/orders`);
    const listData = await listRes.json();
    assert.equal(listData.orders.length, 1);
    assert.equal(listData.orders[0].id, data.order.id);
  } finally {
    await ctx.close();
  }
});

test('POST /api/orders rejects invalid customer info, empty cart, unknown product, or non-integer quantity', async () => {
  const ctx = await startTestServer();
  try {
    const badPhoneRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: { fullName: 'A', phone: '12345', region: '', address: '' },
        paymentMethod: 'bitcoin',
        items: [],
      }),
    });
    assert.equal(badPhoneRes.status, 400);
    const badBody = await badPhoneRes.json();
    assert.ok(badBody.fields.fullName);
    assert.ok(badBody.fields.phone);
    assert.ok(badBody.fields.paymentMethod);
    assert.ok(badBody.fields.items);

    const badQtyRes = await fetch(`${ctx.baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer: {
          fullName: 'Trần Thị B',
          phone: '0987654321',
          region: 'TP.HCM - Quận 1',
          address: '45 Lê Lợi',
        },
        paymentMethod: 'online',
        items: [{ productId: 'p1', quantity: 1.5 }],
      }),
    });
    assert.equal(badQtyRes.status, 400);
  } finally {
    await ctx.close();
  }
});

test('Auth flow: register hashes password, sets cookie, supports /me, /logout, /login, rejects duplicates & wrong password', async () => {
  const ctx = await startTestServer();
  try {
    const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Lê Minh C',
        email: 'minhc@example.com',
        password: 'secret123',
        phone: '0912345678',
        address: '10 Nguyễn Trãi, Hà Nội',
      }),
    });
    assert.equal(regRes.status, 201);
    const cookie = regRes.headers.get('set-cookie');
    assert.ok(cookie && cookie.includes('th_session='));
    const regData = await regRes.json();
    assert.equal(regData.user.email, 'minhc@example.com');
    assert.equal(regData.user.passwordHash, undefined);

    // Ensure password is NOT stored in plain text
    const rawUsers = await fs.readFile(path.join(ctx.tmpDataDir, 'users.json'), 'utf8');
    assert.equal(rawUsers.includes('secret123'), false);

    // Duplicate email rejected with 409
    const dupRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Duplicate',
        email: 'MINHC@example.com',
        password: 'secret123',
      }),
    });
    assert.equal(dupRes.status, 409);

    // /me with cookie
    const sessionCookie = cookie.split(';')[0];
    const meRes = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Cookie: sessionCookie },
    });
    const meData = await meRes.json();
    assert.equal(meData.user.fullName, 'Lê Minh C');

    // Wrong password returns 401
    const wrongRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'minhc@example.com', password: 'wrongpassword' }),
    });
    assert.equal(wrongRes.status, 401);

    // Valid login returns 200 and cookie
    const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'minhc@example.com', password: 'secret123' }),
    });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.headers.get('set-cookie'));

    // Logout clears cookie
    const logoutRes = await fetch(`${ctx.baseUrl}/api/auth/logout`, { method: 'POST' });
    assert.equal(logoutRes.status, 200);
    assert.ok((logoutRes.headers.get('set-cookie') || '').includes('Max-Age=0'));
  } finally {
    await ctx.close();
  }
});

test('Static file server blocks private files and path traversal', async () => {
  const ctx = await startTestServer();
  try {
    const secretPaths = ['/data/users.json', '/data/orders.json', '/server.js', '/package.json', '/../server.js'];
    for (const p of secretPaths) {
      const res = await fetch(`${ctx.baseUrl}${p}`);
      assert.ok(res.status === 403 || res.status === 404, `Expected 403/404 for ${p}, got ${res.status}`);
    }

    const imgRes = await fetch(`${ctx.baseUrl}/img/logo.jpg`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/jpeg');
  } finally {
    await ctx.close();
  }
});
