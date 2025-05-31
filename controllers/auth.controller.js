const User = require('../models/user.model.js')
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    // Basic validation
    if (!email || !password) {
      return res.status(400).json({
        data: null,
        error: "Email and password are required",
      });
    }

    const user = await User.findOne({ email }).select('+password'); // explicitly select password

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        data: null,
        error: "Invalid credentials",
      });
    }

    const token = jwt.sign({ userId: user._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    // Transform user data for response
    const userData = transformUserForResponse(user);

    // Set cookie
    setAuthCookie(res, token);

    return res.status(200).json({
      data: userData,
      message: "Login successful",
      error: null,
    });
  } catch (err) {
    console.error("[LOGIN ERROR]", err);
    return res.status(500).json({
      data: null,
      error: "An error occurred during login",
    });
  }
};

// Helper functions
function transformUserForResponse(user) {
  return {
    fullName: user.fullName,
    email: user.email,
    avatarUrl: user.avatarUrl,
    // ... other non-sensitive fields
  };
}

function setAuthCookie(res, token) {
  const isProd = process.env.NEXT_PUBLIC_ENVIROMENT?.includes("prod");

  res.cookie('auth_token', token, {
    domain: isProd ? "proxymarket.io" : "localhost",
    httpOnly: true,
    path: '/',
    secure: isProd,
    sameSite: isProd ? 'lax' : 'strict',
    maxAge: 604800000, // 1 week in milliseconds
    ...(isProd && {
      // Additional production-only settings
    })
  });
}

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: "User not found" },
      );
    }

    if (user.resetCodeExpiry && user.resetCodeExpiry > new Date()) {
      return res.status(400).json(
        {
          message: "Reset code already sent",
          data: null,
          error: "Reset code already sent",
        },
      );
    }

    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    user.resetCode = resetCode;
    user.resetCodeExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes
    await user.save();

    // You can trigger email sending here using a mailer service

    return res.status(200).json(
      { message: "Reset code sent", data: { resetCode }, error: null },
    );
  } catch (err) {
    console.error("[FORGET PASSWORD ERROR]", err);
    return res.status(500).json(
      { message: "Server error", data: null, error: err.message },
    );
  }
}

const logout = async (req, res) => {
  try {
    res.clearCookie('auth_token', {
      domain: process.env.NEXT_PUBLIC_ENVIROMENT?.includes("prod") ? "proxymarket.io" : undefined,
      path: '/',
      httpOnly: true,
      secure: process.env.NEXT_PUBLIC_ENVIROMENT?.includes("prod"),
      sameSite: 'lax',
    });

    return res.status(200).json(
      {
        data: true,
        message: "Logged out successfully",
        error: false,
      },
    );
  } catch (error) {
    console.error("Logout error:", error);
    return res.status(500).json(
      {
        data: false,
        message: "Failed to logout",
        error: true,
      },
    );
  }
}

const register = async (req, res) => {
  try {
    const { fullName, email, password } = await req.body;

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(400).json(
        {
          data: null,
          message: null,
          error: "User already exists",
        },
      );
    }

    const hashed = await bcrypt.hash(password, 10);
    const newUser = await User.create({
      fullName,
      email,
      password: hashed,
    });

    const token = jwt.sign({ userId: newUser._id }, process.env.JWT_SECRET, {
      expiresIn: "7d",
    });

    const data = {
      fullName: newUser.fullName,
      email: newUser.email,
      avatarUrl: newUser.avatarUrl,
      resetCode: newUser.resetCode,
      resetCodeExpiry: newUser.resetCodeExpiry,
      nowPaymentAccountId: newUser.nowPaymentAccountId,
      isSubscribed: newUser.isSubscribed,
      subscriptionExpiryDate: newUser.subscriptionExpiryDate,
      balance: newUser.balance,
      package: newUser.package,
      paymentId: newUser.paymentId,
      transferId: newUser.transferId,
      isAdmin: newUser.isAdmin,
      digitalProducts: newUser.digitalProducts,
    }; // token returned in response

    res.cookie('auth_token', token, {
      domain: process.env.NEXT_PUBLIC_ENVIROMENT?.includes("prod") ? "proxymarket.io" : "localhost",
      httpOnly: true,
      path: '/',
      secure: process.env.NEXT_PUBLIC_ENVIROMENT?.includes("prod"),
      sameSite: 'lax',
      maxAge: 60 * 60 * 24 * 7 * 1000, // 1 week in milliseconds
    });

    return res.status(200).json(
      {
        data,
        message: "Registered successfully",
        error: null,
      },
    );
  } catch (err) {
    console.error("[REGISTER ERROR]", err);
    return res.status(500).json(
      {
        data: null,
        message: null,
        error: "Internal Server Error",
      },
    );
  }
}

const resetPassword = async (req, res) => {
  try {
    const { resetCode, password, confirmPassword } = await req.body;

    const user = await User.findOne({ resetCode });
    if (!user) {
      return res.status(404).json(
        { message: "Reset code not found", data: null, error: "Reset code not found" },
      );
    }

    if (user.resetCodeExpiry && user.resetCodeExpiry < new Date()) {
      return res.status(400).json(
        {
          message: "Reset code expired",
          data: null,
          error: "Reset code expired",
        },
      );
    }

    if (password !== confirmPassword) {
      return res.status(400).json(
        {
          message: "Passwords do not match",
          data: true,
          error: "Passwords do not match",
        },
      );
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    user.password = hashedPassword;
    user.resetCode = null;
    user.resetCodeExpiry = null;
    await user.save();

    return res.status(200).json(
      { message: "Password updated successfully", data: true, error: null },
    );
  } catch (err) {
    console.error("[RESET PASSWORD ERROR]", err);
    return res.status(500).json(
      { message: "Server error", data: null, error: err.message },
    );
  }
}

const updatePassword = async (req, res) => {
  const SALT_ROUNDS = 10;

  try {
    const authToken = req.cookies.auth_token;

    if (!authToken) {
      return res.status(401).json({
        message: "Unauthorized: Missing token",
        data: null,
        error: "MISSING_TOKEN",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(authToken, process.env.JWT_SECRET);
    } catch (jwtError) {
      console.error("JWT Verification Error:", jwtError.message);
      return res.status(401).json({
        message: `Unauthorized: ${jwtError.message}`,
        data: null,
        error: "INVALID_TOKEN",
      });
    }

    const userId = decoded?.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized: Invalid token payload",
        data: null,
        error: "INVALID_PAYLOAD",
      });
    }

    const { currentPassword, newPassword, newPasswordConfirm } = req.body;

    if (!currentPassword || !newPassword || !newPasswordConfirm) {
      return res.status(400).json({
        message:
          "Missing required fields (currentPassword, newPassword, newPasswordConfirm)",
      });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: "USER_NOT_FOUND",
      });
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.password
    );

    if (!isCurrentPasswordValid) {
      return res.status(401).json({
        message: "Incorrect current password",
        data: null,
        error: "INCORRECT_PASSWORD",
      });
    }

    if (newPassword !== newPasswordConfirm) {
      return res.status(400).json({
        message: "New passwords do not match",
        data: null,
        error: "PASSWORD_MISMATCH",
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters long",
        data: null,
        error: "PASSWORD_TOO_SHORT",
      });
    }

    if (currentPassword === newPassword) {
      return res.status(400).json({
        message: "New password cannot be the same as the current password",
        data: null,
        error: "PASSWORD_SAME_AS_CURRENT",
      });
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, SALT_ROUNDS);
    user.password = hashedNewPassword;
    await user.save();

    return res.json({
      message: "Password updated successfully",
      data: null,
      error: false,
    });
  } catch (error) {
    return res.status(500).json({
      message: "Internal Server Error",
      error: error.message || "An unknown error occurred",
    });
  }
};

const updateProfile = async (req, res) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let userId; // So it's accessible in the catch block

  try {
    const auth_token = req.cookies.auth_token;

    if (!auth_token) {
      return res.status(401).json({
        message: "Unauthorized: Missing token",
        data: null,
        error: "MISSING_TOKEN",
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    } catch (jwtError) {
      console.error("JWT Verification Error:", jwtError.message);
      return res.status(401).json({
        message: `Unauthorized: ${jwtError.message}`,
        data: null,
        error: "INVALID_TOKEN",
      });
    }

    if (!decoded || !decoded.userId) {
      return res.status(401).json({
        message: "Unauthorized: Invalid token payload",
        data: null,
        error: "INVALID_PAYLOAD",
      });
    }

    userId = decoded.userId;

    const currentUser = await User.findById(userId);
    if (!currentUser) {
      return res.status(404).json({
        message: "User associated with token not found",
        data: null,
        error: "USER_NOT_FOUND",
      });
    }

    const { fullName, avatarUrl, email } = req.body;
    const updateData = {};

    // Validate fullName
    if (fullName !== undefined) {
      if (typeof fullName !== "string" || fullName.trim() === "") {
        return res.status(400).json({
          message: "Full name cannot be empty",
          data: null,
          error: "FULL_NAME_EMPTY",
        });
      }
      updateData.fullName = fullName.trim();
    }

    // Validate avatarUrl
    if (avatarUrl !== undefined) {
      if (typeof avatarUrl !== "string") {
        return res.status(400).json({
          message: "Avatar URL must be a string",
          data: null,
          error: "AVATAR_URL_NOT_STRING",
        });
      }
      updateData.avatarUrl = avatarUrl;
    }

    // Validate email
    if (email !== undefined) {
      const trimmedEmail = email.trim().toLowerCase();
      if (!emailRegex.test(trimmedEmail)) {
        return res.status(400).json({
          message: "Invalid email format",
          data: null,
          error: "INVALID_EMAIL_FORMAT",
        });
      }

      if (trimmedEmail !== currentUser.email) {
        const existingUser = await User.findOne({ email: trimmedEmail });
        if (existingUser) {
          return res.status(409).json({
            message: "Email address is already in use",
            data: null,
            error: "EMAIL_ALREADY_IN_USE",
          });
        }
        updateData.email = trimmedEmail;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        message: "No fields provided for update or no changes detected",
        data: null,
        error: "NO_CHANGES_DETECTED",
      });
    }

    const updatedUser = await User
      .findByIdAndUpdate(
        userId,
        { $set: updateData },
        { new: true, runValidators: true }
      )
      .select(
        "fullName email avatarUrl isSubscribed subscriptionExpiryDate balance createdAt updatedAt"
      );

    return res.json({
      message: "Profile updated successfully",
      data: updatedUser,
      error: false,
    });
  } catch (error) {
    console.error(`Error updating profile for user ID ${userId || "(unknown)"}:`, error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "An unknown error occurred",
    });
  }
}

const verifyToken = async (req, res) => {
  try {
    const token = req.cookies.auth_token;

    if (!token) {
      return res.status(401).json({
        message: "Unauthorized",
        data: null,
        error: "Unauthorized",
      });
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User
      .findById(decoded.userId)
      .select("-password -resetCode -resetCodeExpiry");

    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: "Invalid token",
      });
    }

    return res.status(200).json({
      message: "Token is valid",
      data: { user },
      error: null,
    });
  } catch (err) {
    console.error("[VERIFY TOKEN ERROR]", err);
    return res.status(401).json({
      message: "Invalid token",
      data: null,
      error: err.message,
    });
  }
}

module.exports = {
  login,
  forgotPassword,
  logout,
  register,
  resetPassword,
  updatePassword,
  updateProfile,
  verifyToken
};
