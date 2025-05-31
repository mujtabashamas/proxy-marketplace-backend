const jwt = require('jsonwebtoken');
const APIError = require("../utils/APIError");
const CONSTANTS = require('../constants');
const userModel = require('../models/user.model');

const authenticate = async (req, res, next) => {
  const token = req.cookies.auth_token;
  if (!token) {
    return res.status(401).json({ message: 'No token provided', data: null, error: true });
  }

  try {
    const decoded = jwt.verify(token, CONSTANTS.TOKEN_SECRET);
    const user = await userModel.findById(decoded.user._id);

    if (!user) {
      return res.status(401).json({ message: 'User not found', data: null, error: true });
    }

    // Check if session is still active and update last activity
    if (user.activeSession && user.activeSession.isActive) {
      const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000);

      if (user.activeSession.lastActivity < fiveMinutesAgo) {
        // Session expired, clear it
        user.activeSession = {
          isActive: false,
          deviceId: null,
          lastActivity: null
        };
        await user.save();
      } else {
        // Update last activity
        user.activeSession.lastActivity = new Date();
        await user.save();
      }
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Token verification error:', error);
    return res.status(401).json({ message: 'Invalid token', data: null, error: true });
  }
};

module.exports = authenticate;