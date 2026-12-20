const userModel = require('../models/user.model');
const tokenBlacklistModel = require('../models/blacklist.model');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

/**
 * @name registerUserController
 * @description register a new user
 * @access Public
 */
async function registerUserController(req, res) {

    const { username, email, password } = req.body;

    if (!username || !email || !password) {
        return res.status(400).json({ message: 'Please provide username, email and password' });
    }

    const isUserAlreadyExists = await userModel.findOne({ 
        $or: [ { username}, {email} ]
    });

    if (isUserAlreadyExists) {
        return res.status(400).json({ message: 'User already exists with this username or email' });
    }

    const hash = await bcrypt.hash(password, 10);

    const user = await userModel.create({
        username,
        email,
        password: hash
    });

    const token = jwt.sign(
        { id: user._id, username: user.username, role: user.role || 'user' },
        process.env.JWT_SECRET,
        { expiresIn: '3d' }
    ); 

    res.cookie('token', token)

    res.status(201).json({
        message: 'User registered successfully',
        user: {
            id: user._id,
            username: user.username,
            email: user.email,
            skills: user.skills,
            role: user.role || 'user'
        },
    })



}

/**
 * @name loginUserController
 * @description login a user
 * @access Public
 */
async function loginUserController(req, res) {
    const { email, password } = req.body;   

    const user = await userModel.findOne({ email });

    if (!user) {
        return res.status(400).json({ message: 'Invalid email or password' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
        return res.status(400).json({ message: 'Invalid email or password' });
    }

    const token = jwt.sign(
        { id: user._id, username: user.username, role: user.role || 'user' },
        process.env.JWT_SECRET,
        { expiresIn: '3d' }
    );

    res.cookie('token', token)

    res.status(200).json({
        message: 'User logged in successfully',
        user: {
            id: user._id,
            username: user.username,
            email: user.email,
            skills: user.skills,
            role: user.role || 'user'
        },
    })
}

/**
 * @name logoutUserController
 * @description logout a user
 * @access Public
 */

async function logoutUserController(req, res) {
    const token = req.cookies.token;

    if (token) {
        await tokenBlacklistModel.create({ token });
    }

    res.clearCookie('token');
    res.status(200).json({ message: 'User logged out successfully' });
}

/**
 * @name getUserController
 * @description get the logged in user
 * @access Private
 */
async function getUserController(req, res) {
    const user = await userModel.findById(req.user.id);

    res.status(200).json({
        message: 'User details fetched successfully',
        user: {
            id: user._id,
            username: user.username,
            email: user.email,
            skills: user.skills,
            role: user.role || 'user'
        },
    })
}


module.exports = {
    registerUserController,
    loginUserController,
    logoutUserController,
    getUserController
}