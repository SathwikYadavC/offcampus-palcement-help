const mongoose = require('mongoose');

const blacklistTokenSchema = new mongoose.Schema({
    token: {
        type: String,
        required: [true, 'Token is required to blacklist'],
        unique: [true, 'Token already blacklisted']
    }
}, {
    timestamps: true
});

const tokenBlacklistModel = mongoose.model('blacklistTokens', blacklistTokenSchema);

module.exports = tokenBlacklistModel;