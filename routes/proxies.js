const express = require("express");
const { extendSubscription, purchaseDigitalProducts, rotationTimer, transferStatus, getDigitalProducts} = require("../controllers/proxies.controller.js");

const router = express.Router();

router.post("/extend-subscription", extendSubscription);
router.post("/purchase-digital-product", purchaseDigitalProducts);
router.post("/roration-timer", rotationTimer);
router.get("/transfer-status", transferStatus);
router.get('/', getDigitalProducts);

module.exports = router;