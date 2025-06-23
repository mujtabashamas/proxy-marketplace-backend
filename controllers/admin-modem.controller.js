const userModel = require("../models/user.model");
const transferModel = require("../models/transfer.model");
const paymentModel = require("../models/payment.model");
const transactionModel = require("../models/transaction.model");
const {
  getNowPaymentsToken,
  getUserBalance,
} = require("../service/nowpayment.service");
const digitalProductModel = require("../models/digital.product.model");
const modemModel = require("../models/modem.model");
const serverModel = require("../models/server.model");
const productModel = require("../models/product.model");
const settingModel = require("../models/setting.model");
const ProxySDK = require("../proxy-sdk");
const SALT_ROUNDS = 10;

// Handle GET request to retrieve modems
const getModem = async (req, res) => {
  try {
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
      return res.status(200).json({
        message: "No modems found",
        data: { modem: [] },
        error: false,
      });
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

// Handle DELETE request to delete a modem and its associated ports
const deleteModem = async (req, res) => {
  try {
    // Get modem ID from URL
    const { modemId } = req.query;

    if (!modemId) {
      return res
        .status(400)
        .json({ message: "Modem ID is required", data: null, error: true });
    }

    // Find the modem first to get its associated server
    const modem = await modemModel.findById(modemId);
    if (!modem) {
      return res
        .status(404)
        .json({ message: "Modem not found", data: null, error: true });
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
    // await modemModel.findByIdAndUpdate(modemId, {
    //   $set: { isArchived: true },
    // });
    await modemModel.findByIdAndDelete(modemId);

    return res.status(200).json({
      message: "Modem and associated ports deleted successfully",
      data: null,
      error: false,
    });
  } catch (error) {
    console.error("Error deleting modem:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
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

    const modem = await modemModel.findOne(imei);
    if (!modem) {
      return res
        .status(404)
        .json({ message: "Modem not found", data: null, error: true });
    }

    const serverConfig = await serverModel.findOne({
      _id: modem.sourceServer,
    });

    if (!serverConfig) {
      return res
        .status(404)
        .json({ message: "Server not found", data: null, error: true });
    }
    // Call the SDK function to reset the modem
    const result = await ProxySDK.resetModemByUsb(
      {
        baseURL: serverConfig.url,
        username: serverConfig.username,
        password: serverConfig.password,
      },
      { imei }
    );

    if (result.error) {
      return res
        .status(500)
        .json({ message: result.message, data: null, error: true });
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

const rebootModem = async (req, res) => {
  try {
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
        return res
          .status(404)
          .json({ message: "Modem not found", data: null, error: true });
      }

      // Validate that we have an IMEI to work with
      if (!targetImei) {
        return res.status(400).json({
          message: "IMEI is required",
          data: null,
          error: true,
        });
      }

      // Call the SDK function to reboot the modem
      const rebootResult = ProxySDK.rebootModem(auth, targetImei);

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
        return res.status(500).json({
          message: rebootResult.message || "Failed to reboot modem",
          data: null,
          error: rebootResult.error,
        });
      }

      res.status(200).json({
        message: rebootResult.message || "Modem reboot triggered successfully",
        data: true,
        error: false,
      });
    }
  } catch (error) {
    console.error("Error rebooting modem:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const archieveModem = async (req, res) => {
  try {
    const { modemID, archieved } = req.body;

    if (!modemID) {
      return res
        .status(400)
        .json({ message: "Modem ID is required", data: null, error: true });
    }

    const modem = await modemModel
      .findById(modemID)
      .populate("digitalProducts");

    if (archieved) {
      modem.digitalProducts.forEach((port) => {
        if (port.userId !== null) {
          return res.status(400).json({
            message: "modem has assigned ports",
            data: null,
            error: true,
          });
        }
      });
    }

    if (!modem) {
      return res
        .status(404)
        .json({ message: "Modem not found", data: null, error: true });
    }

    modem.isArchived = archieved;
    await modem.save();

    const server = await serverModel.findById(modem.sourceServer);
    const updateProduct = await productModel.findById(server?.productId);

    let availablePorts = [];
    const ports = await digitalProductModel.find({ modemId: modemID });
    ports.forEach(async (port) => {
      port.isArchived = archieved;
      if (port.isListed && port.userId === null) {
        availablePorts.push(port);
      }
      await port.save();
    });

    if (updateProduct) {
      if (!archieved) {
        updateProduct.availablePortsId.push(
          ...availablePorts.map((port) => port._id)
        );
        updateProduct.availablePorts += availablePorts.length;
      } else {
        updateProduct.availablePortsId.pull(
          ...availablePorts.map((port) => port._id)
        );
        updateProduct.availablePorts -= availablePorts.length;
      }
      await updateProduct.save();
    }

    return res.status(200).json({
      message: "Modem archived successfully",
      data: modem,
      error: false,
    });
  } catch (error) {
    console.error("Error archiving modem:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const selectedModemArchieve = async (req, res) => {
  try {
    const { modemIDs, archieved } = req.body;

    if (modemIDs.length === 0) {
      return res.status(400).json({
        message: "Select atleast one modem",
        data: null,
        error: true,
      });
    }

    const modems = await modemModel.find({ _id: { $in: modemIDs } });

    if (modems.length === 0) {
      return res.status(404).json({
        message: "Modems not found",
        data: null,
        error: true,
      });
    }

    modems.forEach(async (modem) => {
      modem.isArchived = archieved;
      const digitalProducts = await digitalProductModel.find({
        modemId: modem._id,
      });
      digitalProducts.forEach(async (digitalProduct) => {
        digitalProduct.isArchived = archieved;
        await digitalProduct.save();
      });
      await modem.save();
    });

    return res.status(200).json({
      message: "Modems archived successfully",
      data: modems,
      error: false,
    });
  } catch (error) {
    console.error("Error archiving modems:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const applySettings = async (req, res) => {
  try {
    const { imei } = req.body;

    // If modemId is provided but not imei, fetch the modem to get the imei
    let targetImei = imei;

    // Validate that we have an IMEI to work with
    if (!targetImei) {
      return res.status(400).json({
        message: "IMEI is required",
        data: null,
        error: true,
      });
    }

    const modem = await modemModel.findOne({ imei: targetImei });
    if (!modem) {
      return res
        .status(404)
        .json({ message: "Modem not found", data: null, error: true });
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
      return res.status(500).json({
        message: result.message || "Failed to apply modem settings",
        data: null,
        error: result.error,
      });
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

module.exports = {
  getModem,
  deleteModem,
  resetByUsb,
  rebootModem,
  archieveModem,
  applySettings,
  selectedModemArchieve,
};
