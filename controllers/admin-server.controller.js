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

const {
  syncServerAll,
  testServerConnection,
  syncServerCron,
} = require("../service/server.service");

const getServers = async (req, res) => {
  const { id, searchQuery } = req.query;
  try {
    // If ID is provided, get a single server
    if (id) {
      const server = await serverModel
        .findById(id)
        .populate("modems")
        .populate("digitalProducts");
      if (!server) {
        return res
          .status(404)
          .json({ message: "Server not found", data: null, error: true });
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
    return res
      .status(401)
      .json({ message: "Unauthorized", data: null, error: true });
  }
};

const createServer = async (req, res) => {
  let body = req.body;
  try {
    // Basic validation
    const requiredFields = ["name", "url", "username", "password"];

    let live = await testServerConnection(
      body.username,
      body.password,
      body.url
    );
    if (!live) {
      return res.status(400).json({
        message: "Server is not live or wrongs creds",
        data: null,
        error: true,
      });
    }

    const missingFields = requiredFields.filter(
      (field) => !body.hasOwnProperty(field)
    );

    if (missingFields.length > 0) {
      return res.status(400).json({
        message: `Missing required fields: ${missingFields.join(", ")}`,
        data: null,
        error: true,
      });
    }

    // if no http in url add
    if (!body.url.startsWith("http://") && !body.url.startsWith("https://")) {
      body.url = "http://" + body.url;
    }

    // Create the new server
    const newServer = new serverModel({
      ...body,
      lastPing: new Date(),
    });

    await newServer.save();

    syncServerAll(newServer);

    return res.status(201).json({
      message: "Server created successfully",
      data: newServer,
      error: false,
    });
  } catch (error) {
    console.error("Error creating server:", error);
    return res
      .status(401)
      .json({ message: "Unauthorized", data: null, error: true });
  }
};

const updateServer = async (req, res) => {
  const { id, ...updates } = req.body;
  // Only allow name, username, and password to be updated
  const allowedFields = ["name", "url", "nickname", "username", "password"];
  const filteredUpdates = {};
  for (const key of allowedFields) {
    if (updates[key] !== undefined) filteredUpdates[key] = updates[key];
  }
  try {
    if (!id) {
      return res.status(400).json({
        message: "Server ID is required for update",
        data: null,
        error: true,
      });
    }

    const server = await serverModel.findById(id);
    if (!server) {
      return res
        .status(404)
        .json({ message: "Server not found", data: null, error: true });
    }

    const auth = {
      username: updates.username === "" ? server.username : updates.username,
      password: updates.password === "" ? server.password : updates.password,
      baseURL: updates.url === "" ? server.url : updates.url,
    };

    const live = await testServerConnection(
      auth.username,
      auth.password,
      auth.baseURL
    );
    if (!live) {
      return res.status(400).json({
        message: "Server is not live or wrongs creds",
        data: null,
        error: true,
      });
    }

    const updatedServer = await serverModel.findByIdAndUpdate(
      id,
      { $set: filteredUpdates },
      { new: true, runValidators: true }
    );

    if (!updatedServer) {
      return res
        .status(404)
        .json({ message: "Server not found", data: null, error: true });
    }

    return res.status(200).json({
      message: "Server updated successfully",
      data: updatedServer,
      error: false,
    });
  } catch (error) {
    console.error("Error updating server:", error);
    return res
      .status(401)
      .json({ message: "Unauthorized", data: null, error: true });
  }
};

const deleteServer = async (req, res) => {
  const { id } = req.query;
  try {
    if (!id) {
      return res.status(400).json({
        message: "Server ID is required for deletion",
        data: null,
        error: true,
      });
    }

    // Find the server and its associated modems/products
    const server = await serverModel.findById(id);
    if (!server) {
      return res
        .status(404)
        .json({ message: "Server not found", data: null, error: true });
    }

    // check if product exist and is active
    const product = await productModel.findOne({
      assignedServers: { $in: id },
    });

    if (product) {
      if (product.status === "active") {
        return res.status(400).json({
          message: "Server is assigned to an active product",
          data: null,
          error: true,
        });
      }
    }

    // Delete all digital products linked to this server
    if (
      Array.isArray(server.digitalProducts) &&
      server.digitalProducts.length > 0
    ) {
      if (product) {
        product.assignedServers?.pull(id);
        server.digitalProducts.forEach((digitalProduct) => {
          if (product.availablePortsId.includes(digitalProduct)) {
            product.availablePortsId.pull(digitalProduct);
            product.availablePorts -= 1;
            product.totalPorts -= 1;
          }
        });
        await product.save();
      }
      await digitalProductModel.deleteMany({
        _id: { $in: server.digitalProducts },
      });
    }

    // Delete all modems linked to this server
    if (Array.isArray(server.modems) && server.modems.length > 0) {
      await modemModel.deleteMany({ _id: { $in: server.modems } });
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
    return res
      .status(401)
      .json({ message: "Unauthorized", data: null, error: true });
  }
};

const getUnassignedServers = async (req, res) => {
  try {
    const servers = await serverModel.find({
      productId: null,
    });

    return res.status(200).json({
      message: "Servers fetched successfully",
      data: servers,
      error: false,
    });
  } catch (error) {
    return res
      .status(500)
      .json({ message: error.message, data: null, error: true });
  }
};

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
      syncServerCron(server);
    }

    return res.status(200).json({
      message: "Server synchronization process completed",
      data: settings?.syncAll || false,
      error: false,
    });
  } catch (error) {
    console.error("Error in synchronization process:", error);
    return res.status(500).json({
      data: null,
      message: "Error in synchronization process",
      error: error.message || "Unknown error",
    });
  }
};

const createServerPort = async (req, res) => {
  try {
    let { bandlimin, bandlimout, bw_quota, QUOTA_TYPE, assignedServers } =
      req.body;

    const server = await serverModel.findById(assignedServers);

    if (!server) {
      return res
        .status(404)
        .json(
          { message: "Server not found", data: null, error: true },
          { status: 404 }
        );
    }

    // const auth = {
    //   username: server.username,
    //   password: server.password,
    //   baseURL: server.url,
    // };

    server.settings = {
      uploadSpeed: bandlimin,
      downloadSpeed: bandlimout,
      quotaType: QUOTA_TYPE,
      bw_quota: bw_quota,
    };

    await server.save();

    // const updatePorts = await digitalProductModel.find({
    //   serverId: server._id,
    // });

    // if (updatePorts.length === 0) {
    //   return res.status(404).json(
    //     {
    //       message: "No ports found for this server",
    //       data: null,
    //       error: true,
    //     },
    //     { status: 404 }
    //   );
    // }

    // for (const port of updatePorts) {
    //   port.bandwidthlimin = bandlimin;
    //   port.bandwidthlimout = bandlimout;
    //   port.bw_quota = bw_quota;
    //   port.quotaType = QUOTA_TYPE;
    //   await port.save();

    //   const modem = await modemModel.findById(port.modemId);

    //   const portData = {
    //     portID: port.portID,
    //     IMEI: modem.imei,
    //     portName: port.portName,
    //     http_port: port.portHttp,
    //     socks_port: port.portSocks5,
    //     proxy_login: port.username,
    //     proxy_password: port.password,
    //     bandlimin: port.bandwidthlimin || 0,
    //     bandlimout: port.bandwidthlimout || 0,
    //     QUOTA_TYPE: port.quotaType || "daily",
    //     bw_quota: port.bw_quota || 0,
    //   };

    //   // Step 1: Store the port data
    //   const storeResult = await ProxySDK.storePort(auth, portData);
    //   if (storeResult.error) {
    //     console.log(storeResult);
    //     continue;
    //   }
    //   // Step 2: Apply settings to the port
    //   const applyResult = await ProxySDK.applyPortSettings(
    //     auth,
    //     portData.portID
    //   );
    //   if (applyResult.error) {
    //     console.log(applyResult);
    //     continue;
    //   }
    // }

    return res.status(200).json({
      message: "Port created and settings applied successfully",
      data: null,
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

module.exports = {
  getServers,
  createServer,
  updateServer,
  deleteServer,
  getUnassignedServers,
  syncAllServers,
  createServerPort,
};
