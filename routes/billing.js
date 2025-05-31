const express = require("express");
const router = express.Router();
const {createPaymentFromAdmin, createSubscription, deposits, newPayment, getStatus, postStatus, getUserBalanceFromAdmin}  = require('../controllers/billing.controller');

router.post('/create-payment', createPaymentFromAdmin);
router.post('/create-subscripiton', createSubscription);
router.get('/deposits', deposits);
router.post('/new', newPayment);
router.get('/status', getStatus);
router.post('/status', postStatus);
router.get('/user-balance', getUserBalanceFromAdmin)

module.exports = router;