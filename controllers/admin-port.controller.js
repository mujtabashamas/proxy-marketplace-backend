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
const randomUUID = require("crypto-randomuuid");
const mongoose = require("mongoose");

const getPortInfo = async (req, res) => {
  try {
    const {
      portId,
      serverId,
      modemId,
      userId,
      startDate,
      endDate,
      searchQuery,
    } = req.query;

    // If a specific port is requested
    if (portId) {
      // Get all port information
      const port = await digitalProductModel
        .findOne({
          portID: portId,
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

      let bandwidth;
      if (!startDate || !endDate) {
        bandwidth = await ProxySDK.getPortBandwidth(auth, portId);
      } else {
        bandwidth = await ProxySDK.getPortBandwidth(
          auth,
          portId,
          startDate,
          endDate
        );
      }
      const topHosts = await ProxySDK.getTopHosts(auth, portId);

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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

// const createPort = async (req, res) => {
//   try {
//     let {
//       portID,
//       IMEI,
//       // portName,
//       http_port,
//       socks_port,
//       proxy_login,
//       proxy_password,
//       isListed,
//     } = req.body;

//     // Generate unique credentials if not provided
//     async function generateUnique(field, generator, model, dbField) {
//       let value,
//         exists,
//         attempts = 0;
//       do {
//         value = generator();
//         exists = await model.findOne({ [dbField]: value });
//         attempts++;
//       } while (exists && attempts < 10);
//       return value;
//     }

//     if (!portID) {
//       portID = await generateUnique(
//         "portID",
//         () => `XENPORT${Math.floor(100 + Math.random() * 900)}`,
//         digitalProductModel,
//         "portID"
//       );
//     }
//     if (!proxy_login) {
//       proxy_login = await generateUnique(
//         "proxy_login",
//         () => {
//           // Generate a random alphanumeric username with mixed case
//           const chars =
//             "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
//           // fix to 10 characters
//           const length = 10;
//           let username = "";

//           // Ensure first character is a letter
//           username += chars.charAt(Math.floor(Math.random() * 52));

//           // Add remaining characters
//           for (let i = 1; i < length; i++) {
//             username += chars.charAt(Math.floor(Math.random() * chars.length));
//           }

//           return username;
//         },
//         digitalProductModel,
//         "username"
//       );
//     }
//     if (!proxy_password) {
//       proxy_password = await generateUnique(
//         "proxy_password",
//         () => {
//           // Generate a strong random password with mixed case letters and numbers
//           const upperChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
//           const lowerChars = "abcdefghijklmnopqrstuvwxyz";
//           const numbers = "0123456789";
//           const allChars = upperChars + lowerChars + numbers;

//           // fix to 10 characters
//           const length = 10;
//           let password = [];

//           // Ensure at least one of each type
//           password.push(
//             upperChars.charAt(Math.floor(Math.random() * upperChars.length))
//           );
//           password.push(
//             lowerChars.charAt(Math.floor(Math.random() * lowerChars.length))
//           );
//           password.push(
//             numbers.charAt(Math.floor(Math.random() * numbers.length))
//           );

//           // Fill the rest randomly
//           for (let i = 3; i < length; i++) {
//             password.push(
//               allChars.charAt(Math.floor(Math.random() * allChars.length))
//             );
//           }

//           // Shuffle the password array
//           for (let i = password.length - 1; i > 0; i--) {
//             const j = Math.floor(Math.random() * (i + 1));
//             [password[i], password[j]] = [password[j], password[i]];
//           }

//           return password.join("");
//         },
//         digitalProductModel,
//         "password"
//       );
//     }
//     if (!http_port) {
//       http_port = await generateUnique(
//         "http_port",
//         () => Math.floor(8001 + Math.random() * (8999 - 8001 + 1)),
//         digitalProductModel,
//         "portHttp"
//       );
//     }
//     if (!socks_port) {
//       socks_port = await generateUnique(
//         "socks_port",
//         () => Math.floor(5001 + Math.random() * (5999 - 5001 + 1)),
//         digitalProductModel,
//         "portSocks5"
//       );
//     }

//     // Check if a digital product already exists for this port
//     let existingProduct = await digitalProductModel.findOne({
//       portID: portID,
//     });

//     if (existingProduct) {
//       console.log(existingProduct.portID === portID);
//       console.log(existingProduct.portHttp.toString() === http_port.toString());
//       console.log(
//         existingProduct.portSocks5.toString() === socks_port.toString()
//       );
//       console.log(existingProduct.username === proxy_login);
//       console.log(existingProduct.password === proxy_password);
//       if (
//         existingProduct.portID === portID &&
//         existingProduct.portHttp.toString() === http_port.toString() &&
//         existingProduct.portSocks5.toString() === socks_port.toString() &&
//         existingProduct.username === proxy_login &&
//         existingProduct.password === proxy_password
//       ) {
//         existingProduct.isListed = isListed === "on";
//         existingProduct = await existingProduct.save();
//         return res.json({
//           message: "Port Updated",
//           data: existingProduct,
//           error: false,
//         });
//       }
//     }

//     const setting = await settingModel.findOne({});

//     const modem = await modemModel.findOne({ imei: IMEI });

//     if (!modem) {
//       return res
//         .status(404)
//         .json({ message: "Modem not found", data: null, error: true });
//     }
//     const server = await serverModel.findById(modem.sourceServer);

//     const auth = {
//       username: server.username,
//       password: server.password,
//       baseURL: server.url,
//     };

//     const existingPort = await digitalProductModel.findOne({
//       serverId: server._id,
//     });

//     const portData = {
//       portID,
//       IMEI,
//       portName: portID,
//       http_port,
//       socks_port,
//       proxy_login,
//       proxy_password,
//       PROXY_VALID_BEFORE: req.body?.PROXY_VALID_BEFORE || null,
//       bandlimin:
//         req.body?.bandlimin ||
//         server?.settings?.uploadSpeed ||
//         existingProduct?.bandlimin ||
//         setting.defaultSettings.downloadLimit ||
//         0,
//       bandlimout:
//         req.body?.bandlimout ||
//         server?.settings?.downloadSpeed ||
//         existingProduct?.bandlimout ||
//         setting.defaultSettings.uploadLimit ||
//         0,
//       QUOTA_TYPE:
//         req.body?.QUOTA_TYPE ||
//         server?.settings?.quotaType ||
//         existingProduct?.quotaType ||
//         setting.defaultSettings.quotaType ||
//         "daily",
//       bw_quota:
//         req.body?.bw_quota ||
//         server?.settings?.bw_quota ||
//         existingProduct?.bw_quota ||
//         setting.defaultSettings.quota ||
//         0,
//       OS:
//         req.body?.OS || (req.body?.OS === "" ? "" : existingProduct?.OS || ""),
//       white_list: req.body?.white_list || [],
//     };

//     if (
//       !portData.IMEI &&
//       !portData.http_port &&
//       !portData.portID &&
//       portData.portName &&
//       portData.proxy_login &&
//       portData.proxy_password &&
//       portData.socks_port
//     ) {
//       return res.status(400).json({
//         message:
//           "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
//         data: null,
//         error: true,
//       });
//     }

//     // Step 1: Store the port data
//     const storeResult = await ProxySDK.storePort(auth, portData);
//     console.log("store result");
//     console.log(storeResult);

//     if (storeResult.error) {
//       return res.status(500).json({
//         message: storeResult.message || "Failed to store port",
//         data: null,
//         error: storeResult.error,
//       });
//     }

//     // Step 2: Apply settings to the port
//     const applyResult = await ProxySDK.applyPortSettings(auth, portData.portID);
//     console.log("apply result");
//     console.log(applyResult);

//     // Instead of updating the modem document with proxies,
//     // find or create a digital product for this port
//     if (modem) {
//       // Extract domain from server URL or use default
//       const domain = server?.url || "example.com";

//       // Prepare digital product data
//       const digitalProductData = {
//         portUID:
//           existingProduct?.portUID ||
//           `XenPort_${randomUUID().replace(/-/g, "").slice(0, 5)}`,
//         carrier: modem.modem_details?.provider || "Unknown",
//         portID: portData.portID,
//         ipAddress: domain,
//         portHttp: parseInt(portData.http_port) || existingProduct.portHttp,
//         portSocks5: parseInt(portData.socks_port) || existingProduct.portSocks5,
//         username: portData.proxy_login || existingProduct.username,
//         password: portData.proxy_password || existingProduct.password,
//         proxyType: "mobile",
//         status: "active",
//         modemId: modem._id,
//         serverId: modem.sourceServer,
//         portName: portData.portName,
//         expirationDate:
//           portData?.PROXY_VALID_BEFORE ||
//           existingProduct?.expirationDate ||
//           null,
//         bandwidthlimin:
//           portData?.bandlimin ||
//           existingPort?.bandwidthlimin ||
//           existingProduct?.bandlimin ||
//           0,
//         bandwidthlimout:
//           portData?.bandlimout ||
//           existingPort?.bandwidthlimout ||
//           existingProduct?.bandlimout ||
//           0,
//         quotaType:
//           portData?.QUOTA_TYPE ||
//           existingPort?.QUOTA_TYPE ||
//           existingProduct?.QUOTA_TYPE ||
//           "daily",
//         bw_quota:
//           portData?.bw_quota ||
//           existingPort?.bw_quota ||
//           existingProduct?.bw_quota ||
//           0,
//         ipWhitelist: portData?.white_list || existingProduct?.ipWhitelist || [],
//         OS:
//           portData?.OS ||
//           (portData?.OS === "" ? "" : existingProduct?.OS || ""),
//         isListed:
//           req.body?.isListed === "off"
//             ? false
//             : req.body?.isListed === "on"
//             ? true
//             : existingProduct?.isListed,
//       };

//       if (existingProduct) {
//         // Update existing digital product
//         await digitalProductModel.findByIdAndUpdate(existingProduct._id, {
//           $set: digitalProductData,
//         });
//         if (req.body.isListed === "on") {
//           const product = await productModel.findById(
//             existingProduct.productId
//           );
//           if (product) {
//             await productModel.findByIdAndUpdate(existingProduct.productId, {
//               $set: {
//                 availablePorts: product.availablePorts + 1,
//               },
//             });
//           }
//         } else {
//           const product = await productModel.findById(
//             existingProduct.productId
//           );
//           if (product) {
//             await productModel.findByIdAndUpdate(existingProduct.productId, {
//               $set: {
//                 availablePorts: product.availablePorts - 1,
//               },
//             });
//           }
//         }
//       } else {
//         // Create new digital product

//         const portsResponse = await ProxySDK.listActivePorts(auth);
//         console.log("ports response");
//         console.log(portsResponse);
//         const ports = portsResponse?.data[modem.imei] || [];
//         console.log("ports");
//         console.log(ports);

//         let result = ports.find((port) => port.portID === portData.portID);

//         const newDigitalProduct = await digitalProductModel.create({
//           ...digitalProductData,
//           result,
//           bandwidthlimin: server.settings.uploadSpeed,
//           bandwidthlimout: server.settings.downloadSpeed,
//           quotaType: server.settings.quotaType,
//           bw_quota: server.settings.bw_quota,
//         });
//         await modemModel.findByIdAndUpdate(modem._id, {
//           $push: { digitalProducts: newDigitalProduct._id },
//         });
//         await serverModel.findByIdAndUpdate(modem.sourceServer, {
//           $push: { digitalProducts: newDigitalProduct._id },
//         });
//       }
//     }

//     if (applyResult.error) {
//       return res.json({
//         message: "Port data stored but settings could not be applied",
//         data: {
//           store: storeResult.data,
//           apply: null,
//         },
//         error: applyResult.error,
//       });
//     }

//     return res.json({
//       message: "Port created and settings applied successfully",
//       data: {
//         store: storeResult.data,
//         apply: applyResult.data,
//       },
//       error: false,
//     });
//   } catch (error) {
//     console.error("Error creating/updating port:", error);
//     return res.status(500).json({
//       message: "Internal Server Error",
//       data: null,
//       error: error.message || "Unknown error occurred",
//     });
//   }
// };

const createPort = async (req, res) => {
  try {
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
        () => `XENPORT${Math.floor(100 + Math.random() * 900)}`,
        digitalProductModel,
        "portID"
      );
    }
    if (!proxy_login) {
      proxy_login = await generateUnique(
        "proxy_login",
        () => {
          // Generate a random alphanumeric username with mixed case
          const chars =
            "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
          // fix to 10 characters
          const length = 10;
          let username = "";

          // Ensure first character is a letter
          username += chars.charAt(Math.floor(Math.random() * 52));

          // Add remaining characters
          for (let i = 1; i < length; i++) {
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
          // Generate a strong random password with mixed case letters and numbers
          const upperChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
          const lowerChars = "abcdefghijklmnopqrstuvwxyz";
          const numbers = "0123456789";
          const allChars = upperChars + lowerChars + numbers;

          // fix to 10 characters
          const length = 10;
          let password = [];

          // Ensure at least one of each type
          password.push(
            upperChars.charAt(Math.floor(Math.random() * upperChars.length))
          );
          password.push(
            lowerChars.charAt(Math.floor(Math.random() * lowerChars.length))
          );
          password.push(
            numbers.charAt(Math.floor(Math.random() * numbers.length))
          );

          // Fill the rest randomly
          for (let i = 3; i < length; i++) {
            password.push(
              allChars.charAt(Math.floor(Math.random() * allChars.length))
            );
          }

          // Shuffle the password array
          for (let i = password.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [password[i], password[j]] = [password[j], password[i]];
          }

          return password.join("");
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

    const modem = await modemModel.findOne({ imei: IMEI });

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

    const portData = {
      portID,
      IMEI,
      portName: portID,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
      bandlimin: server?.settings?.uploadSpeed || 0,
      bandlimout: server?.settings?.downloadSpeed || 0,
      bw_quota: server?.settings?.bw_quota || 0,
      QUOTA_TYPE: server?.settings?.quotaType || "daily",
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
      return res.status(400).json({
        message:
          "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
        data: null,
        error: true,
      });
    }

    // Step 1: Store the port data
    const storeResult = await ProxySDK.storePort(auth, portData);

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
      const domain = server?.url || "example.com";

      // Prepare digital product data
      const digitalProductData = {
        portUID: `XenPort_${randomUUID().replace(/-/g, "").slice(0, 5)}`,
        carrier: modem.modem_details?.provider || "Unknown",
        portID: portData.portID,
        ipAddress: domain,
        portHttp: parseInt(portData.http_port) || portData.http_port,
        portSocks5: parseInt(portData.socks_port) || portData.socks_port,
        username: portData.proxy_login || portData.proxy_login,
        password: portData.proxy_password || portData.proxy_password,
        proxyType: "mobile",
        status: "active",
        modemId: modem._id,
        serverId: modem.sourceServer,
        portName: portData.portName,
        isListed: false,
      };

      // Create new digital product
      const portsResponse = await ProxySDK.listActivePorts(auth);
      const ports = portsResponse?.data[modem.imei] || [];

      let result = ports.find((port) => port.portID === portData.portID);

      const newDigitalProduct = await digitalProductModel.create({
        ...digitalProductData,
        bandwidthlimin: server?.settings?.uploadSpeed || 0,
        bandwidthlimout: server?.settings?.downloadSpeed || 0,
        bw_quota: server?.settings?.bw_quota || 0,
        quotaType: server?.settings?.quotaType || "daily",
        result,
      });
      await modemModel.findByIdAndUpdate(modem._id, {
        $push: { digitalProducts: newDigitalProduct._id },
      });
      await serverModel.findByIdAndUpdate(modem.sourceServer, {
        $push: { digitalProducts: newDigitalProduct._id },
      });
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const toggleIslisted = async (req, res) => {
  try {
    let { portID, isListed } = req.body;

    // Check if a digital product already exists for this port
    let existingProduct = await digitalProductModel.findOne({
      portID: portID,
    });

    if (!existingProduct) {
      return res.status(404).json({
        message: "Port not found",
        data: null,
        error: true,
      });
    }

    existingProduct.isListed = isListed;
    existingProduct = await existingProduct.save();
    return res.json({
      message: "Port isListed toggled successfully",
      data: existingProduct,
      error: false,
    });
  } catch (error) {
    console.error("Error updating port:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const updatePort = async (req, res) => {
  try {
    let {
      portID,
      IMEI,
      // portName,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
    } = req.body;

    // Check if a digital product already exists for this port
    let existingProduct = await digitalProductModel.findOne({
      portID: portID,
    });

    if (!existingProduct) {
      return res.status(404).json({
        message: "Port not found",
        data: null,
        error: true,
      });
    }

    const modem = await modemModel.findOne({ imei: IMEI });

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

    const existingPort = await digitalProductModel.findOne({
      serverId: server._id,
    });

    const portData = {
      portID,
      IMEI,
      portName: portID,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
      PROXY_VALID_BEFORE: req.body?.PROXY_VALID_BEFORE || null,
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
      return res.status(400).json({
        message:
          "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
        data: null,
        error: true,
      });
    }

    // Step 1: Store the port data
    const storeResult = await ProxySDK.storePort(auth, portData);

    if (storeResult.error) {
      return res.status(500).json({
        message: storeResult.message || "Failed to store port",
        data: null,
        error: storeResult.error,
      });
    }

    // Step 2: Apply settings to the port
    const applyResult = await ProxySDK.applyPortSettings(auth, portData.portID);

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

    // Instead of updating the modem document with proxies,
    // find or create a digital product for this port
    if (modem) {
      // Extract domain from server URL or use default
      const domain = server?.url || "example.com";

      // Prepare digital product data
      const digitalProductData = {
        portID: portData.portID,
        ipAddress: domain,
        portHttp: parseInt(portData.http_port),
        portSocks5: parseInt(portData.socks_port),
        username: portData.proxy_login,
        password: portData.proxy_password,
        proxyType: "mobile",

        modemId: modem._id,
        serverId: modem.sourceServer,
        portName: portData.portName,
        expirationDate: portData?.PROXY_VALID_BEFORE || null,
      };

      // Update existing digital product
      await digitalProductModel.findByIdAndUpdate(existingProduct._id, {
        $set: digitalProductData,
      });
      if (req.body.isListed === "on") {
        const product = await productModel.findById(existingProduct.productId);
        if (product) {
          await productModel.findByIdAndUpdate(existingProduct.productId, {
            $set: {
              availablePorts: product.availablePorts + 1,
            },
          });
        }
      } else {
        const product = await productModel.findById(existingProduct.productId);
        if (product) {
          await productModel.findByIdAndUpdate(existingProduct.productId, {
            $set: {
              availablePorts: product.availablePorts - 1,
            },
          });
        }
      }
    }

    return res.json({
      message: "Port created and settings applied successfully",
      data: existingProduct,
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

const updatePortBandwidth = async (req, res) => {
  try {
    let {
      portID,
      IMEI,
      // portName,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
    } = req.body;

    const modem = await modemModel.findOne({ imei: IMEI });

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

    const existingPort = await digitalProductModel.findOne({
      portID,
    });

    const portData = {
      portID,
      IMEI,
      portName: portID,
      http_port,
      socks_port,
      proxy_login,
      proxy_password,
      bandlimin: req.body?.bandlimin || 0,
      bandlimout: req.body?.bandlimout || 0,
      QUOTA_TYPE: req.body?.QUOTA_TYPE || "daily",
      bw_quota: req.body?.bw_quota || 0,
      OS: req.body?.OS || "",
      white_list: req.body?.white_list || [],
    };

    // if (
    //   !portData.IMEI &&
    //   !portData.http_port &&
    //   !portData.portID &&
    //   portData.portName &&
    //   portData.proxy_login &&
    //   portData.proxy_password &&
    //   portData.socks_port
    // ) {
    //   return res.status(400).json({
    //     message:
    //       "portID, IMEI, portName, http_port, socks_port, proxy_login, proxy_password, is required",
    //     data: null,
    //     error: true,
    //   });
    // }

    // Step 1: Store the port data
    const storeResult = await ProxySDK.storePort(auth, portData);
    console.log("store result");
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
    console.log("apply result");
    console.log(applyResult);
    if (applyResult.error) {
      return res.status(500).json({
        message: applyResult.message || "Failed to apply port settings",
        data: null,
        error: applyResult.error,
      });
    }

    // Instead of updating the modem document with proxies,
    // find or create a digital product for this port
    if (modem) {
      // Prepare digital product data
      const digitalProductData = {
        bandwidthlimin: portData?.bandlimin || 0,
        bandwidthlimout: portData?.bandlimout || 0,
        quotaType: portData?.QUOTA_TYPE || "daily",
        bw_quota: portData?.bw_quota || 0,
        ipWhitelist: portData?.white_list || [],
        OS: portData?.OS,
      };

      // Update existing digital product
      await digitalProductModel.findByIdAndUpdate(existingPort._id, {
        $set: digitalProductData,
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const deletePort = async (req, res) => {
  try {
    const { portID } = req.query;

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
      return res.status(500).json({
        message: purgeResult.message || "Failed to purge port",
        data: null,
        error: purgeResult.error,
      });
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const resetIP = async (req, res) => {
  try {
    // Parse request body
    const { imei } = req.body;

    // Validate request parameters
    if (!imei) {
      return res.json({ error: "IMEI is required" }, { status: 400 });
    }

    const modem = await modemModel.findOne({ imei: imei });

    if (!modem) {
      return res
        .status(404)
        .json({ error: "Modem not found", data: null, error: true });
    }
    console.log(imei);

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
    console.log(result);

    // Handle the response
    if (result.error) {
      return res
        .status(500)
        .json({ message: result.message, data: null, error: result.error });
    }

    console.log(result);

    return res.json({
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

const assignPorts = async (req, res) => {
  try {
    const { portID, userId, assign = true, duration } = req.body;

    if (!portID) {
      return res
        .status(400)
        .json({ message: "Port ID is required", data: null, error: true });
    }

    // Find the digital product (port)
    const port = await digitalProductModel.findOne({
      $or: [{ portID: portID }],
    });

    if (!port) {
      return res
        .status(404)
        .json({ message: "Port not found", data: null, error: true });
    }

    // If assign is true, assign the port to the user
    if (assign && userId) {
      // Check if user exists
      const user = await userModel.findById(userId);
      if (!user) {
        return res
          .status(404)
          .json({ message: "User not found", data: null, error: true });
      }

      // Check if the port is already assigned to another user
      if (port.userId && port.userId.toString() !== userId) {
        return res.status(400).json({
          message: "Port is already assigned to another user",
          data: null,
          error: true,
        });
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
        digitalProduct.rotationEnabled = false;
        digitalProduct.rotationIntervalMinutes = 0;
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const getAssignPorts = async (req, res) => {
  try {
    const { portId, userId } = req.query;

    // If portId is provided, get assignment status for that port
    if (portId) {
      const port = await digitalProductModel.findOne({
        $or: [{ _id: portId }, { portID: portId }],
      });

      if (!port) {
        return res
          .status(404)
          .json({ message: "Port not found", data: null, error: true });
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
        return res
          .status(404)
          .json({ message: "User not found", data: null, error: true });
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
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const archievePort = async (req, res) => {
  try {
    const body = req.body;
    const { portID, archieved } = body;

    if (!portID) {
      return res
        .status(400)
        .json({ message: "Port ID is required", data: null, error: true });
    }

    const port = await digitalProductModel.findById(portID);

    if (!port) {
      return res
        .status(404)
        .json({ message: "Port not found", data: null, error: true });
    }

    port.isArchived = archieved;
    await port.save();

    if (!archieved) {
      const modem = await modemModel.findById(port.modemId);
      if (modem) {
        modem.isArchived = false;
        await modem.save();
      }
    }

    return res.json({
      message: "Port archived successfully",
      data: port,
      error: false,
    });
  } catch (error) {
    console.error("Error archiving port:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

module.exports = {
  createPort,
  updatePort,
  updatePortBandwidth,
  resetIP,
  toggleIslisted,
  assignPorts,
  getAssignPorts,
  deletePort,
  archievePort,
  getPortInfo,
};
