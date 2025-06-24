const ProxySDK = require("../proxy-sdk");

const serverModel = require("../models/server.model");
const modemModel = require("../models/modem.model");
const digitalProductModel = require("../models/digital.product.model");
const settingModel = require("../models/setting.model");
const randomUUID = require("crypto-randomuuid");

async function syncModemsForServer(server) {
  const auth = {
    username: server.username,
    password: server.password,
    baseURL: server.url,
  };

  const modemResponse = await ProxySDK.listModems(auth);
  if (!modemResponse.data || !Array.isArray(modemResponse.data)) {
    return [];
  }
  const modems = modemResponse.data;
  const savedModems = [];
  for (const modem of modems) {
    try {
      const imei = modem?.modem_details?.IMEI;
      const nick = modem?.modem_details?.NICK;
      if (!imei) continue;
      const modemData = {
        imei,
        nick,
        modem_details: modem.modem_details || {},
        net_details: modem.net_details || {},
        proxy_creds: modem.proxy_creds || {},
        android: modem.android || {},
        sourceServer: server._id,
      };
      let modemDoc = await modemModel.findOne({ imei });
      if (modemDoc) {
        await modemModel.findByIdAndUpdate(modemDoc._id, { $set: modemData });
      } else {
        modemDoc = await modemModel.create(modemData);
        await serverModel.findByIdAndUpdate(server._id, {
          $addToSet: { modems: modemDoc._id },
        });
      }
      savedModems.push(modemDoc);
    } catch (error) {
      // Ignore errors, just continue
    }
  }
  return await modemModel.find({ sourceServer: server._id }); // return all modems for this server
}
async function syncPortsForModem(modem) {
  const server = await serverModel.findById(modem.sourceServer);

  const auth = {
    username: server.username,
    password: server.password,
    baseURL: server.url,
  };

  const portsResponse = await ProxySDK.listActivePorts(auth);
  if (!portsResponse.data) return;
  const portsByImei = portsResponse.data;
  const modemPorts = portsByImei[modem.imei] || [];
  if (modemPorts.length === 0) return;
  await modemModel.findByIdAndUpdate(modem._id, {
    $set: { proxies: modemPorts },
  });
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
        portHttp: parseInt(port.HTTP_PORT) || 0,
        portSocks5: parseInt(port.SOCKS_PORT) || 0,
        username: port.LOGIN || "proxy",
        password: port.PASSWORD || "proxy",
        proxyType: "mobile",
        expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        status: "active",
      };
      const portId = port.portID || `${modem.imei}-${portDetails.portHttp}`;
      const existingProduct = await digitalProductModel.findOne({
        ipAddress: portDetails.ipAddress,
        portHttp: portDetails.portHttp,
      });
      if (existingProduct) {
        await digitalProductModel.findByIdAndUpdate(existingProduct._id, {
          $set: {
            ...portDetails,
            modemId: modem._id,
            lastUpdated: new Date(),
          },
        });
      } else {
        await digitalProductModel.create({
          ...portDetails,
          modemId: modem._id,
          portId: portId,
          lastUpdated: new Date(),
        });
      }
    } catch (error) {
      // Ignore errors, just continue
      console.error(`Error processing port for modem ${modem.imei}:`, error);
    }
  }

  return true;
}

async function syncServerAll(server) {
  try {
    let settings = await settingModel.findOne();
    if (!settings) settings = await settingModel.create({ syncAll: false });
    if (settings.syncAll) return;

    await settingModel.findOneAndUpdate(
      { syncAll: false },
      { $set: { syncAll: true } }
    );

    await serverModel.findByIdAndUpdate(server._id, {
      $set: { status: "Processing", failedReason: null },
    });

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    const modemResponse = await ProxySDK.listModems(auth);
    if (!modemResponse.data || !Array.isArray(modemResponse.data)) {
      console.warn(`[syncServerAll] No modems found for server:`, server._id);
      await serverModel.findByIdAndUpdate(server._id, {
        $set: { status: "Completed", failedReason: "No modems found" },
      });
      return;
    }

    let modems = modemResponse.data;
    modems = modems.filter((modem) => modem.STATE === "added");
    const portsResponse = await ProxySDK.listActivePorts(auth);
    const portsByImei = portsResponse.data || {};

    // check modems in the database for the server, and if any is missing in the modems delete them,
    // also delete it ports/digital product
    const modemDocs = await modemModel.find({ sourceServer: server._id });
    for (const modemDoc of modemDocs) {
      if (!modems.find((modem) => modem.modem_details.IMEI === modemDoc.imei)) {
        let digitalProducts = await digitalProductModel.find({
          modemId: modemDoc._id,
        });
        for (const digitalProduct of digitalProducts) {
          await digitalProductModel.deleteOne({ _id: digitalProduct._id });
          await serverModel.findByIdAndUpdate(server._id, {
            $pull: { digitalProducts: digitalProduct._id },
          });
        }
        await modemModel.deleteOne({ _id: modemDoc._id });
        await serverModel.findByIdAndUpdate(server._id, {
          $pull: { modems: modemDoc._id },
        });
      }
    }

    let i = 0;

    for (const modem of modems) {
      try {
        i += 1;

        const imei = modem?.modem_details?.IMEI;
        const nick = modem?.modem_details?.NICK;
        const modemState = modem?.STATE;
        if (!imei && modemState !== "added") {
          console.warn(
            `[syncServerAll] Skipping modem with missing IMEI or not added:`,
            modem
          );
          // await serverModel.findByIdAndUpdate(server._id, {
          //   $set: { status: "Failed", failedReason: "Missing IMEI" },
          // });
          continue;
        }
        console.log(`[syncServerAll] Processing modem: ${imei}`);
        let modemDoc = await modemModel.findOne({ imei });
        if (modemDoc?.isArchived) {
          console.warn(`[syncServerAll] Skipping archived modem: ${imei}`);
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

        if (modemDoc) {
          await modemModel.findByIdAndUpdate(modemDoc._id, { $set: modemData });
        } else {
          modemDoc = await modemModel.create(modemData);
          modemDoc.isArchived = true;
          await modemDoc.save();
        }

        if (!server.modems.includes(modemDoc._id)) {
          await serverModel.findByIdAndUpdate(server._id, {
            $addToSet: { modems: modemDoc._id },
          });
        }

        // Immediately fetch and save ports for this modem
        const modemPorts = portsByImei[imei] || [];
        if (modemPorts.length > 0) {
          console.log(
            `[syncServerAll] Found ${modemPorts.length} ports for modem: ${imei}`
          );

          for (const port of modemPorts) {
            try {
              console.log(
                `[syncServerAll] Processing modem ${imei} port: ${port.portID}`
              );

              const domain = port.http_creds.split(":")[1].replace("//", "");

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
                // pricing: settings.pricing || {},
              };

              const existingProduct = await digitalProductModel.findOne({
                portID: port.portID,
              });

              if (existingProduct?.isArchived) {
                console.warn(
                  `[syncServerAll] Skipping archived product:`,
                  existingProduct
                );
                continue;
              }

              // const portData = {
              //   portID: port?.portID,
              //   IMEI: imei,
              //   portName: port?.portID,
              //   http_port: portDetails.portHttp,
              //   socks_port: portDetails.portSocks5,
              //   proxy_login: port?.LOGIN,
              //   proxy_password: port?.PASSWORD,
              //   PROXY_VALID_BEFORE: null,
              //   bandlimin:
              //     port?.bandlimin || settings.defaultSettings.downloadLimit || 0,
              //   bandlimout:
              //     port?.bandlimout || settings.defaultSettings.uploadLimit || 0,
              //   QUOTA_TYPE:
              //     port?.QUOTA_TYPE ||
              //     settings.defaultSettings.quotaType ||
              //     "daily",
              //   bw_quota: port?.bw_quota || settings.defaultSettings.quota || 0,
              // };
              // Step 1: Store the port data
              // const storeResult = await ProxySDK.storePort(auth, portData);
              // console.log(storeResult);
              // if (storeResult.error) {
              //   console.error(`[syncServerAll] Error storing port for modem ${modem.imei}: `, storeResult);
              // }

              let portProduct;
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
                portProduct = existingProduct;
              } else {
                const createdProduct = await digitalProductModel.create({
                  ...portDetails,
                  portUID: `XenPort_${randomUUID()
                    .replace(/-/g, "")
                    .slice(0, 5)} `,
                  modemId: modemDoc._id,
                  serverId: server._id,
                  isArchived: true,
                  lastUpdated: new Date(),
                });
                portProduct = createdProduct;
              }
              if (!server.digitalProducts.includes(portProduct._id)) {
                await serverModel.findByIdAndUpdate(server._id, {
                  $addToSet: { digitalProducts: portProduct._id },
                });
              }

              if (!modemDoc.digitalProducts.includes(portProduct._id)) {
                await modemModel.findByIdAndUpdate(modemDoc._id, {
                  $addToSet: { digitalProducts: portProduct._id },
                });
              }
            } catch (error) {
              // Ignore errors for ports
              console.error(
                `[syncServerAll] Error processing port for modem ${modem.imei}: `,
                error
              );
            }
          }

          // same for ports in the modem and database
          const portsDocs = await digitalProductModel.find({
            modemId: modemDoc._id,
          });
          for (const portDoc of portsDocs) {
            if (!modemPorts.find((port) => port.portID === portDoc.portID)) {
              await digitalProductModel.deleteOne({ _id: portDoc._id });
              await modemModel.findByIdAndUpdate(modemDoc._id, {
                $pull: { digitalProducts: portDoc._id },
              });
              await serverModel.findByIdAndUpdate(server._id, {
                $pull: { digitalProducts: portDoc._id },
              });
            }
          }
        }
      } catch (error) {
        // Ignore errors for modems
        console.error(
          `[syncServerAll] Error processing modem ${modem.imei}: `,
          error
        );
        return false;
      }
    }

    await serverModel.findByIdAndUpdate(server._id, {
      $set: { status: "Completed", failedReason: null, lastPing: new Date() },
    });

    await settingModel.findOneAndUpdate(
      { syncAll: true },
      { $set: { syncAll: false } }
    );

    return true;
  } catch (error) {
    console.error("Error in synchronization process:", error);
    return false;
  }
}

async function testServerConnection(username, password, url) {
  const auth = {
    username: username,
    password: password,
    baseURL: url,
  };

  const modemResponse = await ProxySDK.listModems(auth);
  if (!modemResponse.data) {
    return false;
  }

  if (modemResponse?.error?.includes("401")) {
    return false;
  }

  return true;
}

async function syncServerCron(server) {
  try {
    await serverModel.findByIdAndUpdate(server._id, {
      $set: { status: "Syncing", failedReason: null },
    });

    const auth = {
      username: server.username,
      password: server.password,
      baseURL: server.url,
    };

    for (let i = 0; i < 5; i++) {
      const test = await testServerConnection(
        server.username,
        server.password,
        server.url
      );
      if (test) {
        await serverModel.findByIdAndUpdate(server._id, {
          $set: { isOnline: true },
        });
        break;
      }
      if (i === 4 && !test) {
        await serverModel.findByIdAndUpdate(server._id, {
          $set: { isOnline: false, status: "Review" },
        });
        await digitalProductModel.updateMany(
          { serverId: server._id },
          { $set: { status: "Review", isListed: false, isOnline: false } }
        );
      }
    }

    const modemResponse = await ProxySDK.listModems(auth);
    if (!modemResponse.data || !Array.isArray(modemResponse.data)) {
      console.warn(`[syncServerAll] No modems found for server:`, server._id);
      await serverModel.findByIdAndUpdate(server._id, {
        $set: { status: "Completed", failedReason: "No modems found" },
      });
      return;
    }

    let modems = modemResponse.data;
    modems = modems.filter((modem) => modem.STATE === "added");

    const portsResponse = await ProxySDK.listActivePorts(auth);
    const portsByImei = portsResponse.data || {};

    // check modems in the database for the server, and if any is missing in the modems delete them,
    // also delete it ports/digital product
    const modemDocs = await modemModel.find({ sourceServer: server._id });
    for (const modemDoc of modemDocs) {
      if (!modems.find((modem) => modem.modem_details.IMEI === modemDoc.imei)) {
        // let digitalProducts = await digitalProductModel.find({
        //   modemId: modemDoc._id,
        // });
        // for (const digitalProduct of digitalProducts) {
        //   await digitalProductModel.deleteOne({ _id: digitalProduct._id });
        //   await serverModel.findByIdAndUpdate(server._id, {
        //     $pull: { digitalProducts: digitalProduct._id },
        //   });
        // }
        // await modemModel.deleteOne({ _id: modemDoc._id });
        // await serverModel.findByIdAndUpdate(server._id, {
        //   $pull: { modems: modemDoc._id },
        // });

        await modemModel.findByIdAndUpdate(modemDoc._id, {
          $set: { status: "Review", isOnline: false },
        });
        await digitalProductModel.updateMany(
          { modemId: modemDoc._id },
          { $set: { status: "Review", isOnline: false, isListed: false } }
        );
      }
    }

    let i = 0;

    for (const modem of modems) {
      try {
        i += 1;

        const imei = modem?.modem_details?.IMEI;
        const nick = modem?.modem_details?.NICK;
        if (!imei || modem.STATE !== "added") {
          console.warn(
            `[syncServerAll] Skipping modem with missing IMEI:`,
            modem
          );
          // await serverModel.findByIdAndUpdate(server._id, {
          //   $set: { status: "Failed", failedReason: "Missing IMEI" },
          // });
          continue;
        }
        console.log(`[syncServerAll] Processing modem: ${imei}`);
        let modemDoc = await modemModel.findOne({ imei });
        if (modemDoc?.isArchived) {
          console.warn(`[syncServerAll] Skipping archived modem: ${imei}`);
          await modemModel.findByIdAndUpdate(modemDoc._id, {
            $set: { isOnline: true },
          });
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
          isOnline: true,
        };

        if (modemDoc) {
          await modemModel.findByIdAndUpdate(modemDoc._id, { $set: modemData });
        } else {
          modemDoc = await modemModel.create(modemData);
        }

        if (!server.modems.includes(modemDoc._id)) {
          await serverModel.findByIdAndUpdate(server._id, {
            $addToSet: { modems: modemDoc._id },
          });
        }

        // Immediately fetch and save ports for this modem
        const modemPorts = portsByImei[imei] || [];
        if (modemPorts.length > 0) {
          console.log(
            `[syncServerAll] Found ${modemPorts.length} ports for modem: ${imei}`
          );
          for (const port of modemPorts) {
            try {
              console.log(
                `[syncServerAll] Processing modem ${imei} port: ${port.portID}`
              );

              const domain = port.http_creds.split(":")[1].replace("//", "");

              const existingProduct = await digitalProductModel.findOne({
                portID: port.portID,
              });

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
                expirationDate: port.PROXY_VALID_BEFORE,
                proxyType: "mobile",
                status: "active",
                result: port || {},
                // bandwidthlimin: port?.bandlimin || ,
                // bandwidthlimout: port?.bandlimout,
                // bw_quota: port?.bw_quota,
                // quotaType: port?.QUOTA_TYPE,
                isOnline: true,

                // pricing: settings.pricing || {},
              };

              if (
                portDetails?.portHttp >= 9000 ||
                portDetails?.portHttp <= 8000 ||
                portDetails?.portSocks5 >= 6000 ||
                portDetails?.portSocks5 <= 5000
              ) {
                console.warn(
                  `[syncServerAll] Skipping archived or random port:`,
                  existingProduct
                );
                continue;
              }

              if (existingProduct?.isArchived) {
                await digitalProductModel.findByIdAndUpdate(
                  existingProduct._id,
                  { $set: { isOnline: true } }
                );
              }

              // const portData = {
              //   portID: port?.portID,
              //   IMEI: imei,
              //   portName: port?.portID,
              //   http_port: portDetails.portHttp,
              //   socks_port: portDetails.portSocks5,
              //   proxy_login: port?.LOGIN,
              //   proxy_password: port?.PASSWORD,
              //   PROXY_VALID_BEFORE: null,
              //   bandlimin:
              //     port?.bandlimin || settings.defaultSettings.downloadLimit || 0,
              //   bandlimout:
              //     port?.bandlimout || settings.defaultSettings.uploadLimit || 0,
              //   QUOTA_TYPE:
              //     port?.QUOTA_TYPE ||
              //     settings.defaultSettings.quotaType ||
              //     "daily",
              //   bw_quota: port?.bw_quota || settings.defaultSettings.quota || 0,
              // };
              // Step 1: Store the port data
              // const storeResult = await ProxySDK.storePort(auth, portData);
              // console.log(storeResult);
              // if (storeResult.error) {
              //   console.error(`[syncServerAll] Error storing port for modem ${modem.imei}: `, storeResult);
              // }
              let portProduct;
              if (existingProduct) {
                if (existingProduct.userId) {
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
                  portProduct = existingProduct;
                } else {
                  await digitalProductModel.findByIdAndUpdate(
                    existingProduct._id,
                    {
                      $set: {
                        ...portDetails,
                        bandwidthlimin:
                          existingProduct?.bandwidthlimin ||
                          server?.settings?.downloadSpeed ||
                          0,
                        bandwidthlimout:
                          existingProduct?.bandwidthlimout ||
                          server?.settings?.uploadSpeed ||
                          0,
                        bw_quota:
                          existingProduct?.bw_quota ||
                          server?.settings?.bw_quota ||
                          0,
                        quotaType:
                          existingProduct?.quotaType ||
                          server?.settings?.quotaType ||
                          "daily",
                        modemId: modemDoc._id,
                        serverId: server._id,
                        lastUpdated: new Date(),
                      },
                    }
                  );
                  portProduct = existingProduct;
                }
              } else {
                const createdProduct = await digitalProductModel.create({
                  ...portDetails,
                  portUID: `XenPort_${randomUUID()
                    .replace(/-/g, "")
                    .slice(0, 5)} `,
                  modemId: modemDoc._id,
                  serverId: server._id,
                  lastUpdated: new Date(),
                });
                portProduct = createdProduct;
              }

              if (!modemDoc.digitalProducts.includes(portProduct._id)) {
                await modemModel.findByIdAndUpdate(modemDoc._id, {
                  $addToSet: { digitalProducts: portProduct._id },
                });
              }

              if (!server.digitalProducts.includes(portProduct._id)) {
                await serverModel.findByIdAndUpdate(server._id, {
                  $addToSet: { digitalProducts: portProduct._id },
                });
              }
            } catch (error) {
              // Ignore errors for ports
              console.error(
                `[syncServerAll] Error processing port for modem ${modem.imei}: `,
                error
              );
            }
          }

          // same for ports in the modem and database
          const portsDocs = await digitalProductModel.find({
            modemId: modemDoc._id,
          });
          for (const portDoc of portsDocs) {
            if (!modemPorts.find((port) => port.portID === portDoc.portID)) {
              if (
                portDoc?.portHttp >= 9000 ||
                portDoc?.portHttp <= 8000 ||
                portDoc?.portSocks5 >= 6000 ||
                portDoc?.portSocks5 <= 5000
              ) {
                console.warn(
                  `[syncServerAll] Skipping archived or random port product:`,
                  portDoc
                );
                continue;
              }
              await digitalProductModel.findByIdAndUpdate(portDoc._id, {
                $set: { status: "Review", isOnline: false, isListed: false },
              });
              const portdata = {
                portID: portDoc.portID,
                IMEI: imei,
                portName: portDoc.portID,
                http_port: portDoc.portHttp,
                socks_port: portDoc.portSocks5,
                proxy_login: portDoc.username,
                proxy_password: portDoc.password,
                PROXY_VALID_BEFORE: null,
                bandlimin: portDoc.bandlimin || 0,
                bandlimout: portDoc.bandlimout || 0,
                QUOTA_TYPE: portDoc.quotaType || "daily",
                bw_quota: portDoc.bw_quota || 0,
                OS: portDoc.OS,
                white_list: portDoc.ipWhitelist,
              };
              // await ProxySDK.purgePort(auth, portDoc.portID);
              await ProxySDK.storePort(auth, portdata);
              await ProxySDK.applyPortSettings(auth, portDoc.portID);
            }
          }
        }
      } catch (error) {
        // Ignore errors for modems
        console.error(
          `[syncServerAll] Error processing modem ${modem.imei}: `,
          error
        );
        return false;
      }
    }

    await serverModel.findByIdAndUpdate(server._id, {
      $set: { status: "Completed", failedReason: null, lastPing: new Date() },
    });

    return true;
  } catch (error) {
    console.error("Error in synchronization process:", error);
    return false;
  }
}

module.exports = {
  syncModemsForServer,
  syncPortsForModem,
  syncServerAll,
  syncServerCron,
  testServerConnection,
};
