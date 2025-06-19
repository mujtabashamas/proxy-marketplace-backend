const User = require("../models/user.model");
const Payment = require("../models/payment.model");
const Transaction = require("../models/transaction.model");
const axios = require("axios");

const {
  getNowPaymentsToken,
  getPaymentStatus,
  createDirectPayment,
} = require("../service/nowpayment.service");
const packages = require("../constants/packages.json");

const getUserBalance = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: "USER_NOT_FOUND",
      });
    }

    // Balance should be in Whole Number
    user.balance = Number(user.balance);

    // --- 6. Return Response ---
    return res.status(200).json({
      message: "User balance fetched successfully",
      data: {
        balance: user.balance, // Return the updated (or current) numeric balance for the target currency
        // balances: nowPaymentsBalances, // Return the full balances object from NowPayments
      },
      error: false,
    });
  } catch (error) {
    console.error(
      `Error fetching balance for user ID ${user._id || "(unknown)"}:`,
      error
    );

    // Generic internal error
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "An unknown error occurred",
    });
  }
};

/**
 * Creates a payment for a user
 *
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 *
 * @returns {Promise<Object>} - Response data
 *
 * @throws {Error} - If user is not found or payment creation fails
 */
const createUserPayment = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: true,
      });
    }

    const { price, currency } = req.body;
    if (!price || !currency) {
      return res.status(400).json({
        message: "Invalid request",
        data: null,
        error: true,
      });
    }

    console.log(price, currency);

    if (user.paymentId) {
      await Payment.findByIdAndDelete(user.paymentId);
      user.paymentId = null;
      await user.save();
    }

    let result = null;
    let token = await getNowPaymentsToken();
    if (token.error) {
      return res.status(500).json({
        message: token.message,
        data: null,
        error: true,
      });
    }
    token = token.data;

    try {
      // Always create a payment (remove transfer logic)
      const paymentResult = await createDirectPayment({
        price_amount: price,
        price_currency: "usd",
        pay_currency: currency,
      });
      if (paymentResult.error) {
        return res.status(500).json({
          message: paymentResult.message,
          data: null,
          error: true,
        });
      }

      // console.log(paymentResult);
      const paymentResp = paymentResult.data;
      // Payment logic
      const payment = await Payment.create({
        userId: user._id,
        amount: price,
        status: paymentResp.status,
        paymentId: paymentResp.payment_id,
        result: paymentResp,
        currency: paymentResp.pay_currency,
      });

      user.paymentId = payment._id;
      await user.save();

      return res.status(200).json({
        message: "Payment created",
        data: {
          type: "payment",
          result: payment,
        },
        error: false,
      });
    } catch (error) {
      console.error(
        "NOWPayments payment error:",
        error?.response?.data || error.message
      );
      return res.status(500).json({
        message: "Payment processing failed",
        data: null,
        error: true,
      });
    }
  } catch (error) {
    console.error("Subscription creation error:", error);
    return res.status(500).json({
      message: "Internal server error",
      data: null,
      error: true,
    });
  }
};

const deposits = async (req, res) => {
  let userId; // For logging in catch block

  try {
    userId = req.user._id;

    // --- 2. Connect DB & Verify User Exists (Optional but good practice) ---
    // Optional: Check if user still exists in DB
    const userExists = req.user;
    if (!userExists) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: "USER_NOT_FOUND",
      });
    }

    // --- 3. Fetch Finished Payments (Deposits) ---
    const deposits = await Payment.find({
      userId: userId, // Filter by the authenticated user's ID
      status: { $in: ["finished", "waiting"] }, // Filter by status 'finished'
    }).sort({ createdAt: -1 }); // Sort by newest first
    // --- Fetch Transactions ---
    const transactions = await Transaction.find({
      userId: userId,
    })
      .sort({ createdAt: -1 })
      .populate("productId");
    // .select("-result -userId -amount -currency"); // Select fields to return, exclude sensitive/internal ones

    // console.log(transactions);

    // --- 4. Return Response ---
    return res.json({
      message: "Deposit and transaction history fetched successfully",
      data: { deposits, transactions },
      error: false,
    });
  } catch (error) {
    console.error(
      `Error fetching deposits for user ID ${userId || "(unknown)"}:`,
      error
    );

    // Generic internal error
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "An unknown error occurred",
    });
  }
};

const newPayment = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res
        .status(404)
        .json({ message: "User not found", data: null, error: true });
    }

    user.paymentId = null;
    await user.save();

    return res.status(200).json({
      message: "User paymentId set to null successfully",
      data: { userId: user._id, paymentId: user.paymentId },
      error: false,
    });
  } catch (error) {
    console.error("Error setting paymentId to null:", error);
    return res
      .status(500)
      .json({ message: "Internal server error", data: null, error: true });
  }
};

const getStatus = async (req, res) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({
        message: "User not authenticated",
        data: null,
        error: true,
      });
    }

    // Check if user has a pending payment
    if (user.paymentId) {
      const payment = await Payment.findById(user.paymentId);
      if (!payment) {
        return res.status(404).json({
          message: "Payment not found",
          data: null,
          error: true,
        });
      }

      const paymentStatus = await getPaymentStatus(payment.result.payment_id);
      // console.log(paymentStatus.data);
      if (paymentStatus?.data) {
        if (paymentStatus?.data?.payment_status === "finished") {
          // user.isSubscribed = true;
          // user.subscriptionExpiryDate = new Date(
          //   new Date().getTime() + user.package.durationDays * 24 * 60 * 60 * 1000
          // );
          user.paymentId = null;
          await user.save();

          payment.result = {
            ...payment.result,
            ...paymentStatus?.data,
            status: paymentStatus?.data?.payment_status,
          };
          payment.status = paymentStatus?.data?.payment_status;
          await payment.save();

          return res.status(200).json({
            message: "Payment completed",
            data: {
              type: "payment-completed",
              result: payment.result,
            },
            error: false,
          });
        } else {
          // check valid until, if expired then make null
          let validDate = payment?.result?.valid_until;
          if (validDate && new Date(validDate) < new Date()) {
            user.paymentId = null;
            await user.save();
            return res.status(200).json({
              message: "Payment expired",
              data: {
                type: "payment-expired",
                result: payment.result,
              },
              error: false,
            });
          }

          payment.result = {
            ...payment.result,
            ...paymentStatus?.data,
            status: paymentStatus?.data?.payment_status,
          };
          payment.status = paymentStatus?.data?.payment_status;
          await payment.save();
          return res.status(200).json({
            message: "Pending payment found",
            data: {
              type: "payment",
              result: payment.result,
            },
            error: false,
          });
        }
      }
    }

    let payments = await Payment.find({
      userId: user._id,
      status: "finished",
    });
    payments = payments.map((payment) => payment.result);

    // Return current subscription if no payment is pending
    return res.status(200).json({
      message: "Subscription status fetched successfully",
      data: {
        isSubscribed: user.isSubscribed,
        subscriptionExpiryDate: user.subscriptionExpiryDate,
        package: user.package,
        payments,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error getting subscription status:", error);
    return res.status(500).json({
      message: "Internal server error",
      data: null,
      error: true,
    });
  }
};

const nowPaymentWebhook = async (req, res) => {
  try {
    const paymentData = req.body;
    console.log("paymentData");
    console.log(paymentData);

    if (paymentData?.payment_id) {
      const payment = await Payment.findOne({
        paymentId: paymentData?.payment_id,
      });
      if (!payment) {
        return res.status(404).json({
          message: "Payment not found",
          data: null,
          error: true,
        });
      }

      payment.status = paymentData?.payment_status;
      payment.result = paymentData;
      await payment.save();

      let user = await User.findById(payment.userId);
      if (user) {
        if (paymentData.payment_status === "finished") {
          user.balance += parseFloat(paymentData.outcome_amount);
        }
        user.paymentId = null;
        await user.save();
      }
    }

    return res.status(200).json({
      message: "Payment status updated successfully",
      data: true,
      error: false,
    });
  } catch (error) {
    console.error("Error getting subscription status:", error);
    return res
      .status(500)
      .json({ message: "Internal server error", data: null, error: true });
  }
};

const getCurrency = async (req, res) => {
  try {
    const response = await axios.get(
      "https://api.nowpayments.io/v1/currencies",
      {
        headers: {
          "x-api-key": process.env.NOW_PAYMENTS_API_KEY,
        },
      }
    );
    return res.status(200).json({
      message: "Currency fetched successfully",
      data: response.data,
      error: false,
    });
  } catch (error) {
    console.error("Error getting currency:", error);
    return res.status(500).json({
      message: "Internal server error",
      data: null,
      error: true,
    });
  }
};

module.exports = {
  createUserPayment,
  deposits,
  newPayment,
  getStatus,
  getUserBalance,
  nowPaymentWebhook,
  getCurrency,
};
