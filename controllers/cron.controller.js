const User = require("../models/user.model");
const Product = require("../models/product.model");
const DigitalProduct = require("../models/digital.product.model");
const Server = require("../models/server.model");
const Modem = require("../models/modem.model");
const ProxySDK = require("../proxy-sdk");
const Transfer = require("../models/transfer.model");
const {getTransferStatus, getNowPaymentsToken} = require("../service/nowpayment.service");

const checkSubscriptionExpiry = async (req, res) => {
  try {
    const users = await User.find({
      isSubscribed: true,
    });

    for (const user of users) {
      const digitalProducts = await DigitalProduct.find({
        userId: user._id,
      });

      for (const digitalProduct of digitalProducts) {
        if (digitalProduct.expiry < new Date()) {
          digitalProduct.userId = null;
          digitalProduct.expiry = null;
          await digitalProduct.save();
          user.digitalProducts = user.digitalProducts.filter(
            (digitalProduct) => digitalProduct.expiry > new Date()
          );
          user.assignedModems = user.assignedModems.filter(
            (modem) => !user.digitalProducts.some((dp) => dp.modemId.toString() === modem.toString())
          );
          await user.save();

          const product = await productModel.findById(digitalProduct.productId);
          if (product) {
            product.assignedPorts = product.assignedPorts.filter(
              (assignedPort) =>
                assignedPort.portId.toString() !== digitalProduct._id.toString()
            );
            product.availablePorts = Math.max(0, (product.availablePorts || 1) + 1);
            await product.save();
          }
        }
      }
      if (user.digitalProducts.length === 0) {
        user.isSubscribed = false;
        user.assignedModems = [];
        user.digitalProducts = [];
        await user.save();
      }
      
    }

    return res.json({
      message: "Subscription expiry checked",
      data: {
        users,
      },
    });
  } catch (error) {
    return res.status(500).json({ message: "Internal Server Error", error: error });
  }
}

const syncAllServer = async (req, res) => {
  const servers = await Server.find({});

  for (const server of servers) {
    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };
    const modemResponse = await ProxySDK.listModems(auth);
    if (!modemResponse.data || !Array.isArray(modemResponse.data)) {
      await Server.findByIdAndUpdate(server._id, {
        $set: { status: "Failed", failedReason: "No modems found" },
      });
      return res.status(500).json(
        {
          message: "Error in synchronization process",
          data: null,
          error: "No modems found",
        },
      );
    }

    const modems = modemResponse.data;
    const portsResponse = await ProxySDK.listActivePorts(auth);
    const portsByImei = portsResponse.data || {};

    for (const modem of modems) {
      try {
        const imei = modem?.modem_details?.IMEI;
        const nick = modem?.modem_details?.NICK;
        if (!imei) {
          continue;
        }
        const modemData = {
          imei,
          nick,
          modem_details: modem.modem_details || {},
          net_details: modem.net_details || {},
          proxy_creds: modem.proxy_creds || {},
          android: modem.android || {},
          sourceServer: server._id,
        };
        let modemDoc = await Modem.findOne({ imei });
        if (modemDoc) {
          await Modem.findByIdAndUpdate(modemDoc._id, { $set: modemData });
        } else {
          modemDoc = await Modem.create(modemData);
          await Server.findByIdAndUpdate(server._id, {
            $addToSet: { modems: modemDoc._id },
          });
        }
        // Immediately fetch and save ports for this modem
        const modemPorts = portsByImei[imei] || [];
        if (modemPorts.length > 0) {
          for (const port of modemPorts) {
            try {
              const domain = port.http_creds
                ? port.http_creds.split(":")[1].replace("//", "")
                : "example.com";
              const portDetails = {
                // country: port.country || "USA",
                carrier: port.carrier || modem.provider || "Unknown",
                // region: port.region || "Florida",
                ipAddress: domain,
                portID: port.portID,
                portName: port.portID,
                portHttp: parseInt(port.HTTP_PORT) || 0,
                portSocks5: parseInt(port.SOCKS_PORT) || 0,
                username: port.LOGIN || "proxy",
                password: port.PASSWORD || "proxy",
                proxyType: "mobile",
                status: "active",
                result: port || {},
                bandwidthlimin: settings.defaultSettings.downloadLimit || 0,
                bandwidthlimout: settings.defaultSettings.uploadLimit || 0,
                bw_quota: settings.defaultSettings.quota || 0,
                quotaType: settings.defaultSettings.quotaType || "daily",
              };
              const portId = port.portID || `${imei}-${portDetails.portHttp}`;
              const existingProduct = await digitalProductModel.findOne({
                ipAddress: portDetails.ipAddress,
                portHttp: portDetails.portHttp,
              });
              if (existingProduct) {
                await digitalProductModel.findByIdAndUpdate(
                  existingProduct._id,
                  {
                    $set: {
                      ...portDetails,
                      modemId: modemDoc._id,
                      serverId: server._id,
                      lastUpdated: new Date(),
                    },
                  }
                );

                await Modem.findByIdAndUpdate(modemDoc._id, {
                  $addToSet: { digitalProducts: existingProduct._id },
                });

                await Server.findByIdAndUpdate(server._id, {
                  $addToSet: { digitalProducts: existingProduct._id },
                });
              } else {
                const createdProduct = await digitalProductModel.create({
                  ...portDetails,
                  modemId: modemDoc._id,
                  serverId: server._id,
                  portId: portId,
                  lastUpdated: new Date(),
                });

                await Modem.findByIdAndUpdate(modemDoc._id, {
                  $addToSet: { digitalProducts: createdProduct._id },
                });

                await Server.findByIdAndUpdate(server._id, {
                  $addToSet: { digitalProducts: createdProduct._id },
                });
              }
            } catch (error) {
              // Ignore errors for ports
              return res.status(500).json(
                {
                  message: "Error in synchronization process",
                  data: null,
                  error: error.message || "Unknown error",
                },
              );
            }
          }
        }
      } catch (error) {
        return res.status(500).json(
          {
            message: "Error in synchronization process",
            data: null,
            error: error.message || "Unknown error",
          },
        );
      }
    }
  }

  return res.json({
    message: "Synchronization process completed",
    data: null,
    error: false,
  });
}

const updateSubscription = async (req, res) => {
  try {
    const token = await getNowPaymentsToken();

    const transfers = await Transfer.find({
      status: "waiting",
    });

    for (const transfer of transfers) {
      const transferResp = await getTransferStatus(transfer.transferId, token);

      if (transferResp.status === "finished") {
        const user = await User.findById(transfer.userId);
        user.isSubscribed = true;
        user.subscriptionExpiryDate = new Date(
          new Date().getTime() + transfer.package.duration * 24 * 60 * 60 * 1000
        );
        user.transferId = null;
        await user.save();

        transfer.status = "finished";
        await transfer.save();
      }
    }
    res.json({
      message: "Subscription updated",
      data: {
        user,
      },
      error: false,
    });
  } catch (error) {
    return res.status(500).json(
      { message: "Internal Server Error", error: error },
    );
  }
}


module.exports = {
    checkSubscriptionExpiry,
    syncAllServer,
    updateSubscription
}