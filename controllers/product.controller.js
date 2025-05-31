const jwt = require("jsonwebtoken");
const Product = require("../models/product.model.js");
const User = require("../models/user.model.js");


const authenticateUser = async (req, res) => {
  try {
    const auth_token = req.cookies.auth_token;

    if (!auth_token) {
      return res.status(401).json({
        message: "Unauthorized: Missing token",
        data: null,
        error: true,
      });
    }

    const decoded = jwt.verify(auth_token, process.env.JWT_SECRET);
    if (!decoded?.userId) {
      return res.status(401).json({
        message: "Unauthorized: Invalid token",
        data: null,
        error: true,
      });
    }

    const user = await User.findById(decoded.userId);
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

    const products = await Product.find({ status: "active" }).populate("assignedServers");

    const assignedModemIds = new Set((user.assignedModems || []).map(m => m.toString()));

    const allProducts = [];

    for (const product of products) {
      let availableModemsList = [];

      for (const server of product.assignedServers) {
        const filtered = server.modems.filter(modem => {
          const modemId = modem._id?.toString() || modem.toString();
          return !assignedModemIds.has(modemId);
        });
        availableModemsList.push(...filtered);
      }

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
  getProducts
}