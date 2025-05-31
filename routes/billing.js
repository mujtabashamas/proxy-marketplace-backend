const express = require("express");
const router = express.Router();
const {
  createUserPayment,
  createSubscription,
  deposits,
  newPayment,
  getStatus,
  postStatus,
  getUserBalanceFromAdmin,
  nowPaymentWebhook
} = require('../controllers/billing.controller');
const authoirzation = require("../middlewares/authorization");

router.post('/create-payment', authoirzation, createUserPayment);
router.post('/create-subscripiton', authoirzation, createSubscription);
router.get('/deposits', authoirzation, deposits);
router.post('/new', authoirzation, newPayment);
router.get('/status', authoirzation, getStatus);
router.post('/status', authoirzation, postStatus);
router.get('/user-balance', authoirzation, getUserBalanceFromAdmin)
router.post('/webhook', nowPaymentWebhook)

module.exports = router;