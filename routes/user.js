const express = require("express");
const { getPort, createPort, resetIP } = require('../controllers/user.controller.js');
const router = express.Router();
const authoirzation = require("../middlewares/authorization");

router.post('/port', authoirzation, createPort);
router.get('/port', authoirzation, getPort);
router.post('/port/reset-ip', authoirzation, resetIP);

module.exports = router;