const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const Product = require('../models/product.model.js');
const DigitalProduct = require('../models/digital.product.model.js');
const User = require('../models/user.model.js');
const Transfer = require('../models/transfer.model.js');
const Transaction = require('../models/transaction.model.js');
const Server = require('../models/server.model.js');
const Modem = require('../models/modem.model.js');
const ProxySDK = require("../proxy-sdk");

const {
  getNowPaymentsToken,
  getUserBalance,
} = require("../service/nowpayment.service.js");

// Express-compatible route handler
const extendSubscription = async (req, res) => {
  try {
    const auth_token = req.cookies.auth_token;

    if (!auth_token) {
      return res.status(401).json({ message: "Unauthorized", data: null, error: true });
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded?.userId) {
      return res.status(401).json({ message: "Invalid token payload", data: null, error: true });
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      return res.status(404).json({ message: "User not found", data: null, error: true });
    }

    const { productId, duration, quantity } = req.body;

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      return res.status(400).json({ message: "Invalid product ID", data: null, error: true });
    }

    if (!duration) {
      return res.status(400).json({ message: "Duration is required", data: null, error: true });
    }

    const digitalProduct = await DigitalProduct.findOne({ _id: productId, userId: user._id });
    const product = await Product.findOne({ assignedServers: { $in: [digitalProduct.serverId] } });

    if (!product) {
      return res.status(404).json({ message: "Product not found", data: null, error: true });
    }

    const balance = await getUserBalance(user.nowPaymentAccountId);
    const balanceAmount =
      (balance.data?.result?.balances?.["usdtbsc"]?.amount || 0) + user.balance;

    if (balanceAmount < product.pricing[duration] * quantity) {
      return res.status(400).json({ message: "Insufficient balance", data: null, error: true });
    }

    const tokenResponse = await getNowPaymentsToken();
    if (tokenResponse.error) {
      return res.status(503).json({ message: "Payment service unavailable", data: null, error: true });
    }

    // Update digital product subscription expiry
    digitalProduct.userId = user._id;
    digitalProduct.expiry = new Date(
      digitalProduct.expiry.getTime() +
        (duration === "daily"
          ? quantity * 24 * 60 * 60 * 1000
          : duration === "weekly"
          ? quantity * 7 * 24 * 60 * 60 * 1000
          : duration === "monthly"
          ? quantity * 30 * 24 * 60 * 60 * 1000
          : 0)
    );
    await digitalProduct.save();

    const assignedDigitalProduct = digitalProduct;
    user.balance = balanceAmount - product.pricing[duration] * quantity;
    await user.save();

    product.assignedPorts = product.assignedPorts.map((port) => {
      if (port.portId.toString() === assignedDigitalProduct._id.toString()) {
        return {
          ...port,
          price: product.pricing[duration] * quantity,
          tenure: `${quantity} ${duration}`,
        };
      }
      return port;
    });
    await product.save();

    await Transaction.create({
      userId: user._id,
      productId: product._id,
      digitalProductId: assignedDigitalProduct._id,
      type: "extend",
      amount: product.pricing[duration],
      currency: "USD",
      duration: duration === "daily" ? "day" : duration === "weekly" ? "week" : "month",
      status: "success",
      assignedPort: assignedDigitalProduct._id,
      serverId: assignedDigitalProduct.serverId,
      meta: {
        expiry: assignedDigitalProduct.expiry,
      },
    });

    return res.status(200).json({
      message: "Subscription extended successfully",
      data: {
        product,
        assignedDigitalProduct,
        remainingBalance: user.balance,
        subscriptionExpiryDate: user.subscriptionExpiryDate,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error extending subscription:", error);
    return res.status(error.status || 500).json({
      message: error.message || "Unknown error occurred",
      data: null,
      error: true,
    });
  }
};

const purchaseDigitalProducts = async (req, res) => {
    try {
        const auth_token = req.cookies.auth_token;
    
        if (!auth_token) {
          return res.status(401).json(
            { message: "Unauthorized", data: null, error: true },
          );
        }
    
        const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
        if (!decoded || !decoded.userId) {
          return res.status(401).json(
            { message: "Invalid token payload", data: null, error: true },
          );
        }
    
        const user = await User.findById(decoded.userId).populate([
          "digitalProducts",
        ]);
    
        console.log(user);
    
        if (!user) {
          return res.status(404).json(
            { message: "User not found", data: null, error: true },
          );
        }
    
        // Get product ID from request body
        const body = req.body;
        const { productId, duration, quantity } = body;
    
        if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
          return res.status(400).json(
            { message: "Invalid product ID", data: null, error: true },
          );
        }
    
        if (!duration) {
          return res.status(400).json(
            { message: "Duration is required", data: null, error: true },
          );
        }
    
        // Find product
        const product = await Product.findById(productId);
    
        if (!product) {
          return res.status(404).json(
            { message: "Product not found", data: null, error: true },
          );
        }
    
        const balance = await getUserBalance(user.nowPaymentAccountId);
        const balanceAmount =
          balance.data?.result?.balances?.["usdtbsc"]?.amount || user.balance;
    
        // Check if user has enough balance
        if (balanceAmount < product.pricing[duration] * quantity) {
          return res.status(400).json(
            { message: "Insufficient balance", data: null, error: true },
          );
        }
    
        // Get NOW Payments token
        const tokenResponse = await getNowPaymentsToken();
        if (tokenResponse.error) {
          return res.status(503).json(
            { message: "Payment service unavailable", data: null, error: true },
          );
        }
    
        // Create transfer from user to system account
        // const transferResponse = await createTransfer(
        //   user,
        //   tokenResponse.data,
        //   product.prices[duration]
        // );
        // console.log(transferResponse);
        // if (transferResponse.error) {
        //   return NextResponse.json(
        //     {
        //       message: "Transfer failed: " + transferResponse.message,
        //       data: null,
        //       error: true,
        //     },
        //     { status: 500 }
        //   );
        // }
    
        // Store transfer in database
        // const transferData = new transferModel({
        //   userId: user._id,
        //   amount: product.prices[duration],
        //   currency: "usdtbsc",
        //   status: "completed",
        //   result: transferResponse.data.result,
        // });
    
        // await transferData.save();
    
        // Find and assign a digital product from assigned servers
        let assignedDigitalProduct = null;
        for (const serverId of product.assignedServers) {
          const digitalProduct = await DigitalProduct.findOne({
            serverId,
            userId: null,
            isListed: true,
          });
          if (digitalProduct) {
                digitalProduct.userId = user._id;
                digitalProduct.expiry = new Date(
                  new Date().getTime() +
                    (duration === "daily"
                      ? quantity * 24 * 60 * 60 * 1000
                  : duration === "weekly"
                  ? quantity * 7 * 24 * 60 * 60 * 1000
                  : duration === "monthly"
                  ? quantity * 30 * 24 * 60 * 60 * 1000
                  : 0)
            );
            await digitalProduct.save();
            assignedDigitalProduct = digitalProduct;
            break;
          } 
        }
        if (!assignedDigitalProduct) {
          return res.status(400).json(
            {
              message: "No available proxy for this product",
              data: null,
              error: true,
            },
          );
        }
    
        console.log(assignedDigitalProduct);
    
        // Update user balance and add product to user's products
        user.balance = balanceAmount - product.pricing[duration] * quantity;
        user.digitalProducts.push(assignedDigitalProduct._id);
        user.assignedModems.push(assignedDigitalProduct.modemId);
        user.isSubscribed = true;
        // user.transferId = transferData._id;
        await user.save();
    
        // Update product with new assigned port
        product.assignedPorts.push({
          userId: user._id,
          price: product.pricing[duration] * quantity,
          tenure: `${quantity} ${duration}`,
          portId: assignedDigitalProduct._id,
        });
        product.availablePorts = product.availablePorts - quantity;
        await product.save();
    
        // Log transaction
        await Transaction.create({
          userId: user._id,
          productId: product._id,
          digitalProductId: assignedDigitalProduct._id,
          type: "purchase",
          amount: product.pricing[duration] * quantity,
          currency: "USD",
          duration: `${quantity} ${duration}`,
          status: "success",
          assignedPort: assignedDigitalProduct._id,
          serverId: assignedDigitalProduct.serverId,
          meta: {
            expiry: assignedDigitalProduct.expiry,
          },
        });
    
        return res.json({
          message: "Digital product purchased successfully",
          data: {
            product,
            assignedDigitalProduct,
            // transferId: transferResponse.data.id,
            // transfer: transferData,
            remainingBalance: user.balance,
            subscriptionExpiryDate: user.subscriptionExpiryDate,
          },
          error: false,
        });
      } catch (error) {
        console.error("Error purchasing digital product:", error);
    
        const status = error.status || 500;
        const message = error.message || "Unknown error occurred";
    
        return res.status(status).json({ message, data: null, error: true });
      }
}

const rotationTimer = async(req, res) => {
    try {
        const auth_token = req.cookies.auth_token;

        if (!auth_token) {
          return res.status(401).json(
            { message: "Unauthorized", data: null, error: true }
          );
        }
    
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
        const { id,IMEI,name, rotationTime } = req.body;
        console.log("\nRotation Time:", id,IMEI,name, rotationTime);
    
        const modem = await Modem.findOne({ imei: IMEI });
    
        if (!modem) {
          return res.status(404).json(
            { message: "Modem not found", data: null, error: true }
          );
        }
    
        const server = await Server.findById(modem.sourceServer);
    
        const auth = {
          baseURL: server.url,
          username: server.username,
          password: server.password,
        };
    
        const setRotationTime = await ProxySDK.setRotationTime(auth, IMEI,name, rotationTime);
        console.log("\nSet Rotation Time:", setRotationTime);
    
        const applyModem = await ProxySDK.applyModemSettings(auth, IMEI);
        console.log("\nApply Modem Settings:", applyModem);
    
        const updateProduct = await DigitalProduct.updateOne(
          { _id: id },
          { rotationEnabled: true,rotationIntervalMinutes: rotationTime }
        );
    
        return res.json({
          message: "Rotation timer set successfully",
          data: updateProduct,
          error: false,
        });
      } catch (error) {
        console.error("Error fetching products:", error);
        return res.status(500).json(
          { message: "Failed to fetch products", data: null, error: true }
        );
      }
}

const transferStatus = async(req, res) => {
    try {
        const auth_token = req.cookies.auth_token;
    
        if (!auth_token) {
          return res.status(401).json(
            { message: "Unauthorized", data: null, error: true }
          );
        }
    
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
    
        const transfer = await Transfer.findById(user.transferId);
    
        if (!transfer) {
          return res.status(404).json(
            { message: "Transfer not found", data: null, error: true }
          );
        }
    
        const transferId = transfer.result?.id;
        // Get a specific transfer status
    
        // Get NOW Payments token
        const token = await getNowPaymentsToken();
        if (token.error) {
          return res.status(503).json(
            { message: "Payment service unavailable", data: null, error: true }
          );
        }
    
        // Check transfer status from NOW Payments
        const transferStatus = await getTransferStatus(transferId, token);
    
        if (transferStatus?.data) {
          // Update transfer record with latest status
          transfer.result = {
            ...transfer.result,
            ...transferStatus.data,
          };
          transfer.status = transferStatus.data?.result?.status || transfer.status;
          transfer.updatedAt = new Date();
          await transfer.save();
    
          return res.json({
            message: "Transfer status updated",
            data: transfer,
            error: false,
          });
        } else {
          return res.json({
            message: "Could not fetch transfer status",
            data: transfer,
            error: true,
          });
        }
      } catch (error) {
        console.error("Error getting transfer status:", error);
    
        const status = error.status || 500;
        const message = error.message || "Unknown error occurred";
    
        return res.status(status).json({ message, data: null, error: true });
      }
}

const getDigitalProducts = async(req, res) => {
    try {
        const auth_token = req.cookies.auth_token
    
        if (!auth_token) {
          return res.status(401).json(
            { message: "Unauthorized", data: null, error: true }
          );
        }
    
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
    
        const userProducts = await DigitalProduct
          .find({
            _id: { $in: user.digitalProducts },
          })
          .populate("modemId")
          .populate("serverId")
          .populate("productId")
          .sort({ createdAt: -1 });
    
        const allProducts = await DigitalProduct
          .find({ userId: null, isListed: true })
          .populate("modemId")
          .populate("serverId");
    
        return res.json({
          message: "digital products fetched successfully",
          data: {
            UserProducts: userProducts,
            AllProducts: allProducts,
          },
          error: false,
        });
      } catch (error) {
        console.error("Error fetching digital products:", error);
    
        const status = error.status || 500;
        const message = error.message || "Unknown error occurred";
    
        return res.status(status).json({ message, data: null, error: true });
      }
}
module.exports = {
    extendSubscription, purchaseDigitalProducts, rotationTimer, transferStatus, getDigitalProducts
}
