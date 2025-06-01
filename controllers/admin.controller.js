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

const getAnalytics = async (req, res) => {
  try {
    const totalUsers = await userModel.countDocuments();
    const subscribedUsers = await userModel.countDocuments({
      isSubscribed: true,
    });
    const pendingTransfers = await transferModel.countDocuments({
      status: "waiting",
    });
    const finishedTransfers = await transferModel.countDocuments({
      status: "finished",
    });

    // Payment counts
    const pendingPayments = await paymentModel.countDocuments({
      status: "pending",
    });
    const finishedPayments = await paymentModel.countDocuments({
      status: "finished",
    });
    // Calculate total payments (pending + finished)
    const totalPayments = pendingPayments + finishedPayments;

    // Calculate total revenue from finished transfers
    const revenueAggregation = await paymentModel.aggregate([
      { $match: { status: "finished" } }, // Filter for finished transfers
      { $group: { _id: null, totalRevenue: { $sum: "$result.amount_received" } } }, // Sum the 'amount' field
    ]);

    // Extract the total revenue, default to 0 if no finished transfers
    const totalRevenue =
      revenueAggregation.length > 0 ? revenueAggregation[0].totalRevenue : 0;

    const analyticsData = {
      totalUsers,
      subscribedUsers,
      pendingTransfers,
      finishedTransfers,
      pendingPayments,
      finishedPayments,
      totalPayments,
      totalRevenue,
    };

    const transactions = await transactionModel.find({});
    const users = await userModel.find({});

    return res.status(200).json({
      message: "Admin analytics fetched successfully",
      data: {
        analyticsData,
        transactions,
        users,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error fetching admin analytics:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      error: error.message || error,
    });
  }
}

const getPayment = async (req, res) => {
  try {
    const { status, userId } = req.query;

    // --- Filtering Logic ---
    const baseFilter = {};

    if (
      status &&
      ["pending", "finished", "failed", "expired"].includes(status)
    ) {
      // Validate status from paymentModel enum
      baseFilter.status = status;
    }

    if (userId) {
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json(
          { message: "Invalid User ID format" }
        );
      }
      baseFilter.userId = userId;
    }

    // --- Fetch Filtered Payments ---
    // Add sorting, default to newest first. Add pagination if needed.
    const payments = await paymentModel
      .find(baseFilter)
      .populate("userId", "fullName") // Populate user details (name and email only)
      .sort({ createdAt: -1 }); // Sort by creation date descending

    // --- Analytics Calculation ---

    if (status) baseFilter.status = status;
    if (userId) baseFilter.userId = userId;

    const totalPayments = await paymentModel.countDocuments(baseFilter);
    const pendingPayments = await paymentModel.countDocuments({
      ...baseFilter,
      status: "pending",
    });
    const finishedPayments = await paymentModel.countDocuments({
      ...baseFilter,
      status: "finished",
    });

    // Calculate total value of finished payments (assuming 'amount' field represents value)
    const revenueAggregation = await paymentModel.aggregate([
      { $match: { ...baseFilter, status: "finished" } }, // Filter for finished payments
      { $group: { _id: null, totalAmount: { $sum: "$amount" } } }, // Sum the 'amount' field
    ]);
    const totalRevenue =
      revenueAggregation.length > 0 ? revenueAggregation[0].totalAmount : 0;

    const analyticsData = {
      totalPayments,
      pendingPayments,
      finishedPayments,
      totalRevenue, // Use the calculated total revenue from payments
    };

    // --- Response ---
    return res.status(200).json({
      message: "Payments fetched successfully",
      data: {
        payments: payments, // The filtered list of payments
        analytics: analyticsData, // The analytics card data
      },
      error: false,
    });
  } catch (error) {
    console.error("Error fetching payments:", error);
    if (error.kind === "ObjectId") {
      // Catch invalid ObjectId from populate or filter
      return res.status(400).json(
        { message: "Invalid ID format provided" }
      );
    }
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error }
    );
  }
}

const getSetting = async (req, res) => {
  let setting = await settingModel.findOne();
  if (!setting) {
    setting = await settingModel.create({});
  }
  return res.json({
    error: false,
    data: {
      pricing: setting.pricing,
      defaultSettings: setting.defaultSettings,
    },
  });
}

const updateSetting = async (req, res) => {
  let setting = await settingModel.findOne();
  if (!setting) {
    setting = await settingModel.create({});
  }
  const {
    daily,
    weekly,
    monthly,
    uploadLimit,
    downloadLimit,
    quota,
    quotaType,
  } = req.body;
  // if (daily !== undefined) setting.pricing.daily = daily;
  // if (weekly !== undefined) setting.pricing.weekly = weekly;
  // if (monthly !== undefined) setting.pricing.monthly = monthly;
  if (uploadLimit !== undefined)
    setting.defaultSettings.uploadLimit = uploadLimit;
  if (downloadLimit !== undefined)
    setting.defaultSettings.downloadLimit = downloadLimit;
  if (quota !== undefined) setting.defaultSettings.quota = quota;
  if (quotaType !== undefined) setting.defaultSettings.quotaType = quotaType;
  setting.syncAll = false;
  await setting.save();

  // Find all servers
  const servers = await serverModel.find();

  // Process each server one by one
  for (const server of servers) {
    try {
      // Use the syncServerAll function to process each server
      // This will handle updating server status internally
      await syncServerAll(server);
    } catch (error) {
      console.error(`Error processing server ${server.name}:`, error);
      // Update server status to failed if there's an error
      await serverModel.findByIdAndUpdate(server._id, {
        $set: {
          status: "Failed",
          failedReason: error.message || "Unknown error",
        },
      });
    }
  }
  return res.json({
    error: false,
    data: {
      pricing: setting.pricing,
      defaultSettings: setting.defaultSettings,
    },
    message: "Settings updated successfully",
  });
}

const getTransactions = async (req, res) => {
  try {
    // Get query parameters
    const { page, limit, status, type, userId } = req.query;

    // Build the query
    const query = {};
    if (status) query.status = status;
    if (type) query.type = type;
    if (userId) query.userId = userId;

    // Calculate pagination
    const skip = (page - 1) * limit;

    // Fetch transactions with pagination and populate user and product details
    const transactions = await transactionModel
      .find(query)
      .populate("userId", "fullName email")
      // .populate("productId", "name")
      // .populate("digitalProductId", "portName")
      // .populate("serverId", "name")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    // Get total count for pagination
    const total = await transactionModel.countDocuments(query);
    const totalPages = Math.ceil(total / limit);

    return res.json({
      success: true,
      data: transactions,
      pagination: {
        total,
        page,
        limit,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1,
      },
    });
  } catch (error) {
    console.error("Error fetching transactions:", error);
    return res.status(500).json(
      { error: "Failed to fetch transactions", details: error.message },
    );
  }
}

const getTransfer = async (req, res) => {
  try {

    const { status, userId } = req.query;

    // --- Filtering Logic ---
    const filter = {};
    if (status) filter.status = status;
    if (userId) filter.userId = userId;
    // Add more filters as needed (e.g., date range)
    // const startDate = searchParams.get('startDate');
    // const endDate = searchParams.get('endDate');

    if (
      status &&
      ["waiting", "finished", "failed", "expired"].includes(status)
    ) {
      // Validate status
      filter.status = status;
    }
    if (userId) {
      if (!mongoose.Types.ObjectId.isValid(userId)) {
        return res.status(400).json(
          { message: "Invalid User ID format" }
        );
      }
      filter.userId = userId;
    }
    // Example date range filtering (requires date parsing and validation)
    // if (startDate) filter.createdAt = { ...filter.createdAt, $gte: new Date(startDate) };
    // if (endDate) filter.createdAt = { ...filter.createdAt, $lte: new Date(endDate) };

    // --- Fetch Filtered Transfers ---
    // Add sorting, default to newest first. Add pagination if needed.
    const transfers = await transferModel
      .find(filter)
      .populate("userId", "name email") // Populate user details (name and email only)
      .sort({ createdAt: -1 }); // Sort by creation date descending

    // --- Analytics Calculation ---
    const totalTransfers = await transferModel.countDocuments(); // Total overall
    const pendingTransfers = await transferModel.countDocuments({
      status: "waiting",
    });
    const finishedTransfers = await transferModel.countDocuments({
      status: "finished",
    });

    // Calculate total revenue from finished transfers
    const revenueAggregation = await transferModel.aggregate([
      { $match: { status: "finished" } },
      { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
    ]);
    const totalRevenue =
      revenueAggregation.length > 0 ? revenueAggregation[0].totalRevenue : 0;

    const analyticsData = {
      totalTransfers,
      pendingTransfers,
      finishedTransfers,
      totalRevenue,
    };

    // --- Response ---
    return res.json({
      message: "Transfers fetched successfully",
      data: {
        transfers, // The filtered list of transfers
        analytics: analyticsData, // The analytics card data
      },
      error: false,
    });
  } catch (error) {
    console.error("Error fetching transfers:", error);
    if (error.kind === "ObjectId") {
      // Catch invalid ObjectId from populate or filter
      return res.status(400).json(
        { message: "Invalid ID format provided" },
      );
    }
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error },
    );
  }
}

module.exports = {
  getAnalytics,
  getPayment,
  getSetting,
  updateSetting,
  getTransactions,
  getTransfer
};
