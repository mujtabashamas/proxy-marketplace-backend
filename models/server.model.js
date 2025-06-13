const mongoose = require("mongoose");

const serverSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    url: { type: String, required: true, unique: true },
    nickname: { type: String },
    username: { type: String, required: true },
    password: { type: String, required: true },
    status: {
      type: String,
      enum: ["Pending", "Processing", "Completed", "Failed", "Review"],
      default: "Pending",
    },
    failedReason: { type: String },
    ipAddress: { type: String },
    location: { type: String },
    provider: { type: String },
    capacity: { type: Number },
    notes: { type: String },
    lastPing: { type: Date },
    result: { type: Object },

    isOnline: { type: Boolean },
    settings: {
      type: Object,
      default: {
        uploadSpeed: 0,
        downloadSpeed: 0,
        quotaType: "daily",
        bw_quota: 0,
      },
    },
    modems: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Modem",
      },
    ],
    digitalProducts: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "DigitalProduct",
      },
    ],
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Server", serverSchema);
