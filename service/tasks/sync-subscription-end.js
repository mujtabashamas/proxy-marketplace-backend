const digitalProductModel = require("../../models/digital.product.model");
const serverModel = require("../../models/server.model");
const modemModel = require("../../models/modem.model");
const userModel = require("../../models/user.model");
const ProxySDK = require("../../proxy-sdk");
const productModel = require("../../models/product.model");

async function syncSubscriptionEnd() {
  const ports = await digitalProductModel.find({});

  for (const port of ports) {
    if (port.expiry < new Date() && port.userId !== null) {
      const user = await userModel.findById(port.userId);
      if (!user) {
        console.error("User not found:", user);
      }
      user.digitalProducts.pull(port._id);
      user.assignedModems.pull(port.modemId);
      await user.save();

      const server = await serverModel.findById(port.serverId);
      const auth = {
        baseURL: server.url,
        username: server.username,
        password: server.password,
      };

      const resetResponse = await ProxySDK.resetPortBandwidth(
        auth,
        port.portID
      );
      if (resetResponse.error) {
        console.error("Failed to reset port bandwidth:", resetResponse);
      }

      const modem = await modemModel.findOne({
        _id: port.modemId,
      });
      if (!modem) {
        console.error("Modem not found:", modem);
      }

      const resetRotationResponse = await ProxySDK.setRotationTime(
        auth,
        modem.imei,
        modem.nick,
        0
      );
      if (resetRotationResponse.error) {
        console.error(
          "Failed to reset port rotation time:",
          resetRotationResponse
        );
      }

      const applyModem = await ProxySDK.applyModemSettings(auth, modem.imei);
      if (applyModem.error) {
        console.error("Failed to apply modem settings:", applyModem);
      }

      port.rotationEnabled = false;
      port.rotationIntervalMinutes = 0;
      port.userId = null;
      port.expiry = null;
      port.ipResetTime = null;
      await port.save();

      const updateProduct = await productModel.findById(port.productId);
      if (updateProduct) {
        updateProduct.assignedPorts = updateProduct.assignedPorts.filter(
          (assignedPort) =>
            assignedPort.portId
              .map((id) => id.toString())
              .includes(port._id.toString())
        );
        if (port.isListed) {
          updateProduct.availablePortsId.push(port._id);
          updateProduct.availablePorts += 1;
        }
        await updateProduct.save();
      }
    }
  }
}

module.exports = syncSubscriptionEnd;
