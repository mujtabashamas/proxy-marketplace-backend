const express = require("express");
const router = express.Router();

const {checkSubscriptionExpiry, syncAllServer, updateSubscription} = require('../controllers/cron.controller.js');

router.get('/check-subscription-expiry', checkSubscriptionExpiry);
router.get('/sync-all-server', syncAllServer);
router.get('/update-subscriptions', updateSubscription);

module.exports = router;