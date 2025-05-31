const User = require('../models/user.model')
const jwt = require('jsonwebtoken')

const authenticateUser = async (req, res) => {
  const auth_token = req.cookies && req.cookies["auth_token"];

  if (!auth_token) {
    return res.status(401).json(
      { message: "Unauthorized: Missing token", data: null, error: true }
    );
  }

  try { 
    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { message: "Invalid token payload", data: null, error: true }
      );
    }

    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: true }
      );
    }

    return { userId: decoded.userId, isValid: true };
  } catch (error) {
    return res.status(401).json(
      {
        message: `Authentication failed: ${error.message}`,
        data: null,
        error: true,
      },
    );
  }
}

module.exports = authenticateUser;