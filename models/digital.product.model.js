const mongoose = require("mongoose");
const { Schema } = mongoose;

const DigitalProductSchema = new Schema({
  portUID: { type: String, required: true },
  userId: { type: Schema.Types.ObjectId, ref: "User", default: null }, // null = unassigned
  modemId: { type: Schema.Types.ObjectId, ref: "Modem", default: null },
  serverId: { type: Schema.Types.ObjectId, ref: "Server", default: null },
  portName: { type: String },
  // country: { type: String, default: "USA" }, // USA, UK, etc.
  carrier: { type: String }, // T-Mobile, EE, etc.
  // region: { type: String, default: "California" }, // State or city
  ipAddress: { type: String }, // IP or URL (e.g., example.com)
  portHttp: { type: Number, required: true }, // HTTP port (8xxx)
  portSocks5: { type: Number, required: true }, // SOCKS5 port (5xxx)
  username: { type: String, required: true },
  password: { type: String, required: true },
  proxyType: {
    type: String,
    enum: ["mobile", "residential", "datacenter"],
  }, // Type of proxy
  portID: { type: String },
  prices: {
    daily: { type: Number, default: 5 },
    weekly: { type: Number, default: 30 },
    monthly: { type: Number, default: 90 },
  }, // Pricing options in USD
  rotationEnabled: { type: Boolean, default: false },
  rotationIntervalMinutes: { type: Number, default: 0 }, // minutes
  expirationDate: { type: Date, default: null },
  expiry: { type: Date, default: null },
  bandwidthlimin: { type: Number, default: 0 }, // MB
  bandwidthlimout: { type: Number, default: 0 }, // MB
  bw_quota: { type: Number, default: 0 }, // MB
  ipWhitelist: [{ type: String }], // list of whitelisted IPs
  status: {
    type: String,
    default: "active",
  },
  isOnline: { type: Boolean, default: false },
  ipResetTime: { type: Date, default: null },
  result: {
    type: Object,
    default: {},
  },
  quotaType: {
    type: String,
    enum: ["daily", "monthly", "lifetime"],
    default: "daily",
  },
  productId: { type: Schema.Types.ObjectId, ref: "Product", default: null },
  isArchived: { type: Boolean, default: false },
  isListed: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
  OS: { type: String, default: "" },
});

module.exports = mongoose.model("DigitalProduct", DigitalProductSchema);
