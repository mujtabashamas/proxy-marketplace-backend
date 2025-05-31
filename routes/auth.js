const express = require("express");
const {
  register,
  login,
  logout,
  forgotPassword,
  resetPassword,
  updatePassword,
  updateProfile,
  verifyToken
} = require("../controllers/auth.controller.js");

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/logout", logout);
router.post("/forgot-password", forgotPassword);
router.post("/reset-password", resetPassword);
router.patch("/update-password", updatePassword);
router.patch("/update-profile", updateProfile);
router.get("/verify-token", verifyToken);

module.exports = router;