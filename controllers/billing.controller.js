const User = require('../models/user.model');
const Payment = require('../models/payment.model');
const Transaction = require('../models/transaction.model');

const {
  getNowPaymentsToken,
  createSubPartnerAccount,
  getUserBalance,
  createPayment, getPaymentStatus
} = require("../service/nowpayment.service");
const jwt = require("jsonwebtoken");

const createPaymentFromAdmin = async (req, res) => {
  try {
    const auth_token = req.cookies?.auth_token; const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json({
        message: "Unauthorized",
        data: null,
        error: "Unauthorized",
      });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: true,
      });
    }

    const { price } = req.body;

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

    // Create sub-partner account if not exists
    if (!user.nowPaymentAccountId) {
      try {
        result = await createSubPartnerAccount(user, token);
        if (result.error) {
          return res.status(500).json({
            message: result.message,
            data: null,
            error: true,
          });
        }
        const accountId = result.data;
        console.log("accountId :~~", result.data);
        user.nowPaymentAccountId = accountId;
        await user.save();
      } catch (error) {
        console.error("NOWPayments account creation error:", error);
        return res.status(500).json({
          message: "Failed to create payment account",
          data: null,
          error: true,
        });
      }
    }

    // Check balance
    try {
      const balanceResult = await getUserBalance(user.nowPaymentAccountId);

      if (balanceResult.error) {
        return res.status(500).json({
          message: balanceResult.message,
          data: null,
          error: true,
        });
      }

      // Always create a payment (remove transfer logic)
      const paymentResult = await createPayment(user, token, price);
      if (paymentResult.error) {
        return res.status(500).json({
          message: paymentResult.message,
          data: null,
          error: true,
        });
      }

      const paymentResp = paymentResult.data;
      // Payment logic
      const payment = await Payment.create({
        userId: user._id,
        amount: price,
        status: paymentResp.status,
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
}

const createSubscription = async (req, res) => {
  try {
    const auth_token = req.cookies?.auth_token; const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json(
        { message: "Unauthorized", data: null, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const user = await userModel.findById(decoded.userId);
    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: true },
        { status: 404 }
      );
    }

    const { packageId } = req.body;
    const selectedPackage = packages.find((pkg) => pkg.uniqueId === packageId);
    if (!selectedPackage) {
      return res.status(404).json(
        { message: "Package not found", data: null, error: true }
      );
    }

    let result = null;
    let token = await getNowPaymentsToken();
    if (token.error) {
      return res.status(500).json(
        { message: token.message, data: null, error: true }
      );
    }
    token = token.data;

    // Create sub-partner account if not exists
    if (!user.nowPaymentAccountId) {
      try {
        result = await createSubPartnerAccount(user, token);
        if (result.error) {
          return res.status(500).json(
            { message: result.message, data: null, error: true }
          );
        }
        const accountId = result.data;
        user.nowPaymentAccountId = accountId;
        await user.save();
      } catch (error) {
        console.error("NOWPayments account creation error:", error);
        return res.status(500).json(
          {
            message: "Failed to create payment account",
            data: null,
            error: true,
          }
        );
      }
    }

    // Check balance
    try {
      result = await getUserBalance(user.nowPaymentAccountId);
      console.log("result", result);
      if (result.error) {
        return res.status(500).json(
          { message: result.message, data: null, error: true }
        );
      }
      // Always create a payment (remove transfer logic)
      result = await createPayment(user, token, selectedPackage.price);
      if (result.error) {
        return res.status(500).json(
          { message: result.message, data: null, error: true }
        );
      }
      const paymentResp = result.data;
      // Payment logic
      const payment = await paymentModel.create({
        userId: user._id,
        amount: selectedPackage.price,
        status: paymentResp.status,
        result: paymentResp,
        currency: selectedPackage.currency,
      });

      payment.orderId = paymentResp.payment_id;
      await payment.save();

      user.paymentId = payment._id;
      user.package = selectedPackage;
      await user.save();

      return res.status(200).json({
        message: "Payment created",
        data: {
          type: "payment",
          result: paymentResp,
        },
        error: false,
      });
    } catch (error) {
      console.error(
        "NOWPayments payment error:",
        error?.response?.data || error.message
      );
      return res.status(500).json(
        { message: "Payment processing failed", data: null, error: true }
      );
    }
  } catch (error) {
    console.error("Subscription creation error:", error);
    return res.status(500).json(
      { message: "Internal server error", data: null, error: true }
    );
  }
}

const deposits = async (req, res) => {
  let userId; // For logging in catch block

  try {
    // --- 1. Authentication ---
    const auth_token = req.cookies?.auth_token;
    if (!auth_token) {
      return res.status(401).json(
        {
          message: "Unauthorized: Missing token",
          data: null,
          error: "MISSING_TOKEN",
        },
      );
    }

    let decoded;
    try {
      decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    } catch (jwtError) {
      console.error("JWT Verification Error:", jwtError.message);
      return res.status(401).json(
        {
          message: `Unauthorized: ${jwtError.message}`,
          data: null,
          error: "INVALID_TOKEN",
        },
      );
    }

    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        {
          message: "Unauthorized: Invalid token payload",
          data: null,
          error: "INVALID_PAYLOAD",
        },
      );
    }

    userId = decoded.userId;

    // --- 2. Connect DB & Verify User Exists (Optional but good practice) ---
    // Optional: Check if user still exists in DB
    const userExists = await User.exists({ _id: userId });
    if (!userExists) {
      return res.status(404).json(
        { message: "User not found", data: null, error: "USER_NOT_FOUND" },
      );
    }

    // --- 3. Fetch Finished Payments (Deposits) ---
    const deposits = await paymentModel
      .find({
        userId: userId, // Filter by the authenticated user's ID
        status: { $in: ["finished", "waiting"] }, // Filter by status 'finished'
      })
      .sort({ createdAt: -1 }); // Sort by newest first
    // --- Fetch Transactions ---
    const transactions = await Transaction
      .find({ userId: userId })
      .sort({ createdAt: -1 })
      .populate("productId");
    // .select("-result -userId -amount -currency"); // Select fields to return, exclude sensitive/internal ones

    console.log(transactions);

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
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "An unknown error occurred",
      },
    );
  }
}

const newPayment = async (req, res) => {

  try {
    const auth_token = req.cookies?.auth_token; const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json(
        { message: "Unauthorized", data: null, error: "Unauthorized" },
      );
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: true },
      );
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
    return res.status(500).json(
      { message: "Internal server error", data: null, error: true },
    );
  }
}

const getStatus = async (req, res) => {
  try {
    const auth_token = req.cookies?.auth_token; const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json(
        { message: "Unauthorized", data: null, error: "Unauthorized" },
      );
    }

    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json(
        {
          message: "User not authenticated",
          data: null,
          error: true,
        },
      );
    }

    // Check if user has a pending payment
    if (user.paymentId) {
      const payment = await Payment.findById(user.paymentId);
      if (!payment) {
        return res.status(404).json(
          {
            message: "Payment not found",
            data: null,
            error: true,
          },
        );
      }

      const paymentStatus = await getPaymentStatus(payment.result.payment_id);
      console.log(paymentStatus.data);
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

          let result = await getUserBalance(user.nowPaymentAccountId);
          if (result.error) {
            return res.status(500).json(
              { message: result.message, data: null, error: true },
              { status: 500 }
            );
          }

          console.log("result", result);
          user.balance =
            result?.data?.find((item) => item.currency === "usdtbsc")?.amount ||
            user.balance;
          await user.save();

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
        type: "subscription",
        isSubscribed: user.isSubscribed,
        subscriptionExpiryDate: user.subscriptionExpiryDate,
        package: user.package,
        payments,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error getting subscription status:", error);
    return res.status(500).json(
      {
        message: "Internal server error",
        data: null,
        error: true,
      },
    );
  }
}

const postStatus = async (req, res) => {
  try {
    const auth_token = req.cookies?.auth_token; const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);

    if (!decoded) {
      return res.status(401).json(
        { message: "Unauthorized", data: null, error: "Unauthorized" },
      );
    }

    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: true },
      );
    }

    const { paymentId, status } = req.body;

    const payment = await Payment.findById(paymentId);
    if (!payment) {
      return res.status(404).json(
        { message: "Payment not found", data: null, error: true },
      );
    }

    payment.status = status;
    await payment.save();

    return res.status(200).json({
      message: "Payment status updated successfully",
      data: payment,
      error: false,
    });
  } catch (error) {
    console.error("Error getting subscription status:", error);
    return res.status(500).json(
      { message: "Internal server error", data: null, error: true },
    );
  }
}

const getUserBalanceFromAdmin = async (req, res) => {
  let userId; // For logging in catch block

  try {
    // --- 1. Authentication ---
    const auth_token = req.cookies?.auth_token;
    if (!auth_token) {
      return res.status(401).json(
        {
          message: "Unauthorized: Missing token",
          data: null,
          error: "MISSING_TOKEN",
        },
      );
    }

    let decoded;
    try {
      decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    } catch (jwtError) {
      console.error("JWT Verification Error:", jwtError.message);
      return res.status(401).json(
        {
          message: `Unauthorized: ${jwtError.message}`,
          data: null,
          error: "INVALID_TOKEN",
        },
      );
    }

    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        {
          message: "Unauthorized: Invalid token payload",
          data: null,
          error: "INVALID_PAYLOAD",
        },
      );
    }

    userId = decoded.userId;

    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json(
        { message: "User not found", data: null, error: "USER_NOT_FOUND" },
      );
    }

    // --- 3. Check NowPayments Account ID ---
    if (!user.nowPaymentAccountId) {
      console.warn(`User ${userId} does not have a nowPaymentAccountId.`);
      return res.status(200).json(
        {
          message:
            "User does not have a payment account ID linked. Returning stored balance.",
          data: { balance: user.balance, balances: {} }, // Return empty balances object
          error: "NO_PAYMENT_ACCOUNT_ID",
        },
      );
    }

    // --- 4. Call NowPayments API ---
    const balanceResponse = await getUserBalance(user.nowPaymentAccountId);

    // Check for API error or missing result structure
    if (balanceResponse.error || !balanceResponse.data) {
      console.error(
        `Failed to fetch/parse NowPayments balance for user ${userId}:`,
        balanceResponse.message || "Missing result structure"
      );
      return res.status(502).json(
        {
          message:
            "Failed to fetch latest balance from payment provider. Returning stored balance.",
          data: { balance: user.balance, balances: {} }, // Return empty balances object
          error: "PROVIDER_API_ERROR",
        },
      );
    }

    // --- 5. Parse Balance & Update DB ---
    // const nowPaymentsBalances = balanceResponse.data?.result?.balances; // This is now an OBJECT
    // let targetBalanceAmount = 0; // Default to 0

    // Access the balance for the primary currency (e.g., 'usdtbsc') directly by key
    // const targetCurrency = "usdtbsc"; // Or make this configurable
    // const targetBalanceData = nowPaymentsBalances?.[targetCurrency]; // Access using bracket notation

    // if (targetBalanceData && targetBalanceData.amount !== undefined) {
    //   const numericAmount = parseFloat(targetBalanceData.amount); // Amount might be number or string
    //   if (!isNaN(numericAmount)) {
    //     targetBalanceAmount = numericAmount;
    //   } else {
    //     console.warn(
    //       `Could not parse balance amount '${targetBalanceData.amount}' for user ${userId} and currency ${targetCurrency}`
    //     );
    //   }
    // } else {
    //   console.log(
    //     `No balance found for currency ${targetCurrency} for user ${userId} in NowPayments response object.`
    //   );
    // }

    // Update the user's balance field in the database if it differs
    // if (user.balance !== targetBalanceAmount) {
    //   console.log(
    //     `Updating balance for user ${userId} from ${user.balance} to ${targetBalanceAmount}`
    //   );
    //   user.balance = targetBalanceAmount;
    //   await user.save();
    // } else {
    //   console.log(
    //     `Balance for user ${userId} (${targetBalanceAmount}) is already up-to-date.`
    //   );
    // }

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
      `Error fetching balance for user ID ${userId || "(unknown)"}:`,
      error
    );

    // Generic internal error
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "An unknown error occurred",
      },
    );
  }
}


module.exports = {
  createPaymentFromAdmin,
  createSubscription,
  deposits,
  newPayment,
  getStatus,
  postStatus,
  getUserBalanceFromAdmin
}
