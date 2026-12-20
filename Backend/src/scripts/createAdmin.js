require('dotenv').config();
const readline = require('node:readline/promises');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const UserModel = require('../models/user.model');

async function main() {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    try {
        const emailFromEnv = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
        const email = emailFromEnv || String(await rl.question('Admin email: ')).trim().toLowerCase();

        if (!email) {
            throw new Error('An admin email is required.');
        }
        if (!process.env.MONGO_URI) {
            throw new Error('MONGO_URI is missing. Check Backend/.env.');
        }

        await mongoose.connect(process.env.MONGO_URI);

        try {
            let user = await UserModel.findOne({ email });

            if (!user) {
                const usernameFromEnv = String(process.env.ADMIN_USERNAME || '').trim();
                const username = usernameFromEnv || String(await rl.question('Admin username: ')).trim();
                const passwordFromEnv = String(process.env.ADMIN_PASSWORD || '').trim();
                const password = passwordFromEnv || String(await rl.question('Admin password: ')).trim();

                if (!username || !password) {
                    throw new Error('Admin username and password are required when creating a new admin.');
                }

                user = await UserModel.create({
                    username,
                    email,
                    password: await bcrypt.hash(password, 10),
                    role: 'admin'
                });
                console.log(`\nCreated admin user: ${email}`);
            } else {
                user.role = 'admin';
                await user.save();
                console.log(`\nPromoted existing user to admin: ${email}`);
            }

            console.log('You can now log in at http://localhost:5173/login');
            console.log('After login you will be taken to /admin/whatsapp-jobs.');
        } finally {
            await mongoose.disconnect();
        }
    } finally {
        rl.close();
    }
}

main()
    .then(() => process.exit(0))
    .catch((error) => {
        console.error(`\n${error.message}`);
        process.exit(1);
    });
