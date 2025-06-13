const mongoose = require("mongoose");

const modemSchema = new mongoose.Schema(
  {
    imei: { type: String, unique: true },
    nick: String,
    modem_details: Object,
    net_details: Object,
    proxy_creds: Object,
    android: Object,
    result: Object,
    sourceServer: { type: mongoose.Schema.Types.ObjectId, ref: "Server" },
    digitalProducts: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "DigitalProduct",
      default: [],
    },
    isOnline: { type: Boolean, default: false },
    status: { type: String, default: "active" },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Modem", modemSchema);
