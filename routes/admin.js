const express = require("express");
const router = express.Router();
const adminAuth = require("../middlewares/adminAuthorization.js");
const {
  getAnalytics,
  getPayment,
  getSetting,
  updateSetting,
  getTransactions,
  getTransfer,
  getAdjustment,
} = require("../controllers/admin.controller.js");

const {
  getModem,
  deleteModem,
  resetByUsb,
  rebootModem,
  archieveModem,
  applySettings,
  selectedModemArchieve,
} = require("../controllers/admin-modem.controller.js");

const {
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
  selectedPortArchieve,
} = require("../controllers/admin-port.controller.js");

const {
  getDigitalProducts,
  createDigitalProducts,
  updateDigitalProducts,
  archiveDigitalProducts,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getSingleProduct,
} = require("../controllers/admin-product.controller.js");

const {
  getServers,
  createServer,
  updateServer,
  deleteServer,
  getUnassignedServers,
  syncAllServers,
  createServerPort,
} = require("../controllers/admin-server.controller.js");

const {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  getUsersBalance,
  updateUserBalance,
} = require("../controllers/admin-user.controller.js");

router.get("/analytics", adminAuth, getAnalytics);

router.get("/digital-product", adminAuth, getDigitalProducts);
router.post("/digital-product", adminAuth, createDigitalProducts);
router.put("/digital-product", adminAuth, updateDigitalProducts);
router.patch("/digital-product", adminAuth, archiveDigitalProducts);

router.get("/get-users-balance", adminAuth, getUsersBalance);
router.post("/get-users-balance", adminAuth, updateUserBalance);

router.get("/modem", adminAuth, getModem);
router.delete("/modem", adminAuth, deleteModem);
router.post("/modem/reset-by-usb", adminAuth, resetByUsb);
router.post("/modem/reboot", adminAuth, rebootModem);
router.post("/modem/archieve", adminAuth, archieveModem);
router.post("/modem/apply-settings", adminAuth, applySettings);
router.post("/modem/archieve-selected", adminAuth, selectedModemArchieve);

router.get("/payment", adminAuth, getPayment);

router.get("/port", adminAuth, getPortInfo);
router.post("/port", adminAuth, createPort);
router.put("/port", adminAuth, updatePort);
router.put("/port/bandwidth", adminAuth, updatePortBandwidth);
router.delete("/port", adminAuth, deletePort);
router.post("/port/reset-ip", adminAuth, resetIP);
router.post("/port/assign", adminAuth, assignPorts);
router.get("/port/assign", adminAuth, getAssignPorts);
router.post("/port/archieve", adminAuth, archievePort);
router.post("/port/toggle-islisted", adminAuth, toggleIslisted);
router.post("/port/archieve-selected", adminAuth, selectedPortArchieve);

router.post("/product", adminAuth, createProduct);
router.get("/product", adminAuth, getProducts);
router.get("/product/:id", adminAuth, getSingleProduct);
router.put("/product/:id", adminAuth, updateProduct);
router.delete("/product/:id", adminAuth, deleteProduct);

router.get("/server", adminAuth, getServers);
router.post("/server", adminAuth, createServer);
router.put("/server", adminAuth, updateServer);
router.delete("/server", adminAuth, deleteServer);
router.get("/server/unassigned-servers", adminAuth, getUnassignedServers);
router.get("/server/sync-all", adminAuth, syncAllServers);
router.post("/server/ports", adminAuth, createServerPort);

router.get("/setting", adminAuth, getSetting);
router.patch("/setting", adminAuth, updateSetting);

router.get("/transaction", adminAuth, getTransactions);
router.get("/adjustment", adminAuth, getAdjustment);

router.get("/transfer", adminAuth, getTransfer);

router.get("/user", adminAuth, getUsers);
router.post("/user", adminAuth, createUser);
router.put("/user", adminAuth, updateUser);
router.delete("/user", adminAuth, deleteUser);

module.exports = router;
