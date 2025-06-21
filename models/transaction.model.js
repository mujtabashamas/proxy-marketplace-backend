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
    // digitalProductId: {
    //   type: mongoose.Schema.Types.ObjectId,
    //   ref: "DigitalProduct",
    // },
    type: {
      type: String,
      required: true,
    },
    adjustmentType: {
      type: String,
      default: "",
    },
    amount: { type: Number, required: true },
    currency: { type: String, default: "USD" },
    duration: { type: String },
    status: {
      type: String,
      enum: ["success", "failed", "pending"],
      default: "success",
    },
    assignedPort: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "DigitalProduct",
      },
    ],
    serverId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Server",
      },
    ],
    meta: { type: Object, default: {} },
    notes: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Transaction", transactionSchema);
