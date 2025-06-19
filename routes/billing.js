const express = require("express");
const router = express.Router();
const {
  createUserPayment,
  deposits,
  getUserBalance,
  newPayment,
  getStatus,
  nowPaymentWebhook,
  getCurrency,
} = require("../controllers/billing.controller");
const authoirzation = require("../middlewares/authorization");

router.post("/create-payment", authoirzation, createUserPayment);
router.get("/deposits", authoirzation, deposits);
router.post("/new", authoirzation, newPayment);
router.get("/status", authoirzation, getStatus);
router.get("/user-balance", authoirzation, getUserBalance);
router.get("/currency", authoirzation, getCurrency);
router.post("/webhook", nowPaymentWebhook);

module.exports = router;
