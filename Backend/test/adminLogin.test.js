const assert = require('node:assert/strict');
const test = require('node:test');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const userModel = require('../src/models/user.model');
const { loginUserController, getUserController } = require('../src/controllers/auth.controller');

test('admin login returns role, sets a role-bearing cookie, and get-user preserves it', async (t) => {
    const originalFindOne = userModel.findOne;
    const originalFindById = userModel.findById;
    const originalSecret = process.env.JWT_SECRET;

    process.env.JWT_SECRET = 'test-admin-login-secret';

    const adminUser = {
        _id: 'admin_1',
        username: 'admin',
        email: 'admin@example.com',
        password: await bcrypt.hash('correct-password', 10),
        skills: [],
        role: 'admin'
    };

    userModel.findOne = async () => adminUser;
    userModel.findById = async () => adminUser;

    t.after(() => {
        userModel.findOne = originalFindOne;
        userModel.findById = originalFindById;
        if (originalSecret === undefined) {
            delete process.env.JWT_SECRET;
        } else {
            process.env.JWT_SECRET = originalSecret;
        }
    });

    const app = express();
    app.use(express.json());
    app.use(cookieParser());
    app.post('/login', loginUserController);
    app.get('/get-user', (req, res) => {
        const token = req.cookies?.token;
        req.user = jwt.verify(token, process.env.JWT_SECRET);
        return getUserController(req, res);
    });

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    t.after(() => new Promise((resolve) => server.close(resolve)));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const badPassword = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminUser.email, password: 'wrong' })
    });
    assert.equal(badPassword.status, 400);

    const response = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminUser.email, password: 'correct-password' })
    });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.user.role, 'admin');

    const cookieHeader = response.headers.get('set-cookie');
    assert.ok(cookieHeader, 'login sets a token cookie');
    const token = cookieHeader.match(/token=([^;]+)/)?.[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    assert.equal(decoded.role, 'admin');
    assert.equal(decoded.id, 'admin_1');

    const getResponse = await fetch(`${baseUrl}/get-user`, {
        headers: { Cookie: `token=${token}` }
    });
    const getPayload = await getResponse.json();
    assert.equal(getPayload.user.role, 'admin');
});
