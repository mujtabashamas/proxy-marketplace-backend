const userModel = require("../models/user.model");
const transferModel = require("../models/transfer.model");
const paymentModel = require("../models/payment.model");
// payment.model might not be needed if amount is on transferModel
// import { paymentModel } from "@/models/payment.model";
const transactionModel = require("../models/transaction.model");
const authenticateAdmin = require("../service/adminAuthentication");
const { getNowPaymentsToken, getUserBalance } = require("../service/nowpayment.service");
const digitalProductModel = require("../models/digital.product.model");
const modemModel = require("../models/modem.model");
const serverModel = require("../models/server.model");
const productModel = require("../models/product.model");
const settingModel = require("../models/setting.model");
const ProxySDK = require("../proxy-sdk");
const SALT_ROUNDS = 10;

// CRUD handler functions for digital products
const handleGetDigitalProducts = async (req, res) => {
  const { id: productId } = req.query;

  // If ID is provided, get a single product
  if (productId) {
    if (!mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json(
        { message: "Invalid product ID format", data: null, error: true }
      );
    }

    const product = await digitalProductModel.findById(productId);
    if (!product) {
      return res.status(404).json(
        { message: "Digital product not found", data: null, error: true }
      );
    }

    return res.status(200).json({
      message: "Digital product fetched successfully",
      data: product,
      error: false,
    });
  }

  // Get all products without filters
  const products = await digitalProductModel
    .find({ archived: false })
    .sort({ createdAt: -1 })
    .populate("userId", "fullName email");

  return res.status(200).json({
    message: "Digital products fetched successfully",
    data: products,
    error: false,
  });
}

const handleCreateDigitalProduct = async (req, res) => {
  const body = req.body;

  // Basic validation
  const requiredFields = [
    "country",
    "carrier",
    "region",
    "ipAddress",
    "portHttp",
    "portSocks5",
    "username",
    "password",
    "proxyType",
    "price",
    "expirationDate",
    "portUID"
  ];

  const missingFields = requiredFields.filter(
    (field) => !body.hasOwnProperty(field)
  );

  if (missingFields.length > 0) {
    return res.status(400).json(
      {
        message: `Missing required fields: ${missingFields.join(", ")}`,
        data: null,
        error: true,
      },
      { status: 400 }
    );
  }

  // Validate proxyType enum
  if (!["mobile", "residential", "datacenter"].includes(body.proxyType)) {
    return res.status(400).json(
      {
        message:
          "Invalid proxyType. Must be one of: mobile, residential, datacenter",
        data: null,
        error: true,
      },
    );
  }

  // Set default values for fields that weren't provided
  const newProductData = {
    ...body,
    archived: false, // Always create non-archived
    status: body.status || "active", // Default to active
    createdAt: new Date(),
  };

  // Create the new product
  const newProduct = new digitalProductModel(newProductData);
  await newProduct.save();

  return res.status(201).json(
    {
      message: "Digital product created successfully",
      data: newProduct,
      error: false,
    },
  );
}

const handleUpdateDigitalProduct = async (req, res) => {
  const { id, ...updates } = req.body;

  if (!id) {
    return res.status(400).json(
      { message: "Product ID is required for update", data: null, error: true }
    );
  }

  // Don't allow updating archived status here (use dedicated endpoint)
  delete updates.archived;

  // Validate proxyType if it's being updated
  if (
    updates.proxyType &&
    !["mobile", "residential", "datacenter"].includes(updates.proxyType)
  ) {
    return res.status(400).json(
      {
        message:
          "Invalid proxyType. Must be one of: mobile, residential, datacenter",
        data: null,
        error: true,
      },
    );
  }

  // Validate status if it's being updated
  if (
    updates.status &&
    !["active", "expired", "suspended"].includes(updates.status)
  ) {
    return res.status(400).json(
      {
        message: "Invalid status. Must be one of: active, expired, suspended",
        data: null,
        error: true,
      },
    );
  }

  const updatedProduct = await digitalProductModel.findByIdAndUpdate(
    id,
    { $set: updates },
    { new: true, runValidators: true }
  );

  if (!updatedProduct) {
    return res.status(404).json(
      { message: "Digital product not found", data: null, error: true }
    );
  }

  return res.status(200).json({
    message: "Digital product updated successfully",
    data: updatedProduct,
    error: false,
  });
}

const handleArchiveDigitalProduct = async (req, res) => {
  const { id } = req.body;

  if (!id) {
    return res.status(400).json(
      {
        message: "Product ID is required for archiving",
        data: null,
        error: true,
      }
    );
  }

  // Dedicated endpoint to set archived to true
  const archivedProduct = await digitalProductModel.findByIdAndUpdate(
    id,
    { $set: { archived: true } },
    { new: true }
  );

  if (!archivedProduct) {
    return res.status(404).json(
      { message: "Digital product not found", data: null, error: true }
    );
  }

  return res.status(200).json({
    message: "Digital product archived successfully",
    data: { id: id, archived: true },
    error: false,
  });
}

// CRUD handler functions for servers
const handleGetServer = async (req, res) => {
  const { id } = req.body;
  const searchQuery = req.body.query;
  try {
    // If ID is provided, get a single server
    if (id) {
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json(
          { message: "Invalid server ID format", data: null, error: true }
        );
      }

      const server = await serverModel
        .findById(id)
        .populate("modems")
        .populate("digitalProducts");
      if (!server) {
        return res.status(404).json(
          { message: "Server not found", data: null, error: true }
        );
      }

      // Enrich server with counts
      const enrichedServer = {
        ...server.toObject(),
        modemCount: server.modems ? server.modems.length : 0,
        digitalProductCount: server.digitalProducts
          ? server.digitalProducts.length
          : 0,
      };

      return res.status(200).json({
        message: "Server fetched successfully",
        data: enrichedServer,
        error: false,
      });
    }

    // Build query for searching
    let query = {};
    if (searchQuery) {
      query = {
        $or: [
          { name: { $regex: searchQuery, $options: "i" } },
          { url: { $regex: searchQuery, $options: "i" } },
          { username: { $regex: searchQuery, $options: "i" } },
        ],
      };
    }

    // Get servers with optional search filter
    const servers = await serverModel
      .find(query)
      .sort({ createdAt: -1 })
      .populate("modems")
      .populate("digitalProducts");

    // Prepare summary
    let totalServers = servers.length;
    let totalModems = 0;
    let totalDigitalProducts = 0;

    const enrichedServers = servers.map((server) => {
      const modemCount = server.modems ? server.modems.length : 0;
      const digitalProductCount = server.digitalProducts
        ? server.digitalProducts.length
        : 0;
      totalModems += modemCount;
      totalDigitalProducts += digitalProductCount;
      return {
        ...server.toObject(),
        modemCount,
        digitalProductCount,
      };
    });

    const summary = {
      totalServers,
      totalModems,
      totalDigitalProducts,
    };

    const syncAll = await settingModel.findOne({ syncAll: true });

    return res.status(200).json({
      message: "Servers fetched successfully",
      data: enrichedServers,
      summary,
      syncAll: syncAll?.syncAll || false,
      error: false,
    });
  } catch (error) {
    console.error("Error fetching servers:", error);
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true }
    );
  }
}

const handleCreateServer = async (req, res) => {
  const body = await request.json();
  try {
    // Basic validation
    const requiredFields = ["name", "url", "username", "password"];

    const missingFields = requiredFields.filter(
      (field) => !body.hasOwnProperty(field)
    );

    if (missingFields.length > 0) {
      return res.status(400).json(
        {
          message: `Missing required fields: ${missingFields.join(", ")}`,
          data: null,
          error: true,
        }
      );
    }

    // Check if the server URL is live/working before saving
    // try {
    //   const controller = new AbortController();
    //   const timeout = setTimeout(() => controller.abort(), 5000);
    //   const basicAuth =
    //     "Basic " +
    //     Buffer.from(`${body.username}:${body.password}`).toString("base64");
    //   const res = await fetch(body.url, {
    //     method: "GET",
    //     signal: controller.signal,
    //     headers: {
    //       Authorization: basicAuth,
    //     },
    //   });

    //   clearTimeout(timeout);
    //   if (!res.ok) {
    //     return NextResponse.json(
    //       {
    //         message: `Server URL is not reachable (status: ${res.status})`,
    //         data: null,
    //         error: true,
    //       },
    //       { status: 400 }
    //     );
    //   }
    // } catch (err) {
    //   console.error("Fetch error:", err);
    //   return NextResponse.json(
    //     {
    //       message: `Server URL is not reachable or timed out: ${err.message}`,
    //       data: null,
    //       error: true,
    //     },
    //     { status: 400 }
    //   );
    // }

    // Create the new server
    const newServer = new serverModel({
      ...body,
      lastPing: new Date(),
    });

    await newServer.save();
    console.log(newServer);

    syncServerAll(newServer);

    return res.status(201).json(
      {
        message: "Server created successfully",
        data: newServer,
        error: false,
      }
    );
  } catch (error) {
    console.error("Error creating server:", error);
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true }
    );
  }
}

const handleUpdateServer = async (req, res) => {
  const { id, ...updates } = req.body;
  // Only allow name, username, and password to be updated
  const allowedFields = ["name", "url", "username", "password"];
  const filteredUpdates = {};
  for (const key of allowedFields) {
    if (updates[key] !== undefined) filteredUpdates[key] = updates[key];
  }
  try {
    if (!id) {
      return res.status(400).json(
        {
          message: "Server ID is required for update",
          data: null,
          error: true,
        }
      );
    }

    const updatedServer = await serverModel.findByIdAndUpdate(
      id,
      { $set: filteredUpdates },
      { new: true, runValidators: true }
    );

    if (!updatedServer) {
      return res.status(404).json(
        { message: "Server not found", data: null, error: true }
      );
    }

    return res.status(200).json({
      message: "Server updated successfully",
      data: updatedServer,
      error: false,
    });
  } catch (error) {
    console.error("Error updating server:", error);
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true }
    );
  }
}

const handleDeleteServer = async (req, res) => {
  const { id } = req.body;
  try {
    if (!id) {
      return res.status(400).json(
        {
          message: "Server ID is required for deletion",
          data: null,
          error: true,
        }
      );
    }

    // Find the server and its associated modems/products
    const server = await serverModel.findById(id);
    if (!server) {
      return res.status(404).json(
        { message: "Server not found", data: null, error: true }
      );
    }

    // Delete all modems linked to this server
    if (Array.isArray(server.modems) && server.modems.length > 0) {
      await modemModel.deleteMany({ _id: { $in: server.modems } });
    }
    // Delete all digital products linked to this server
    if (
      Array.isArray(server.digitalProducts) &&
      server.digitalProducts.length > 0
    ) {
      await digitalProductModel.deleteMany({
        _id: { $in: server.digitalProducts },
      });
    }

    // Finally, delete the server itself
    await serverModel.findByIdAndDelete(id);

    return res.status(200).json({
      message:
        "Server and all associated modems and ports deleted successfully",
      data: { id: id },
      error: false,
    });
  } catch (error) {
    console.error("Error in server handler:", error);
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true }
    );
  }
}

const handleGet = async (req, res) => {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q");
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
    return res.status(404).json({ message: "No users found" });
  }

  return res.status(200).json({
    message: "Users fetched successfully",
    data: users,
    error: false,
  });
}

const handlePost = async (req, res) => {
  const body = await req.json();
  if (!body.email || !body.name) {
    return res.status(400).json(
      { message: "Missing required fields (email, name)" }
    );
  }
  const existingUser = await userModel.findOne({ email: body.email });
  if (existingUser) {
    return res.status(409).json(
      { message: "User with this email already exists" }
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
}

const handlePut = async (req, res) => {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) {
    return res.status(400).json(
      { message: "User ID is required for update" }
    );
  }

  const updateBody = await req.json();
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
    return res.status(404).json({ message: "User not found" });
  }

  return res.status(200).json({
    message: "User updated successfully",
    data: updatedUser,
    error: false,
  });
}

const handleDelete = async (req, res) => {
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId");
  if (!userId) {
    return res.status(400).json(
      { message: "User ID is required for deletion" }
    );
  }

  const authResult = await authenticateAdmin(req);
  if (!authResult.isValid) {
    return authResult;
  }

  let password = null;
  try {
    const body = await req.json();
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
}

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

const getDigitalProducts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    return await handleGetDigitalProducts(req, res);
  } catch (error) {
    console.error("Error in digital product handler:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const createDigitalProducts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    return await handleCreateDigitalProduct(req, res);
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const updateDigitalProducts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    return await handleUpdateDigitalProduct(req, res);
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const archiveDigitalProducts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    return await handleArchiveDigitalProduct(req, res);
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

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

// Optional: Add a scheduled function that runs this update periodically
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

// Handle GET request to retrieve modems
const getModem = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    // Parse query parameters
    const { serverId, search } = req.query;

    // Build query filter
    let filter = {};

    // Apply server ID filter if provided
    if (serverId) {
      filter.sourceServer = serverId;
    }

    // Apply search filter if provided
    if (search) {
      // Search in multiple fields with regex
      filter.$or = [
        { imei: { $regex: search, $options: "i" } },
        { nick: { $regex: search, $options: "i" } },
        { "modem_details.MODEL": { $regex: search, $options: "i" } },
      ];
    }

    const modems = await modemModel
      .find(filter)
      .sort({ createdAt: -1 })
      .populate("digitalProducts")
      .populate("sourceServer");

    if (!modems || modems.length === 0) {
      return res.status(200).json(
        { message: "No modems found", data: { modem: [] }, error: false }
      );
    }

    return res.status(200).json({
      message: "Modems fetched successfully",
      data: {
        modem: modems,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error fetching modems:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

// Handle DELETE request to delete a modem and its associated ports
const deleteModem = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    // Get modem ID from URL
    const { modemId } = req.query;

    if (!modemId) {
      return res.status(400).json(
        { message: "Modem ID is required", data: null, error: true }
      );
    }

    // Find the modem first to get its associated server
    const modem = await modemModel.findById(modemId);
    if (!modem) {
      return res.status(404).json(
        { message: "Modem not found", data: null, error: true }
      );
    }

    // Delete associated digital products (ports)
    if (modem.digitalProducts && modem.digitalProducts.length > 0) {
      await Promise.all(
        modem.digitalProducts.map(async (productId) => {
          await digitalProductModel.findByIdAndDelete(productId);
        })
      );

      // Remove digital products from server's digitalProducts array
      if (modem.sourceServer) {
        await serverModel.findByIdAndUpdate(modem.sourceServer, {
          $pull: {
            modems: modemId,
            digitalProducts: { $in: modem.digitalProducts },
          },
        });
      }
    } else {
      // If no digital products, just remove modem from server
      if (modem.sourceServer) {
        await serverModel.findByIdAndUpdate(modem.sourceServer, {
          $pull: { modems: modemId },
        });
      }
    }

    // Delete the modem
    await modemModel.findByIdAndUpdate(modemId, {
      $set: { isArchived: true },
    });
    // await modemModel.findByIdAndDelete(modemId);

    return res.status(200).json({
      message: "Modem and associated ports deleted successfully",
      data: null,
      error: false,
    });
  } catch (error) {
    console.error("Error deleting modem:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const resetByUsb = async (req, res) => {
  try {

    // Get the IMEI from the request body
    const imei = req.body.imei;

    console.log(imei);

    if (!imei) {
      return res.status(400).json(
        { message: "IMEI is required", error: true },
        { status: 400 }
      );
    }

    const modem = await modemModel.findOne({ imei });

    if (!modem) {
      return res.status(404).json(
        { message: "Modem not found", error: true }
      );
    }

    const serverConfig = await serverModel.findOne({
      _id: modem.sourceServer,
    });

    if (!serverConfig) {
      return res.status(404).json(
        { message: "Server not found", error: true }
      );
    }
    // Call the SDK function to reset the modem
    const result = await resetModemByUsb(
      {
        baseURL: serverConfig.url,
        username: serverConfig.username,
        password: serverConfig.password,
      },
      imei
    );

    if (result.error) {
      return res.status(500).json(
        { message: result.message, error: true }
      );
    }

    return res.status(200).json({
      message: "Modem reset successfully",
      data: result.data,
      error: false,
    });
  } catch (error) {
    console.error("Error resetting modem:", error);
    return res.status(500).json(
      { message: "Failed to reset modem", error: error.message || error }
    );
  }
}

const rebootModem = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { imei } = req.body;

    // If modemId is provided but not imei, fetch the modem to get the imei
    let targetImei = imei;
    if (targetImei) {
      const modem = await modemModel.findOne({ imei: targetImei });
      const server = await serverModel.findById(modem.sourceServer);

      const auth = {
        username: server.username,
        password: server.password,
        baseURL: server.url,
      };
      if (!modem) {
        return res.status(404).json(
          { message: "Modem not found", error: true }
        );
      }

      // Validate that we have an IMEI to work with
      if (!targetImei) {
        return res.status(400).json(
          {
            message: "IMEI is required",
            error: true,
          }
        );
      }

      // Call the SDK function to reboot the modem
      const rebootResult = await ProxySDK.rebootModem(auth, targetImei);

      // Update the modem in the database with the last reboot time
      if (!rebootResult.error) {
        await modemModel.findOneAndUpdate(
          { imei: targetImei },
          {
            $set: { lastReboot: new Date() },
          }
        );
      }

      // Return appropriate response based on the SDK result
      if (rebootResult.error) {
        return res.status(500).json(
          {
            message: rebootResult.message || "Failed to reboot modem",
            error: rebootResult.error,
          }
        );
      }

      return res.status(200).json({
        message: rebootResult.message || "Modem reboot triggered successfully",
        error: false,
      });
    }
  } catch (error) {
    console.error("Error rebooting modem:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        error: error.message || "Unknown error occurred",
      }
    );
  }
}

const archieveModem = async (req, res) => {
  const { isValid, userId } = await authenticateAdmin(req);

  if (!isValid) {
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true }
    );
  }

  try {
    const { modemID, archieved } = req.body;

    if (!modemID) {
      return res.status(400).json(
        { message: "Modem ID is required", error: true }
      );
    }

    const modem = await modemModel.findById(modemID);

    if (!modem) {
      return res.status(404).json(
        { message: "Modem not found", error: true }
      );
    }

    modem.isArchived = archieved;
    await modem.save();

    return res.status(200).json({
      message: "Modem archived successfully",
      data: modem,
      error: false,
    });
  } catch (error) {
    console.error("Error archiving modem:", error);
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || "Unknown error occurred" }
    );
  }
}

const applySettings = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { imei } = req.body;

    // If modemId is provided but not imei, fetch the modem to get the imei
    let targetImei = imei;

    // Validate that we have an IMEI to work with
    if (!targetImei) {
      return res.status(400).json(
        {
          message: "IMEI is required",
          error: true,
        }
      );
    }

    const modem = await modemModel.findOne({ imei: targetImei });
    if (!modem) {
      return res.status(404).json(
        { message: "Modem not found", error: true }
      );
    }

    const server = await serverModel.findById(modem.sourceServer);

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    // Call the SDK function to apply settings to the modem
    const result = await ProxySDK.applyModemSettings(auth, targetImei);

    // Return appropriate response based on the SDK result
    if (result.error) {
      return res.status(500).json(
        {
          message: result.message || "Failed to apply modem settings",
          error: result.error,
        }
      );
    }

    // Fetch the latest modem status after applying settings
    const modemStatusResult = await ProxySDK.getModemStatus(auth, targetImei);

    if (!modemStatusResult.error && modemStatusResult.data) {
      // Update the modem in the database with all the latest data
      await modemModel.findOneAndUpdate(
        { imei: targetImei },
        {
          $set: {
            modem_details: modemStatusResult.data.modem_details || {},
            net_details: modemStatusResult.data.net_details || {},
            proxy_creds: modemStatusResult.data.proxy_creds || {},
            android: modemStatusResult.data.android || {},
            lastAppliedSettings: new Date(),
          },
        }
      );
    } else {
      // Just update the timestamp if we couldn't get full status
      await modemModel.findOneAndUpdate(
        { imei: targetImei },
        {
          $set: { lastAppliedSettings: new Date() },
        }
      );
    }

    return res.status(200).json({
      message: result.message || "Modem settings applied successfully",
      data: {
        settingsResult: result.data,
        modemStatus: modemStatusResult.data || null,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error applying modem settings:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        error: error.message || "Unknown error occurred",
      }
    );
  }
}

const getPayment = async (req, res) => {
  try {
    const { searchParams } = new URL(req.url);

    // --- Filtering Logic ---
    const baseFilter = {};
    const status = searchParams.get("status");
    const userId = searchParams.get("userId");
    // Add more filters as needed (e.g., date range, currency)
    // const currency = searchParams.get('currency');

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

// GET port information and stats
const getPortInfo = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { searchParams } = new URL(req.url);
    const portID = searchParams.get("portId");
    const serverId = searchParams.get("serverId");
    const modemId = searchParams.get("modemId");
    const userId = searchParams.get("userId");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const searchQuery = searchParams.get("query");

    // If a specific port is requested
    if (portID) {
      // Get all port information
      const port = await digitalProductModel
        .findOne({
          portID: portID,
        })
        .populate("userId");
      const modem = await modemModel.findById(port.modemId);
      const server = await serverModel.findById(port.serverId);
      const auth = {
        username: server.username,
        password: server.password,
        baseURL: server.url,
      };
      const ipRotationLog = await ProxySDK.getIPRotationLog(auth, modem.imei);
      console.log(ipRotationLog);
      let bandwidth;
      if (!startDate || !endDate) {
        bandwidth = await ProxySDK.getPortBandwidth(auth, portID);
      } else {
        bandwidth = await ProxySDK.getPortBandwidth(
          auth,
          portID,
          startDate,
          endDate
        );
      }
      const topHosts = await ProxySDK.getTopHosts(auth, portID);

      if (!port) {
        return res.json(
          { message: "Port not found", data: null, error: true },
          { status: 404 }
        );
      }

      const result = {
        message: "Port information retrieved successfully",
        data: {
          port: port,
          ipRotationLog: ipRotationLog.data,
          bandwidth: bandwidth.data,
          topHosts: topHosts.data,
        },
        error: null,
      };

      return res.json({
        message: result.message,
        data: result.data,
        error: false,
      });
    }
    // Search ports by modemID
    else if (modemId) {
      if (!mongoose.Types.ObjectId.isValid(modemId)) {
        return res.json(
          { message: "Invalid modem ID format", data: null, error: true },
          { status: 400 }
        );
      }

      const modem = await modemModel.findById(modemId);

      if (!modem) {
        return res.json(
          { message: "Modem not found", data: null, error: true },
          { status: 404 }
        );
      }

      // Find the digital products linked to this modem
      const digitalProducts = await digitalProductModel
        .find({
          modemId: modemId,
        })
        .populate("userId");

      return res.json({
        message: "Ports fetched successfully",
        data: {
          ports: digitalProducts,
          modems: [modem],
        },
        error: false,
      });
    }
    // Search ports by serverID
    else if (serverId) {
      if (!mongoose.Types.ObjectId.isValid(serverId)) {
        return res.json(
          { message: "Invalid server ID format", data: null, error: true },
          { status: 400 }
        );
      }

      // Find the digital products linked to this server
      const digitalProducts = await digitalProductModel
        .find({
          serverId: serverId,
        })
        .populate("userId");

      const modems = await modemModel.find({
        sourceServer: serverId,
      });

      return res.json({
        message: "Ports fetched successfully",
        data: {
          ports: digitalProducts,
          modems: modems,
        },
        error: false,
      });
    }
    // Search digital products by text query
    else if (searchQuery) {
      // Create a search query for multiple fields
      const query = {
        $or: [
          { portName: { $regex: searchQuery, $options: "i" } },
          { carrier: { $regex: searchQuery, $options: "i" } },
          // { country: { $regex: searchQuery, $options: "i" } },
          // { region: { $regex: searchQuery, $options: "i" } },
          { ipAddress: { $regex: searchQuery, $options: "i" } },
          { username: { $regex: searchQuery, $options: "i" } },
        ],
      };

      const digitalProducts = await digitalProductModel
        .find({
          ...query,
        })
        .populate("userId");
      const modems = await modemModel.find({
        sourceServer: {
          $in: digitalProducts.map((product) => product.serverId),
        },
      });

      return res.json({
        message: "Digital products found",
        data: {
          ports: digitalProducts,
          modems: modems,
        },
        error: false,
      });
    }
    // Search ports by userID
    else if (userId) {
      const ports = await digitalProductModel
        .find({ userId: userId })
        .populate("userId");
      const modems = await modemModel.find();

      return res.json({
        message: "Ports fetched successfully",
        data: {
          ports: ports,
          modems: modems,
        },
        error: false,
      });
    }
    // No search parameter provided
    else {
      const ports = await digitalProductModel.find({}).populate("userId");
      const modems = await modemModel.find({
        sourceServer: {
          $in: ports.map((product) => product.serverId),
        },
      });

      return res.json({
        message: "Ports fetched successfully",
        data: {
          ports: ports,
          modems: modems,
        },
        error: false,
      });
    }
  } catch (error) {
    console.error(`Error processing port request:`, error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const createPort = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    let {
      portID,
      IMEI,
      // portName,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
    } = req.body;

    // Generate unique credentials if not provided
    async function generateUnique(field, generator, model, dbField) {
      let value,
        exists,
        attempts = 0;
      do {
        value = generator();
        exists = await model.findOne({ [dbField]: value });
        attempts++;
      } while (exists && attempts < 10);
      return value;
    }

    if (!portID) {
      portID = await generateUnique(
        "portID",
        () => `XENPORT_${Math.floor(100 + Math.random() * 900)}`,
        digitalProductModel,
        "portID"
      );
    }
    if (!proxy_login) {
      proxy_login = await generateUnique(
        "proxy_login",
        () => {
          // Generate a more random username with letters and numbers
          const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
          const length = 8 + Math.floor(Math.random() * 4); // 8-11 characters
          let username = 'user_';
          for (let i = 0; i < length; i++) {
            username += chars.charAt(Math.floor(Math.random() * chars.length));
          }
          return username;
        },
        digitalProductModel,
        "username"
      );
    }
    if (!proxy_password) {
      proxy_password = await generateUnique(
        "proxy_password",
        () => {
          // Generate a strong random password with mixed case, numbers and special chars
          const upperChars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
          const lowerChars = 'abcdefghijklmnopqrstuvwxyz';
          const numbers = '0123456789';
          const specialChars = '!@#$%^&*()-_=+[]{}|;:,.<>?';
          const allChars = upperChars + lowerChars + numbers + specialChars;

          const length = 12 + Math.floor(Math.random() * 4); // 12-15 characters
          let password = '';

          // Ensure at least one of each type
          password += upperChars.charAt(Math.floor(Math.random() * upperChars.length));
          password += lowerChars.charAt(Math.floor(Math.random() * lowerChars.length));
          password += numbers.charAt(Math.floor(Math.random() * numbers.length));
          password += specialChars.charAt(Math.floor(Math.random() * specialChars.length));

          // Fill the rest randomly
          for (let i = 4; i < length; i++) {
            password += allChars.charAt(Math.floor(Math.random() * allChars.length));
          }

          // Shuffle the password characters
          return password.split('').sort(() => 0.5 - Math.random()).join('');
        },
        digitalProductModel,
        "password"
      );
    }
    if (!http_port) {
      http_port = await generateUnique(
        "http_port",
        () => Math.floor(8001 + Math.random() * (8999 - 8001 + 1)),
        digitalProductModel,
        "portHttp"
      );
    }
    if (!socks_port) {
      socks_port = await generateUnique(
        "socks_port",
        () => Math.floor(5001 + Math.random() * (5999 - 5001 + 1)),
        digitalProductModel,
        "portSocks5"
      );
    }

    // Check if a digital product already exists for this port
    const existingProduct = await digitalProductModel.findOne({
      portID: portID,
    });

    const setting = await settingModel.findOne({});

    const portData = {
      portID,
      IMEI,
      portName: portID,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
      PROXY_VALID_BEFORE: body?.PROXY_VALID_BEFORE || null,
      bandlimin:
        body?.bandlimin ||
        existingProduct?.bandlimin ||
        setting.defaultSettings.downloadLimit ||
        0,
      bandlimout:
        body?.bandlimout ||
        existingProduct?.bandlimout ||
        setting.defaultSettings.uploadLimit ||
        0,
      QUOTA_TYPE:
        body?.QUOTA_TYPE ||
        existingProduct?.QUOTA_TYPE ||
        setting.defaultSettings.quotaType ||
        "daily",
      bw_quota:
        body?.bw_quota ||
        existingProduct?.bw_quota ||
        setting.defaultSettings.quota ||
        0,
      OS: body?.OS || existingProduct?.OS || "",
      white_list: body?.white_list || [],
    };

    if (
      !portData.IMEI &&
      !portData.http_port &&
      !portData.portID &&
      portData.portName &&
      portData.proxy_login &&
      portData.proxy_password &&
      portData.socks_port
    ) {
      return res.status(400).json(
        {
          message:
            "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
          data: null,
          error: true,
        },
      );
    }

    const modem = await modemModel.findOne({ imei: portData.IMEI });

    if (!modem) {
      return res.status(404).json(
        { message: "Modem not found", data: null, error: true }
      );
    }
    const server = await serverModel.findById(modem.sourceServer);

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    // Step 1: Store the port data
    const storeResult = await ProxySDK.storePort(auth, portData);

    console.log(portData, auth, storeResult);

    if (storeResult.error) {
      return res.status(500).json(
        {
          message: storeResult.message || "Failed to store port",
          data: null,
          error: storeResult.error,
        },
      );
    }

    // Step 2: Apply settings to the port
    const applyResult = await ProxySDK.applyPortSettings(auth, portData.portID);

    // Instead of updating the modem document with proxies,
    // find or create a digital product for this port
    if (modem) {
      // Extract domain from server URL or use default
      const domain = server?.url || "example.com";

      // Prepare digital product data
      const digitalProductData = {
        portUID:
          existingProduct?.portUID ||
          `XenPort_${randomUUID().replace(/-/g, "").slice(0, 5)}`,
        carrier: modem.modem_details?.provider || "Unknown",
        portID: portData.portID,
        ipAddress: domain,
        portHttp: parseInt(portData.http_port) || existingProduct.portHttp,
        portSocks5: parseInt(portData.socks_port) || existingProduct.portSocks5,
        username: portData.proxy_login || existingProduct.username,
        password: portData.proxy_password || existingProduct.password,
        status: "active",
        modemId: modem._id,
        serverId: modem.sourceServer,
        portName: portData.portName,
        expirationDate:
          portData?.PROXY_VALID_BEFORE ||
          existingProduct?.expirationDate ||
          null,
        bandwidthlimin: portData?.bandlimin || existingProduct?.bandlimin || 0,
        bandwidthlimout:
          portData?.bandlimout || existingProduct?.bandlimout || 0,
        quotaType:
          portData?.QUOTA_TYPE || existingProduct?.QUOTA_TYPE || "daily",
        bw_quota: portData?.bw_quota || existingProduct?.bw_quota || 0,
        ipWhitelist: portData?.white_list || existingProduct?.ipWhitelist || [],
        OS: portData?.OS || existingProduct?.OS || "",
        isListed:
          body?.isListed === "off"
            ? false
            : body?.isListed === "on"
              ? true
              : existingProduct?.isListed,
      };

      console.log("this is digitalProductData :", digitalProductData);

      if (existingProduct) {
        // Update existing digital product
        await digitalProductModel.findByIdAndUpdate(existingProduct._id, {
          $set: digitalProductData,
        });
        if (body.isListed === "on") {
          const product = await productModel.findById(
            existingProduct.productId
          );
          if (product) {
            await productModel.findByIdAndUpdate(existingProduct.productId, {
              $set: {
                availablePorts: product.availablePorts + 1,
              },
            });
          }
        } else {
          const product = await productModel.findById(
            existingProduct.productId
          );
          if (product) {
            await productModel.findByIdAndUpdate(existingProduct.productId, {
              $set: {
                availablePorts: product.availablePorts - 1,
              },
            });
          }
        }
      } else {
        // Create new digital product
        const newDigitalProduct = await digitalProductModel.create(
          digitalProductData
        );
        await modemModel.findByIdAndUpdate(modem._id, {
          $push: { digitalProducts: newDigitalProduct._id },
        });
        await serverModel.findByIdAndUpdate(modem.sourceServer, {
          $push: { digitalProducts: newDigitalProduct._id },
        });
      }
    }

    if (applyResult.error) {
      return res.json({
        message: "Port data stored but settings could not be applied",
        data: {
          store: storeResult.data,
          apply: null,
        },
        error: applyResult.error,
      });
    }

    return res.json({
      message: "Port created and settings applied successfully",
      data: {
        store: storeResult.data,
        apply: applyResult.data,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error creating/updating port:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

// DELETE - Remove port from modem (purge port)
const deletePort = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { searchParams } = new URL(req.url);
    const portID = searchParams.get("portID");

    if (!portID) {
      return res.json(
        { message: "Port ID is required", data: null, error: true },
        { status: 400 }
      );
    }

    const port = await digitalProductModel.findOne({
      portID: portID,
    });

    const server = await serverModel.findById(port.serverId);

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    // Purge the port
    const purgeResult = await ProxySDK.purgePort(auth, portID);

    if (purgeResult.error) {
      return res.status(500).json(
        {
          message: purgeResult.message || "Failed to purge port",
          data: null,
          error: purgeResult.error,
        },
      );
    }

    // Remove the port from the modem in the database
    const modems = await modemModel.findById(port.modemId);

    if (port) {
      await digitalProductModel.findByIdAndDelete(port._id);
    }

    await modemModel.findByIdAndUpdate(modems._id, {
      $pull: { digitalProducts: port._id },
    });

    await serverModel.findByIdAndUpdate(modems.sourceServer, {
      $pull: { digitalProducts: port._id },
    });

    return res.json({
      message: "Port deleted successfully",
      data: purgeResult.data,
      error: false,
    });
  } catch (error) {
    console.error("Error deleting port:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const resetIP = async (req, res) => {
  try {
    // Check authentication
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    // Parse request body
    const imei = req.body.imei;

    // Validate request parameters
    if (!imei) {
      return res.json({ error: "IMEI is required" }, { status: 400 });
    }

    const modem = await modemModel.findOne({ imei: imei });

    if (!modem) {
      return res.status(404).json({ error: "Modem not found" });
    }

    const server = await serverModel.findOne({ _id: modem.sourceServer });

    // Get auth configuration from environment variables
    const auth = {
      baseURL: server.url,
      username: server.username,
      password: server.password,
    };

    console.log(auth, imei);

    // Call the resetIP function
    const result = await ProxySDK.resetIP(auth, imei);

    // Handle the response
    if (result.error) {
      return res.status(500).json(
        { error: result.message, details: result.error },
      );
    }

    console.log(result);

    return res.json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    console.error("Error in reset IP route:", error);
    return res.status(500).json(
      { error: "Failed to reset IP", details: error.message },
    );
  }
}

const assignPorts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { portID, userId, assign = true, duration } = req.body;

    if (!portID) {
      return res.status(400).json(
        { message: "Port ID is required", data: null, error: true },
      );
    }

    // Find the digital product (port)
    const port = await digitalProductModel.findOne({
      $or: [{ portID: portID }],
    });

    if (!port) {
      return res.status(404).json(
        { message: "Port not found", data: null, error: true },
      );
    }

    // If assign is true, assign the port to the user
    if (assign && userId) {
      // Check if user exists
      const user = await userModel.findById(userId);
      if (!user) {
        return res.status(404).json(
          { message: "User not found", data: null, error: true },
        );
      }

      // Check if the port is already assigned to another user
      if (port.userId && port.userId.toString() !== userId) {
        return res.status(400).json(
          {
            message: "Port is already assigned to another user",
            data: null,
            error: true,
          },
        );
      }

      // Assign port to user
      port.userId = userId;
      let ms = 0;
      if (duration.type === "daily") ms = duration.value * 24 * 60 * 60 * 1000;
      else if (duration.type === "weekly")
        ms = duration.value * 7 * 24 * 60 * 60 * 1000;
      else if (duration.type === "monthly")
        ms = duration.value * 30 * 24 * 60 * 60 * 1000;
      port.expiry = new Date(Date.now() + ms);
      await port.save();

      console.log("port", duration);

      // Add port to user's digitalProducts array if not already there
      const portExists = user.digitalProducts.some(
        (productId) => productId.toString() === port._id
      );

      if (!portExists) {
        user.digitalProducts.push(port._id);
        user.assignedModems.push(port.modemId);
        user.isSubscribed = true;
        await user.save();
      }

      // Update the product model to add the port to the assignedPorts array
      const product = await productModel.findById(port.productId);
      if (product) {
        let tenure = `${duration.value} ${duration.type}`;
        let price = product.pricing?.[duration.type] || 0;
        product.assignedPorts.push({
          userId: user._id,
          price,
          tenure,
          portId: port._id,
        });
        product.availablePorts = Math.max(0, (product.availablePorts || 1) - 1);
        await product.save();
      }

      return res.json({
        message: "Port assigned to user successfully",
        data: {
          port,
          user: { _id: user._id, fullName: user.fullName, email: user.email },
        },
        error: false,
      });
    }
    // If assign is false or userId is not provided, unassign the port
    else {
      // If port is not assigned to any user, return success
      if (!port.userId) {
        return res.json({
          message: "Port is already unassigned",
          data: { port },
          error: false,
        });
      }

      // Get the user who currently has the port assigned
      const currentUserId = port.userId;
      const currentUser = await userModel.findById(currentUserId);

      // Unassign port from user
      port.userId = null;
      port.expiry = null;
      await port.save();

      // Remove port from user's digitalProducts array if user exists
      if (currentUser) {
        currentUser.digitalProducts = currentUser.digitalProducts.filter(
          (productId) => productId.toString() !== port._id.toString()
        );
        currentUser.assignedModems = currentUser.assignedModems.filter(
          (modemId) => modemId.toString() !== port.modemId.toString()
        );
        await currentUser.save();
      }

      // Update the product model to add the port to the assignedPorts array
      const product = await productModel.findById(port.productId);
      if (product) {
        product.assignedPorts = product.assignedPorts.filter(
          (assignedPort) =>
            assignedPort.portId.toString() !== port._id.toString()
        );
        product.availablePorts = Math.max(0, (product.availablePorts || 1) + 1);
        await product.save();
      }

      // digital product update
      const digitalProduct = await digitalProductModel.findById(port._id);
      if (digitalProduct) {
        digitalProduct.userId = null;
        digitalProduct.expiry = null;
        await digitalProduct.save();
      }

      return res.json({
        message: "Port unassigned successfully",
        data: { port },
        error: false,
      });
    }
  } catch (error) {
    console.error("Error assigning/unassigning port:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

// GET endpoint to retrieve assignment status and available ports/users
const getAssignPorts = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const { searchParams } = new URL(req.url);
    const portId = searchParams.get("portId");
    const userId = searchParams.get("userId");

    // If portId is provided, get assignment status for that port
    if (portId) {
      const port = await digitalProductModel.findOne({
        $or: [{ _id: portId }, { portID: portId }],
      });

      if (!port) {
        return res.status(404).json(
          { message: "Port not found", data: null, error: true },
        );
      }

      // If port is assigned to a user, return user details
      if (port.userId) {
        const user = await userModel.findById(port.userId);
        return res.json({
          message: "Port assignment status retrieved",
          data: {
            port,
            assignedTo: user
              ? {
                _id: user._id,
                fullName: user.fullName,
                email: user.email,
              }
              : null,
          },
          error: false,
        });
      } else {
        return res.json({
          message: "Port is not assigned to any user",
          data: { port, assignedTo: null },
          error: false,
        });
      }
    }
    // If userId is provided, get all ports assigned to that user
    else if (userId) {
      const user = await userModel.findById(userId);
      if (!user) {
        return res.status(404).json(
          { message: "User not found", data: null, error: true },
        );
      }

      // Get all ports assigned to this user
      const assignedPorts = await digitalProductModel.find({ userId });

      return res.json({
        message: "User's assigned ports retrieved",
        data: {
          user: {
            _id: user._id,
            fullName: user.fullName,
            email: user.email,
          },
          assignedPorts,
        },
        error: false,
      });
    }
    // If no specific parameters, return lists of unassigned ports and users
    else {
      const unassignedPorts = await digitalProductModel.find({
        userId: null,
        status: "active",
      });

      const users = await userModel.find(
        { isAdmin: false },
        { _id: 1, fullName: 1, email: 1 }
      );

      return res.json({
        message: "Available ports and users retrieved",
        data: { unassignedPorts, users },
        error: false,
      });
    }
  } catch (error) {
    console.error("Error retrieving assignment information:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const archievePort = async (req, res) => {
  const { isValid } = await authenticateAdmin(req);

  if (!isValid) {
    return res.status(401).json(
      { message: "Unauthorized", data: null, error: true },
    );
  }

  try {
    const body = await req.json();
    const { portID, archieved } = body;

    if (!portID) {
      return res.status(400).json(
        { message: "Port ID is required", data: null, error: true },
      );
    }

    const port = await digitalProductModel.findById(portID);

    if (!port) {
      return res.status(404).json(
        { message: "Port not found", data: null, error: true },
      );
    }

    port.isArchived = archieved;
    await port.save();

    return res.json({
      message: "Port archived successfully",
      data: port,
      error: false,
    });
  } catch (error) {
    console.error("Error archiving port:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

// GET all products
const getProducts = async (req, res) => {
  try {
    const cookieStore = await cookies();
    const auth_token = cookieStore.get("auth_token")?.value;

    if (!auth_token) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    let products = await productModel.find({}).sort({ createdAt: -1 });

    let availablePorts = 0;
    let totalPorts = 0;

    const assignedServers = products.map(async (product) => {
      await product.assignedServers.map(async (serverId) => {
        const server = await serverModel
          .findById(serverId)
          .populate("digitalProducts");
        availablePorts += server?.digitalProducts?.filter(
          (product) => product.isListed && product.userId === null
        ).length;
        totalPorts += server?.digitalProducts?.length;
        product.availablePorts = availablePorts;
        product.totalPorts = totalPorts;
        await product.save();
      });
    });

    await Promise.all(assignedServers);

    products = await productModel.find({}).sort({ createdAt: -1 });

    return res.json({
      data: products,
      error: false,
      message: "Products fetched successfully",
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res.status(500).json(
      { data: null, error: true, message: "Internal Server Error" },
    );
  }
}

// POST new product
const createProduct = async (req, res) => {
  try {
    const auth_token = req.cookies?.auth_token;
    if (!auth_token) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const body = await request.json();

    let availablePorts = 0;
    let totalPorts = 0;

    const assignedServers = body.assignedServers.map(async (serverId) => {
      const server = await serverModel
        .findById(serverId)
        .populate("digitalProducts");

      availablePorts += server?.digitalProducts?.filter(
        (product) => product.isListed && product.userId === null
      ).length;
      totalPorts += server?.digitalProducts?.length;
    });

    await Promise.all(assignedServers);

    const product = await productModel.create({
      ...body,
      availablePorts,
      totalPorts,
    });

    await Promise.all(
      body.assignedServers.map(async (serverId) => {
        const server = await serverModel.findById(serverId);
        server.productId = product._id;
        await server.save();

        const digitalProducts = await digitalProductModel.find({
          serverId: serverId,
        });
        digitalProducts.forEach(async (digitalProduct) => {
          digitalProduct.prices = body.prices;
          digitalProduct.productId = product._id;
          await digitalProduct.save();
        });
      })
    );

    return res.status(201).json(
      {
        data: product,
        error: false,
      }
    );
  } catch (error) {
    console.error("Error creating product:", error);
    return res.status(500).json(
      { data: null, error: true, message: "Internal Server Error" },
    );
  }
}

const getSingleProduct = async (req, res) => {
  try {
    const cookieStore = await cookies();
    const auth_token = cookieStore.get("auth_token")?.value;

    if (!auth_token) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const product = await productModel.findById(params.id);

    if (!product) {
      return res.status(404).json(
        { data: null, error: true, message: "Product not found" },
      );
    }

    return res.json({
      data: product,
      error: false,
    });
  } catch (error) {
    console.error("Error fetching product:", error);
    return res.status(500).json(
      { data: null, error: true, message: "Internal Server Error" },
    );
  }
}

// PUT update product
const updateProduct = async (request, { params }) => {
  try {
    const cookieStore = await cookies();
    const auth_token = cookieStore.get("auth_token")?.value;

    if (!auth_token) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const body = await request.json();

    const { id } = await params;

    let availablePorts = 0;
    let totalPorts = 0;

    const assignedServers = body.assignedServers.map(async (serverId) => {
      const server = await serverModel
        .findById(serverId)
        .populate("digitalProducts");
      server.productId = id;

      const digitalProducts = await digitalProductModel.find({
        serverId: serverId,
      });
      for (const digitalProduct of digitalProducts) {
        digitalProduct.prices = body.pricing;
        digitalProduct.productId = id;
        await digitalProduct.save();
      }
      availablePorts += server.digitalProducts.filter(
        (product) => product.isListed && product.userId === null
      ).length;
      totalPorts += server.digitalProducts.length;
      await server.save();
    });

    await Promise.all(assignedServers);
    console.log("this is the body :", body);

    const product = await productModel.findById(id);

    if (product) {
      product.pricing = body.pricing;
      product.name = body.name;
      product.country = body.country;
      product.carrier = body.carrier;
      product.assignedServers = body.assignedServers;
      product.availablePorts = availablePorts;
      product.totalPorts = totalPorts;
      product.status = body.status;
      product.updatedAt = new Date();
      await product.save();
    } else {
      return res.status(404).json(
        { data: null, error: true, message: "Error updating product" },
      );
    }

    return res.json({
      data: product,
      error: false,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    return res.status(500).json(
      { data: null, error: true, message: "Internal Server Error" },
    );
  }
}

// DELETE product
const deleteProduct = async (request, { params }) => {
  try {
    const cookieStore = await cookies();
    const auth_token = cookieStore.get("auth_token")?.value;

    if (!auth_token) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded || !decoded.userId) {
      return res.status(401).json(
        { data: null, error: true, message: "Unauthorized" },
      );
    }

    const product = await productModel.findByIdAndDelete(params.id);

    if (!product) {
      return res.status(404).json(
        { data: null, error: true, message: "Product not found" },
      );
    }

    return res.json({
      data: null,
      error: false,
      message: "Product deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting product:", error);
    return res.status(500).json(
      { data: null, error: true, message: "Internal Server Error" },
    );
  }
}

const getServers = async (req, res) => {
  try {
    await authenticateAdmin(req);

    return await handleGetServer(req, res);
  } catch (error) {
    console.error("Error in server handler:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const createServer = async (req, res) => {
  try {
    await authenticateAdmin(req);

    return await handleCreateServer(req, res);
  } catch (error) {
    console.error("Error in server handler:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const updateServer = async (req, res) => {
  try {
    await authenticateAdmin(req);

    return await handleUpdateServer(req, res);
  } catch (error) {
    console.error("Error in server handler:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const deleteServer = async (req, res) => {
  try {
    await authenticateAdmin(req);

    return await handleDeleteServer(req, res);
  } catch (error) {
    console.error("Error in server handler:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
    );
  }
}

const getUnassignedServers = async (req, res) => {
  const { message, data, error } = await authenticateAdmin(req);

  if (error) {
    return res.status(401).json({ message, data, error });
  }

  const { searchParams } = new URL(req.url);
  const searchQuery = searchParams.get("query");

  try {

    const servers = await serverModel.find({
      productId: null,
    });

    console.log("This is servers", servers);

    return res.status(200).json(
      { message, data: servers, error: false },
    );
  } catch (error) {
    return res.status(500).json(
      { message: error.message, data: null, error: true },
    );
  }
}

const syncAllServers = async (req, res) => {
  try {

    // Find all servers
    const servers = await serverModel.find();

    // Process each server one by one
    const settings = await settingModel.findOne({});

    if (settings?.syncAll) {
      return res.status(200).json({
        message: "Server synchronization process completed",
        data: settings?.syncAll || false,
        error: false,
      });
    }

    for (const server of servers) {
      syncServerAll(server);
    }

    return res.status(200).json({
      message: "Server synchronization process completed",
      data: settings?.syncAll || false,
      error: false,
    });
  } catch (error) {
    console.error("Error in synchronization process:", error);
    return res.status(500).json(
      {
        data: null,
        message: "Error in synchronization process",
        error: error.message || "Unknown error",
      },
    );
  }
}

const createServerPort = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);

    if (!authResult.isValid) {
      return authResult; // Return the error response
    }

    const body = await req.json();
    let { bandlimin, bandlimout, bw_quota, QUOTA_TYPE, assignedServers } = body;

    const server = await serverModel.findById(assignedServers);

    if (!server) {
      return res.status(404).json(
        { message: "Server not found", data: null, error: true },
        { status: 404 }
      );
    }

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    const updatePorts = await digitalProductModel.find({
      serverId: server._id,
    });

    for (const port of updatePorts) {
      port.bandwidthlimin = bandlimin;
      port.bandwidthlimout = bandlimout;
      port.bw_quota = bw_quota;
      port.quotaType = QUOTA_TYPE;
      await port.save();

      const modem = await modemModel.findById(port.modemId);

      const portData = {
        portID: port.portID,
        IMEI: modem.imei,
        portName: port.portName,
        http_port: port.portHttp,
        socks_port: port.portSocks5,
        proxy_login: port.username,
        proxy_password: port.password,
        bandlimin: body?.bandlimin || 0,
        bandlimout: body?.bandlimout || 0,
        QUOTA_TYPE: body?.QUOTA_TYPE || "daily",
        bw_quota: body?.bw_quota || 0,
      };

      // Step 1: Store the port data
      const storeResult = await ProxySDK.storePort(auth, portData);

      if (storeResult.error) {
        return res.status(500).json(
          {
            message: storeResult.message || "Failed to store port",
            data: null,
            error: storeResult.error,
          },
          { status: 500 }
        );
      }
      // Step 2: Apply settings to the port
      const applyResult = await ProxySDK.applyPortSettings(
        auth,
        portData.portID
      );

      if (applyResult.error) {
        return res.status(500).json({
          message: "Port data stored but settings could not be applied",
          data: {
            store: storeResult.data,
            apply: null,
          },
          error: applyResult.error,
        });
      }
    }

    return res.status(200).json({
      message: "Port created and settings applied successfully",
      data: null,
      error: false,
    });
  } catch (error) {
    console.error("Error creating/updating port:", error);
    return res.status(500).json(
      {
        message: "Internal Server Error",
        data: null,
        error: error.message || "Unknown error occurred",
      },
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
  const body = await req.json();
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
  } = body;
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
    // Verify admin authentication
    const session = await authenticateAdmin(req);
    if (!session?.isValid) {
      return session;
    }

    // Get query parameters
    const { searchParams } = new URL(req.url);
    const page = parseInt(searchParams.get("page") || "1");
    const limit = parseInt(searchParams.get("limit") || "20");
    const status = searchParams.get("status");
    const type = searchParams.get("type");
    const userId = searchParams.get("userId");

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

    const { searchParams } = new URL(req.url);

    // --- Filtering Logic ---
    const filter = {};
    const status = searchParams.get("status");
    const userId = searchParams.get("userId");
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

const getUsers = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult;
    }
    return await handleGet(req);
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error },
    );
  }
}

const createUser = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult;
    }
    return await handlePost(req);
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error },
    );
  }
}

const updateUser = async (req, res) => {
  try {
    const authResult = await authenticateAdmin(req);
    if (!authResult.isValid) {
      return authResult;
    }
    return await handlePut(req);
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error },
    );
  }
}

const deleteUser = async (req, res) => {
  try {
    return await handleDelete(req);
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", error: error.message || error },
    );
  }
}



module.exports = {
  getAnalytics,
  getDigitalProducts,
  createDigitalProducts,
  updateDigitalProducts,
  archiveDigitalProducts,
  getUsersBalance,
  updateUserBalance,
  getModem,
  deleteModem,
  resetByUsb,
  rebootModem,
  archieveModem,
  applySettings,
  getPayment,
  createPort,
  deletePort,
  resetIP,
  assignPorts,
  getAssignPorts,
  archievePort,
  getPortInfo,
  getProducts,
  createProduct,
  getSingleProduct,
  updateProduct,
  deleteProduct,
  getServers,
  createServer,
  updateServer,
  deleteServer,
  getUnassignedServers,
  syncAllServers,
  createServerPort,
  getSetting,
  updateSetting,
  getTransactions,
  getTransfer,
  getUsers,
  createUser,
  updateUser,
  deleteUser,
};
