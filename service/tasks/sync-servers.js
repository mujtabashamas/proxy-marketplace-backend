const Server = require("../../models/server.model");
const Modem = require("../../models/modem.model");
const ProxySDK = require("../../proxy-sdk");
const Settings = require("../../models/setting.model");

const syncAllServer = async () => {
  const settings = await Settings.findOne({});
  if (!settings) {
    return;
  }

  const syncAll = settings.syncAll;
  if (syncAll) {
    return;
  }

  await Settings.updateOne({
    $set: {
      syncAll: false,
    },
  });

  const servers = await Server.find({});
  console.log(`Syncing ${servers.length} servers...`);

  for (const server of servers) {
    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };
    const modemResponse = await ProxySDK.listModems(auth);

    if (!modemResponse.data || !Array.isArray(modemResponse.data)) {
      await Server.findByIdAndUpdate(server._id, {
        $set: {
          status: "Failed",
          failedReason: "No modems found"
        },
      })
      continue;
    }

    const modems = modemResponse.data || [];
    const portsResponse = await ProxySDK.listActivePorts(auth);

    const portsByImei = portsResponse.data || {};

    for (const modem of modems) {
      try {
        const imei = modem?.modem_details?.IMEI;
        const nick = modem?.modem_details?.NICK;
        if (!imei) {
          console.log("No imei found");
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

        const modemPorts = portsByImei[imei] || [];
        if (modemPorts.length > 0) {
          for (const port of modemPorts) {
            try {
              const domain = port.http_creds ? port.http_creds.split(":")[1].replace("//", "") : "";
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
            }
          }
        }
      } catch (error) {
        console.error("Error in synchronization process:", error);
      }
    }

    await Server.findByIdAndUpdate(server._id, {
      $set: {
        lastPing: new Date(),
      },
    });
  }

  await Settings.updateOne({
    $set: {
      syncAll: false,
    },
  });

  return true;
}

module.exports = syncAllServer;
