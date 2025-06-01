const userModel = require("../models/user.model");
const transferModel = require("../models/transfer.model");
const paymentModel = require("../models/payment.model");
const transactionModel = require("../models/transaction.model");
const { getNowPaymentsToken, getUserBalance } = require("../service/nowpayment.service");
const digitalProductModel = require("../models/digital.product.model");
const modemModel = require("../models/modem.model");
const serverModel = require("../models/server.model");
const productModel = require("../models/product.model");
const settingModel = require("../models/setting.model");
const ProxySDK = require("../proxy-sdk");
const SALT_ROUNDS = 10;

const getUsersBalance = async (req, res) => {
  try {
    // Get all users with nowPaymentAccountId
    const users = await userModel
      .find({
        nowPaymentAccountId: { $ne: null },
      })
      .select("_id fullName email nowPaymentAccountId balance");

    if (!users || users.length === 0) {
      return res.status(200).json(
        {
          message: "No users with NowPayment accounts found",
          data: null,
          error: false,
        },
      );
    }

    // Get NowPayments token
    const tokenResponse = await getNowPaymentsToken();
    if (tokenResponse.error) {
      return res.status(500).json(
        {
          message: "Failed to get NowPayments token",
          data: null,
          error: true,
        },
      );
    }

    // Process users sequentially to avoid rate limiting
    const results = [];
    const errors = [];

    for (const user of users) {
      try {
        // Get user balance from NowPayments
        const balanceResponse = await getUserBalance(user.nowPaymentAccountId);

        if (balanceResponse.error) {
          errors.push({
            userId: user._id,
            email: user.email,
            error: balanceResponse.message,
          });
          continue;
        }

        // Find USDT balance (or other preferred currency)
        const balances = balanceResponse.data;
        let usdtBalance = 0;

        // Look for USDT balance (typically usdtbsc or similar)
        const usdtEntry = balances.find(
          (b) =>
            b.currency.toLowerCase().includes("usdt") ||
            b.currency.toLowerCase() === "usdtbsc"
        );

        if (usdtEntry) {
          usdtBalance = parseFloat(usdtEntry.amount) || 0;
        } else if (balances.length > 0) {
          // If no USDT, use the first available balance
          usdtBalance = parseFloat(balances[0].amount) || 0;
        }

        // Update user balance in database
        await userModel.findByIdAndUpdate(
          user._id,
          { $set: { balance: usdtBalance } },
          { new: true }
        );

        results.push({
          userId: user._id,
          email: user.email,
          fullName: user.fullName,
          previousBalance: user.balance,
          newBalance: usdtBalance,
          updated: true,
        });

        // Add a small delay to prevent overwhelming the API
        await new Promise((resolve) => setTimeout(resolve, 200));
      } catch (userError) {
        errors.push({
          userId: user._id,
          email: user.email,
          error: userError.message || "Unknown error processing user",
        });
      }
    }

    return res.status(200).json(
      {
        message: `Updated balances for ${results.length} users. Failed: ${errors.length}`,
        data: {
          updated: results,
          errors: errors,
          summary: {
            total: users.length,
            successful: results.length,
            failed: errors.length,
          },
        },
        error: errors.length > 0,
      },
    );
  } catch (error) {
    console.error("Error updating user balances:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        error: error.message || error,
        data: null,
      },
    );
  }
}

const updateUserBalance = async (req, res) => {
  try {
    // This could be used for manual triggers with additional parameters
    const { userID: specificUserId } = req.query;

    // Build query based on parameters
    const query = { nowPaymentAccountId: { $ne: null } };
    if (specificUserId) {
      query._id = specificUserId;
    }

    // Get users matching the query
    const users = await userModel
      .find(query)
      .select("_id fullName email nowPaymentAccountId balance");

    if (!users || users.length === 0) {
      return res.status(200).json(
        {
          message: "No matching users found",
          data: null,
          error: false,
        },
      );
    }

    // Get NowPayments token
    const tokenResponse = await getNowPaymentsToken();
    if (tokenResponse.error) {
      return res.status(500).json(
        {
          message: "Failed to get NowPayments token",
          data: null,
          error: true,
        },
      );
    }

    // Process users sequentially
    const results = [];
    const errors = [];

    for (const user of users) {
      try {
        const balanceResponse = await getUserBalance(user.nowPaymentAccountId);

        if (balanceResponse.error) {
          errors.push({
            userId: user._id,
            email: user.email,
            error: balanceResponse.message,
          });
          continue;
        }

        // Find USDT balance
        const balances = balanceResponse.data;
        let usdtBalance = 0;

        const usdtEntry = balances.find(
          (b) =>
            b.currency.toLowerCase().includes("usdt") ||
            b.currency.toLowerCase() === "usdtbsc"
        );

        if (usdtEntry) {
          usdtBalance = parseFloat(usdtEntry.amount) || 0;
        } else if (balances.length > 0) {
          usdtBalance = parseFloat(balances[0].amount) || 0;
        }

        // Update user balance
        await userModel.findByIdAndUpdate(
          user._id,
          { $set: { balance: usdtBalance } },
          { new: true }
        );

        results.push({
          userId: user._id,
          email: user.email,
          fullName: user.fullName,
          previousBalance: user.balance,
          newBalance: usdtBalance,
          updated: true,
        });

        await new Promise((resolve) => setTimeout(resolve, 200));
      } catch (userError) {
        errors.push({
          userId: user._id,
          email: user.email,
          error: userError.message || "Unknown error processing user",
        });
      }
    }

    return res.status(200).json(
      {
        message: `Updated balances for ${results.length} users. Failed: ${errors.length}`,
        data: {
          updated: results,
          errors: errors,
          summary: {
            total: users.length,
            successful: results.length,
            failed: errors.length,
          },
        },
        error: errors.length > 0,
      },
    );
  } catch (error) {
    console.error("Error updating user balances:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        error: error.message || error,
        data: null,
      },
    );
  }
}

const getUsers = async (req, res) => {
  try {
    const { q } = req.query;

    let users;
    if (q) {
      users = await userModel
        .find({
          $or: [
            { fullName: { $regex: q, $options: "i" } },
            { email: { $regex: q, $options: "i" } },
          ],
        })
        .select("-password");
    } else {
      users = await userModel.find({}).select("-password");
    }
    if (!users) {
      return res.status(404).json({ message: "No users found", data: null, error: true });
    }

    return res.status(200).json({
      message: "Users fetched successfully",
      data: users,
      error: false,
    });
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", data: null, error: error.message || error },
    );
  }
}

const createUser = async (req, res) => {
  try {
    const body = req.body;
    if (!body.email || !body.name) {
      return res.status(400).json(
        { message: "Missing required fields (email, name)", data: null, error: true }
      );
    }
    const existingUser = await userModel.findOne({ email: body.email });
    if (existingUser) {
      return res.status(409).json(
        { message: "User with this email already exists", data: null, error: true }
      );
    }

    // Hash password if provided
    let hashedPassword;
    if (body.password) {
      hashedPassword = await bcrypt.hash(body.password, SALT_ROUNDS);
    } else {
      // Generate a default password if none provided
      const defaultPassword = "REDACTED";
      hashedPassword = await bcrypt.hash(defaultPassword, SALT_ROUNDS);
    }

    // Create user with provided data
    const userData = {
      fullName: body.name,
      email: body.email,
      password: hashedPassword,
      role: body.role || "user",
      status: body.status || "active",
      isAdmin: body.role === "admin", // Set isAdmin flag based on role
    };

    const newUser = new userModel(userData);
    await newUser.save();
    const userResponse = newUser.toObject();
    delete userResponse.password;

    return res.status(201).json(
      { message: "User created successfully", data: userResponse, error: false }
    );
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", data: null, error: error.message || error },
    );
  }
}

const updateUser = async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) {
      return res.status(400).json(
        { message: "User ID is required for update", data: null, error: true }
      );
    }

    const updateBody = req.body;
    const updateData = {};

    // Map name to fullName if provided
    if (updateBody.name) {
      updateData.fullName = updateBody.name;
    }

    console.log(updateBody);

    // Copy other fields
    if (updateBody.email) updateData.email = updateBody.email;
    if (updateBody.role) {
      updateData.role = updateBody.role;
      updateData.isAdmin = updateBody.role === "admin"; // Update isAdmin flag based on role
    }
    if (updateBody.status) updateData.status = updateBody.status;
    if (updateBody.balance >= 0) updateData.balance = updateBody.balance;

    const updatedUser = await userModel.findByIdAndUpdate(
      userId,
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (updateBody.balanceAdjustment) {
      const transaction = await transactionModel.create({
        userId: userId,
        amount: updateBody.balanceAdjustment,
        type: `Credit ${updateBody.adjustmentType === "add" ? "Added" : "Removed"
          }`,
        notes: updateBody.creditNotes,
        currency: "USD",
      });
      await transaction.save();
    }

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found", data: null, error: true });
    }

    return res.status(200).json({
      message: "User updated successfully",
      data: updatedUser,
      error: false,
    });
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", data: null, error: error.message || error },
    );
  }
}

const deleteUser = async (req, res) => {
  try {
    const { userId } = req.query;
    if (!userId) {
      return res.status(400).json(
        { message: "User ID is required for deletion", data: null, error: true }
      );
    }

    let password = null;
    try {
      const body = req.body;
      password = body.password;
    } catch (e) {
      return res.status(400).json(
        { data: null, error: true, message: "Password required." }
      );
    }
    if (!password) {
      return res.status(400).json(
        { data: null, error: true, message: "Password required." },
      );
    }

    if (!authResult.userId) {
      return res.status(400).json(
        { data: null, error: true, message: "Admin email required." }
      );
    }
    const admin = await userModel.findOne({
      _id: authResult.userId,
      isAdmin: true,
    });
    if (!admin) {
      return res.status(403).json(
        {
          data: null,
          error: true,
          message: "Admin not found or not authorized.",
        }
      );
    }
    const isMatch = await bcrypt.compare(password, admin.password);
    if (!isMatch) {
      return res.status(401).json(
        { data: null, error: true, message: "Incorrect password." }
      );
    }

    const deletedUser = await userModel.findByIdAndDelete(userId);
    if (!deletedUser) {
      return res.status(404).json(
        { data: null, error: true, message: "User not found" }
      );
    }
    // Delete all related ports
    const ports = await digitalProductModel.find({ userId: userId });
    for (const port of ports) {
      await digitalProductModel.findByIdAndUpdate(port._id, {
        $set: {
          userId: null,
        },
      });
    }
    return res.status(200).json({
      message: "User deleted successfully",
      data: { id: userId },
      error: false,
    });
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", data: null, error: error.message || error },
    );
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getUsersBalance,
  updateUserBalance,
};