const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
    digitalProductId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DigitalProduct",
    },
    type: {
      type: String,
      enum: ["purchase", "extend", "Credit Added", "Credit Removed", "Refund"],
      required: true,
    },
    amount: { type: Number, required: true },
    currency: { type: String, default: "USD" },
    duration: { type: String },
    status: {
      type: String,
      enum: ["success", "failed", "pending"],
      default: "success",
    },
    assignedPort: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "DigitalProduct",
    },
    serverId: { type: mongoose.Schema.Types.ObjectId, ref: "Server" },
    meta: { type: Object },
    notes: { type: String },
  },
  { timestamps: true }
);


module.exports = mongoose.model("Transaction", transactionSchema);