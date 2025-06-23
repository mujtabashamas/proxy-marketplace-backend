const User = require("../models/user.model");
const Payment = require("../models/payment.model");
const Transaction = require("../models/transaction.model");
const DigitalProduct = require("../models/digital.product.model");
const Modem = require("../models/modem.model");
const Server = require("../models/server.model");
const ProxySDK = require("../proxy-sdk");
const {
  getNowPaymentsToken,
  createSubPartnerAccount,
  getUserBalance,
  createPayment,
  getPaymentStatus,
} = require("../service/nowpayment.service");
const modemModel = require("../models/modem.model");
const serverModel = require("../models/server.model");

const getPort = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res
        .status(404)
        .json({ message: "User not found", data: null, error: true });
    }

    const portID = req.query.portID;
    const startDate = req.query.startDate;
    const endDate = req.query.endDate;

    if (!portID) {
      return res
        .status(400)
        .json({ message: "Port ID is required", data: null, error: true });
    }
    const digitalProduct = await DigitalProduct.findOne({
      portID,
    }).populate("serverId");

    if (digitalProduct && digitalProduct.length <= 0) {
      return res
        .status(400)
        .json({ message: "No port found", data: null, error: true });
    }

    console.log(digitalProduct.serverId);
    const server = await Server.findById(digitalProduct.serverId);
    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };
    // Get basic port info - find which modem has this port
    const modems = await Modem.find({
      sourceServer: digitalProduct.serverId,
    });

    // Find the port in the modem's proxies array
    const modem = modems[0];

    // Get all port information
    const ipRotationLog = await ProxySDK.getIPRotationLog(auth, modem.imei);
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

    if (modems.length === 0) {
      return res
        .status(404)
        .json({ message: "Port not found", data: null, error: true });
    }

    return res.status(200).json({
      message: "Port information retrieved successfully",
      data: {
        port: digitalProduct,
        modem: {
          _id: modem?._id,
          imei: modem?.imei,
          nick: modem?.nick,
        },
        ipRotationLog: ipRotationLog.data,
        bandwidth: bandwidth.data,
        topHosts: topHosts.data,
      },
      error: false,
    });
  } catch (error) {
    console.error(`Error processing port request:`, error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const createPort = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res
        .status(404)
        .json({ message: "User not found", data: null, error: true });
    }

    const {
      portID,
      IMEI,
      portName,
      proxy_login,
      proxy_password,
      http_port,
      socks_port,
      white_list,
      OS,
    } = req.body;

    const portData = {
      portID,
      IMEI,
      portName,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
      white_list,
      OS,
    };

    if (
      !portData.IMEI &&
      !portData.http_port &&
      !portData.portID &&
      !portData.portName &&
      !portData.proxy_login &&
      !portData.proxy_password &&
      !portData.socks_port
    ) {
      return res.status(400).json({
        message:
          "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
        data: null,
        error: true,
      });
    }

    const modem = await Modem.findOne({ imei: portData.IMEI });
    const server = await Server.findById(modem.sourceServer);
    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    // Purge the port
    const purgeResult = await ProxySDK.purgePort(auth, portData.portID);

    if (purgeResult.error) {
      return res.status(500).json({
        message: purgeResult.message || "Failed to purge port",
        data: null,
        error: purgeResult.error,
      });
    }

    // Step 1: Store the port data
    const storeResult = await ProxySDK.storePort(auth, portData);

    console.log(storeResult);

    if (storeResult.error) {
      return res.status(500).json({
        message: storeResult.message || "Failed to store port",
        data: null,
        error: storeResult.error,
      });
    }

    // Step 2: Apply settings to the port
    const applyResult = await ProxySDK.applyPortSettings(auth, portData.portID);

    // Instead of updating the modem document with proxies,
    // find or create a digital product for this port

    if (modem) {
      // Extract domain from server URL or use default

      const server = await Server.findById(modem?.sourceServer);
      const domain = server?.url || "example.com";

      // Check if a digital product already exists for this port
      const existingProduct = await DigitalProduct.findOne({
        portID: portData.portID,
      });

      // Prepare digital product data
      const digitalProductData = {
        carrier: modem.modem_details?.provider || "Unknown",
        portID: portData.portID,
        ipAddress: domain,
        portHttp: parseInt(portData.http_port) || 0,
        portSocks5: parseInt(portData.socks_port) || 0,
        username: portData.proxy_login || "proxy",
        password: portData.proxy_password || "proxy",
        status: "active",
        modemId: modem._id,
        serverId: modem.sourceServer,
        portName: portData.portName,
        ipWhitelist: portData.white_list,
        OS: portData.OS,
      };

      if (existingProduct) {
        // Update existing digital product
        await DigitalProduct.findByIdAndUpdate(existingProduct._id, {
          $set: digitalProductData,
        });
      } else {
        // Create new digital product
        return res.status(400).json({
          message: "No port found",
          data: null,
          error: true,
        });
      }
    }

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

    return res.status(200).json({
      message: "Port created and settings applied successfully",
      data: {
        store: storeResult.data,
        apply: applyResult.data,
      },
      error: false,
    });
  } catch (error) {
    console.error("Error creating/updating port:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const resetIP = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res
        .status(404)
        .json({ message: "User not found", data: null, error: true });
    }

    // Parse request body
    const { imei } = req.body;

    // Validate request parameters
    if (!imei) {
      return res.status(400).json({ error: "IMEI is required" });
    }

    const modem = await modemModel.findOne({ imei });
    console.log("modem", modem);
    const digitalProduct = await DigitalProduct.findOne({
      modemId: modem._id,
    });

    console.log("digitalProduct", digitalProduct);

    // if (digitalProduct?.ipResetTime?.getTime() > Date.now() - 10 * 60 * 1000) {
    //   const nextResetTime =
    //     Number(digitalProduct.ipResetTime?.getTime()) + 10 * 60 * 1000;
    //   const remainingTime = Math.ceil(
    //     (nextResetTime - Date.now()) / (60 * 1000)
    //   );

    //   return res.status(400).json({
    //     error: `You must wait ${remainingTime} minutes before you can reset this proxy again`,
    //     data: null,
    //     message: `You must wait ${remainingTime} minutes before you can reset this proxy again`,
    //   });
    // }

    if (!modem) {
      return res.status(404).json({ error: "Modem not found" });
    }

    const server = await serverModel.findOne({ _id: modem.sourceServer });
    console.log(server);

    // Get auth configuration from environment variables
    const auth = {
      baseURL: server.url,
      username: server.username,
      password: server.password,
    };

    // Call the resetIP function
    const result = await ProxySDK.resetIP(auth, imei);

    // Handle the response
    if (result.error) {
      return res
        .status(500)
        .json({ error: result.message, details: result.error });
    }

    // if (digitalProduct) {
    //   digitalProduct.ipResetTime = new Date();
    //   await digitalProduct.save();
    // }

    return res.status(200).json({
      message: result.message,
      data: result.data,
      error: false,
    });
  } catch (error) {
    console.error("Error in reset IP route:", error);
    return res.status(500).json({
      message: "Failed to reset IP",
      data: null,
      error: error.message,
    });
  }
};

const resetByUsb = async (req, res) => {
  try {
    // Get the IMEI from the request body
    const imei = req.body.imei;
    if (!imei) {
      return res
        .status(400)
        .json(
          { message: "IMEI is required", data: null, error: true },
          { status: 400 }
        );
    }

    const modem = await modemModel.findOne({ imei });
    if (!modem) {
      return res
        .status(404)
        .json({ message: "Modem not found", data: null, error: true });
    }

    const serverConfig = await serverModel.findOne({
      _id: modem.sourceServer,
    });

    const product = await DigitalProduct.findOne({
      modemId: modem._id,
    });

    if (!product) {
      return res
        .status(404)
        .json({ message: "Product not found", data: null, error: true });
    }

    if (product?.ipResetTime?.getTime() > Date.now() - 10 * 60 * 1000) {
      const nextResetTime =
        Number(product.ipResetTime?.getTime()) + 10 * 60 * 1000;
      const remainingTime = Math.ceil(
        (nextResetTime - Date.now()) / (60 * 1000)
      );

      return res.status(400).json({
        error: `You must wait ${remainingTime} minutes before you can reset this proxy again`,
        data: null,
        message: `You must wait ${remainingTime} minutes before you can reset this proxy again`,
      });
    }

    if (!serverConfig) {
      return res
        .status(404)
        .json({ message: "Server not found", data: null, error: true });
    }

    const modemImei = {
      imei: { imei: modem.imei },
    };

    console.log(modemImei);

    // Call the SDK function to reset the modem
    const result = await ProxySDK.resetModemByUsb(
      {
        baseURL: serverConfig.url,
        username: serverConfig.username,
        password: serverConfig.password,
      },
      modemImei
    );

    if (result.error) {
      return res
        .status(500)
        .json({ message: result.message, data: null, error: true });
    }

    if (product) {
      product.ipResetTime = new Date();
      await product.save();
    }

    return res.status(200).json({
      message: "Modem reset successfully",
      data: result.data,
      error: false,
    });
  } catch (error) {
    console.error("Error resetting modem:", error);
    return res.status(500).json({
      message: "Failed to reset modem",
      data: null,
      error: error.message || error,
    });
  }
};

module.exports = {
  getPort,
  createPort,
  resetIP,
  resetByUsb,
};
