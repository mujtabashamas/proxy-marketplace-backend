const jwt = require("jsonwebtoken");
const Product = require("../models/product.model.js");
const digitalProductModel = require("../models/digital.product.model.js");
const User = require("../models/user.model.js");

const authenticateUser = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(404).json({
        message: "User not found",
        data: null,
        error: true,
      });
    }

    return user;
  } catch (error) {
    return res.status(401).json({
      message: "Authentication failed",
      data: null,
      error: true,
    });
  }
};

const getProducts = async (req, res) => {
  const user = await authenticateUser(req, res);
  if (!user || user.error) return; // Error response already sent in authenticateUser

  try {
    const products = await Product.find({ status: "active" }).populate(
      "assignedServers"
    );

    // const assignedModemIds = new Set(
    //   (user.assignedModems || []).map((m) => m.toString())
    // );

    const allProducts = [];

    // First, get all unique port IDs from all products
    const allPortIds = [
      ...new Set(products.flatMap((p) => p.availablePortsId)),
    ];

    // Fetch all ports with their modem data in a single query
    const ports = await digitalProductModel
      .find({ _id: { $in: allPortIds } })
      .populate("modemId")
      .lean();

    // Create a map of portId to modemId for quick lookup
    const portToModemMap = new Map(
      ports.map((port) => [port._id.toString(), port.modemId._id])
    );

    // Process each product
    for (const product of products) {
      // Use a Set to automatically handle deduplication
      const uniqueModemIds = new Set();

      for (const portId of product.availablePortsId) {
        const modemId = portToModemMap.get(portId.toString());
        if (modemId) {
          uniqueModemIds.add(modemId.toString());
        }
      }

      const availableModemsList = Array.from(uniqueModemIds);

      console.log("availableModemsList", availableModemsList);

      allProducts.push({
        product,
        availableModems: availableModemsList.length,
        availableModemsList,
      });
    }

    return res.status(200).json({
      message: "Products fetched successfully",
      data: allProducts,
      error: false,
    });
  } catch (error) {
    return res.status(500).json({
      message: error.message,
      data: null,
      error: true,
    });
  }
};

module.exports = {
  getProducts,
};
