const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

const tokenBlacklistModel = require('../src/models/blacklist.model');
const { requireAdmin } = require('../src/middlewares/auth.middleware');

async function withServer(handler) {
    const app = express();
    app.use(cookieParser());
    app.get('/admin-only', requireAdmin, (req, res) => {
        res.status(200).json({ user: req.user });
    });

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
        return await handler(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
}

test('requireAdmin blocks missing/invalid/non-admin tokens and accepts admin tokens', async (t) => {
    const originalFindOne = tokenBlacklistModel.findOne;
    const originalSecret = process.env.JWT_SECRET;

    tokenBlacklistModel.findOne = async () => null;
    process.env.JWT_SECRET = 'test-admin-secret';

    t.after(() => {
        tokenBlacklistModel.findOne = originalFindOne;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    await withServer(async (baseUrl) => {
        const noToken = await fetch(`${baseUrl}/admin-only`);
        assert.equal(noToken.status, 401);

        const nonAdminToken = jwt.sign(
            { id: 'u1', username: 'user', role: 'user' },
            process.env.JWT_SECRET
        );
        const nonAdmin = await fetch(`${baseUrl}/admin-only`, {
            headers: { Cookie: `token=${nonAdminToken}` }
        });
        assert.equal(nonAdmin.status, 403);

        const adminToken = jwt.sign(
            { id: 'a1', username: 'admin', role: 'admin' },
            process.env.JWT_SECRET
        );
        const admin = await fetch(`${baseUrl}/admin-only`, {
            headers: { Cookie: `token=${adminToken}` }
        });
        assert.equal(admin.status, 200);
        const payload = await admin.json();
        assert.equal(payload.user.role, 'admin');
    });
});
