const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  fullName: { type: String, required: true },
  avatarUrl: { type: String, default: null },
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  resetCode: { type: String, default: null },
  resetCodeExpiry: { type: Date, default: null },
  nowPaymentAccountId: { type: String, default: null },
  isSubscribed: { type: Boolean, default: false },
  subscriptionExpiryDate: { type: Date, default: null },
  balance: { type: Number, default: 0 },
  package: { type: Object, default: null },
  status: { type: String, default: "active" },
  role: { type: String, default: "user" },
  paymentId: { type: mongoose.Schema.Types.ObjectId, ref: "Payment", default: null },
  transferId: { type: mongoose.Schema.Types.ObjectId, ref: "Transfer", default: null },
  isAdmin: { type: Boolean, default: false },
  digitalProducts: [{ type: mongoose.Schema.Types.ObjectId, ref: "DigitalProduct" }],
  assignedModems: [{ type: mongoose.Schema.Types.ObjectId, ref: "Modem", default: null }],
}, { timestamps: true });


module.exports = mongoose.model("User", userSchema);
