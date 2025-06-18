const express = require("express");
const {
  getPort,
  createPort,
  resetIP,
  resetByUsb,
} = require("../controllers/user.controller.js");
const router = express.Router();
const authoirzation = require("../middlewares/authorization");

router.post("/port", authoirzation, createPort);
router.get("/port", authoirzation, getPort);
router.post("/port/reset-ip", authoirzation, resetIP);
router.post("/port/reset-by-usb", authoirzation, resetByUsb);

module.exports = router;
