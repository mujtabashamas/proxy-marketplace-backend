const mongoose = require("mongoose");

const settingSchema = new mongoose.Schema(
  {
    syncAll: { type: Boolean, default: false },
    // pricing: {
    //   daily: { type: Number, default: 5 },
    //   weekly: { type: Number, default: 30 },
    //   monthly: { type: Number, default: 90 },
    // },
    defaultSettings: {
      uploadLimit: { type: Number, default: 5 },
      downloadLimit: { type: Number, default: 5 },
      quota: { type: Number, default: 10 },
      quotaType: {
        type: String,
        enum: ["daily", "monthly", "lifetime"],
        default: "daily",
      },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Setting", settingSchema);
