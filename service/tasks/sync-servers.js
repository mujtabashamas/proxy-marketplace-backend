const Server = require("../../models/server.model");
const Modem = require("../../models/modem.model");
const ProxySDK = require("../../proxy-sdk");
const Settings = require("../../models/setting.model");
const { syncServerCron } = require("../../service/server.service");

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
    await syncServerCron(server);
  }

  await Settings.updateOne({
    $set: {
      syncAll: false,
    },
  });

  return true;
};

module.exports = syncAllServer;
