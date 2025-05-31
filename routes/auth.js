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
const authenticate = require("../middlewares/authoirzation");
const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.patch("/update-password", authenticate, updatePassword);
router.patch("/update-profile", authenticate, updateProfile);
router.get("/verify-token", authenticate, verifyToken);

module.exports = router;