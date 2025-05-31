const express = require("express");
const {getPort, createPort, resetIP} = require('../controllers/user.controller.js');
const router = express.Router();

router.post('/port', createPort);
router.get('/port', getPort);
router.post('/port/reset-ip', resetIP);

module.exports = router;