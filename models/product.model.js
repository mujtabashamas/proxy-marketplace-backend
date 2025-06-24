const mongoose = require("mongoose");
const { Schema } = mongoose;

const ProductSchema = new Schema({
  name: {
    type: String,
    required: true,
  },
  country: {
    type: String,
    required: true,
  },
  carrier: {
    type: String,
    required: true,
  },
  pricing: {
    daily: { type: Number, required: true },
    weekly: { type: Number, required: true },
    monthly: { type: Number, required: true },
  },
  assignedServers: [
    {
      type: Schema.Types.ObjectId,
      ref: "Server",
      required: true,
    },
  ],
  totalPorts: {
    type: Number,
    required: true,
    default: 0,
  },
  availablePorts: {
    type: Number,
    required: true,
    default: 0,
  },
  availablePortsId: {
    type: [Schema.Types.ObjectId],
    ref: "DigitalProduct",
    default: [],
  },
  assignedPorts: [
    {
      userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
      price: { type: Number, required: true },
      tenure: {
        type: String,
        required: true,
      },
      portId: [
        {
          type: Schema.Types.ObjectId,
          ref: "DigitalProduct",
          required: true,
        },
      ],
    },
  ],
  status: {
    type: String,
    enum: ["active", "hidden"],
    default: "active",
  },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

module.exports = mongoose.model("Product", ProductSchema);
