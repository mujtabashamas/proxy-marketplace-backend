const {
  listModems,
  listActivePorts,
  getModemStatus,
  resetIP,
  rebootModem,
  getPortBandwidth,
  getIPRotationLog,
  applyModemSettings,
  applyPortSettings,
  purgePort,
  storePort,
  getTopHosts,
  resetPortBandwidth,
  setRotationTime,
  resetModemByUsb
} = require("./modules/modem.js");

const ProxySDK = {
  listModems,
  listActivePorts,
  getModemStatus,
  resetIP,
  rebootModem,
  getPortBandwidth,
  getIPRotationLog,
  applyModemSettings,
  applyPortSettings,
  purgePort,
  storePort,
  getTopHosts,
  resetPortBandwidth,
  setRotationTime,
  resetModemByUsb
};

module.exports = ProxySDK;
