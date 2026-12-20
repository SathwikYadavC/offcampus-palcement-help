const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
    username:{
        type: String,
        required: true,
        unique: [ true, 'Username already exists']
    },

    email:{
        type: String,
        required: true,
        unique: [ true, 'Account already exists with this Email afddress']
    },

    password:{
        type: String,
        required: true
    },

    skills: {
        type: [String],
        default: []
    },

    role: {
        type: String,
        enum: ['user', 'admin'],
        default: 'user',
        index: true
    }
})

const userModel = mongoose.model('users', userSchema);

module.exports = userModel;