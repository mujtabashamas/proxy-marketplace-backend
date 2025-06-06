const express = require("express");
const { extendSubscription, purchaseDigitalProducts, rotationTimer, transferStatus, getDigitalProducts } = require("../controllers/proxies.controller.js");
const authoirzation = require("../middlewares/authorization");

const router = express.Router();

router.post("/extend-subscription", authoirzation, extendSubscription);
router.post("/purchase-digital-product", authoirzation, purchaseDigitalProducts);
router.post("/rotation-timer", authoirzation, rotationTimer);
router.get("/transfer-status", authoirzation, transferStatus);
router.get('/', authoirzation, getDigitalProducts);

module.exports = router;