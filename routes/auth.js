const express = require("express");
const {
  register,
  login,
  forgotPassword,
  resetPassword,
  updatePassword,
  updateProfile,
  verifyToken
} = require("../controllers/auth.controller.js");
const authoirzation = require("../middlewares/authorization");
const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.patch("/update-password", authoirzation, updatePassword);
router.patch("/update-profile", authoirzation, updateProfile);
router.get("/verify-token", authoirzation, verifyToken);

module.exports = router;