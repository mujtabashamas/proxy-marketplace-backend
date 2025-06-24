const userModel = require("../models/user.model");
const transferModel = require("../models/transfer.model");
const paymentModel = require("../models/payment.model");
const transactionModel = require("../models/transaction.model");
const {
  getNowPaymentsToken,
  getUserBalance,
} = require("../service/nowpayment.service");
const digitalProductModel = require("../models/digital.product.model");
const modemModel = require("../models/modem.model");
const serverModel = require("../models/server.model");
const productModel = require("../models/product.model");
const settingModel = require("../models/setting.model");
const ProxySDK = require("../proxy-sdk");
const SALT_ROUNDS = 10;

const getDigitalProducts = async (req, res) => {
  try {
    const { id: productId } = req.query;

    // If ID is provided, get a single product
    if (productId) {
      const product = await digitalProductModel.findById(productId);
      if (!product) {
        return res.status(404).json({
          message: "Digital product not found",
          data: null,
          error: true,
        });
      }

      return res.status(200).json({
        message: "Digital product fetched successfully",
        data: product,
        error: false,
      });
    }

    // Get all products without filters
    const products = await digitalProductModel
      .find({ archived: false })
      .sort({ createdAt: -1 })
      .populate("userId", "fullName email");

    return res.status(200).json({
      message: "Digital products fetched successfully",
      data: products,
      error: false,
    });
  } catch (error) {
    console.error("Error in digital product handler:", error);
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const createDigitalProducts = async (req, res) => {
  try {
    const body = req.body;

    // Basic validation
    const requiredFields = [
      "country",
      "carrier",
      "region",
      "ipAddress",
      "portHttp",
      "portSocks5",
      "username",
      "password",
      "proxyType",
      "price",
      "expirationDate",
      "portUID",
    ];

    const missingFields = requiredFields.filter(
      (field) => !body.hasOwnProperty(field)
    );

    if (missingFields.length > 0) {
      return res.status(400).json(
        {
          message: `Missing required fields: ${missingFields.join(", ")}`,
          data: null,
          error: true,
        },
        { status: 400 }
      );
    }

    // Validate proxyType enum
    if (!["mobile", "residential", "datacenter"].includes(body.proxyType)) {
      return res.status(400).json({
        message:
          "Invalid proxyType. Must be one of: mobile, residential, datacenter",
        data: null,
        error: true,
      });
    }

    // Set default values for fields that weren't provided
    const newProductData = {
      ...body,
      archived: false, // Always create non-archived
      status: body.status || "active", // Default to active
      createdAt: new Date(),
    };

    // Create the new product
    const newProduct = new digitalProductModel(newProductData);
    await newProduct.save();

    return res.status(201).json({
      message: "Digital product created successfully",
      data: newProduct,
      error: false,
    });
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const updateDigitalProducts = async (req, res) => {
  try {
    const { id, ...updates } = req.body;

    if (!id) {
      return res.status(400).json({
        message: "Product ID is required for update",
        data: null,
        error: true,
      });
    }

    // Don't allow updating archived status here (use dedicated endpoint)
    delete updates.archived;

    // Validate proxyType if it's being updated
    if (
      updates.proxyType &&
      !["mobile", "residential", "datacenter"].includes(updates.proxyType)
    ) {
      return res.status(400).json({
        message:
          "Invalid proxyType. Must be one of: mobile, residential, datacenter",
        data: null,
        error: true,
      });
    }

    // Validate status if it's being updated
    if (
      updates.status &&
      !["active", "expired", "suspended"].includes(updates.status)
    ) {
      return res.status(400).json({
        message: "Invalid status. Must be one of: active, expired, suspended",
        data: null,
        error: true,
      });
    }

    const updatedProduct = await digitalProductModel.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    if (!updatedProduct) {
      return res.status(404).json({
        message: "Digital product not found",
        data: null,
        error: true,
      });
    }

    return res.status(200).json({
      message: "Digital product updated successfully",
      data: updatedProduct,
      error: false,
    });
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const archiveDigitalProducts = async (req, res) => {
  try {
    const { id } = req.body;

    if (!id) {
      return res.status(400).json({
        message: "Product ID is required for archiving",
        data: null,
        error: true,
      });
    }

    // Dedicated endpoint to set archived to true
    const archivedProduct = await digitalProductModel.findByIdAndUpdate(
      id,
      { $set: { archived: true } },
      { new: true }
    );

    if (!archivedProduct) {
      return res.status(404).json({
        message: "Digital product not found",
        data: null,
        error: true,
      });
    }

    return res.status(200).json({
      message: "Digital product archived successfully",
      data: { id: id, archived: true },
      error: false,
    });
  } catch (error) {
    console.error("Error in digital product handler:", error);

    // Generic server error
    return res.status(500).json({
      message: "Internal Server Error",
      data: null,
      error: error.message || "Unknown error occurred",
    });
  }
};

const getProducts = async (req, res) => {
  try {
    let products = await productModel
      .find({})
      .populate("assignedServers")
      .sort({ createdAt: -1 });

    let availablePorts = 0;
    let totalPorts = 0;

    const assignedServers = products?.map(async (product) => {
      product.assignedServers?.map(async (serverId) => {
        const server = await serverModel
          .findById(serverId)
          .populate("digitalProducts");
        availablePorts += server?.digitalProducts?.filter(
          (product) =>
            product.isListed &&
            product.userId === null &&
            !product.isArchived &&
            product.isOnline
        ).length;
        product.availablePortsId = server?.digitalProducts
          .filter(
            (product) =>
              product.isListed &&
              product.userId === null &&
              !product.isArchived &&
              product.isOnline
          )
          .map((product) => product._id);
        totalPorts += server?.digitalProducts?.length;
        product.availablePorts = availablePorts;
        product.totalPorts = totalPorts;
        await product.save();
      });
    });

    await Promise.all(assignedServers);

    products = await productModel
      .find({})
      .populate("assignedServers")
      .sort({ createdAt: -1 });

    return res.json({
      data: products,
      error: false,
      message: "Products fetched successfully",
    });
  } catch (error) {
    console.error("Error fetching products:", error);
    return res
      .status(500)
      .json({ data: null, error: true, message: "Internal Server Error" });
  }
};

const createProduct = async (req, res) => {
  try {
    const body = req.body;

    let availablePorts = 0;
    let totalPorts = 0;

    if (!body.assignedServers || body.assignedServers.length === 0) {
      body.assignedServers = [];
    }

    if (body.assignedServers.length > 0) {
      const assignedServers = body.assignedServers.map(async (serverId) => {
        const server = await serverModel
          .findById(serverId)
          .populate("digitalProducts");

        availablePorts += server?.digitalProducts?.filter(
          (product) =>
            product.isListed &&
            product.userId === null &&
            !product.isArchived &&
            product.isOnline
        ).length;
        totalPorts += server?.digitalProducts?.length;
      });
      await Promise.all(assignedServers);
    }

    const product = await productModel.create({
      ...body,
      assignedServers: body.assignedServers || [],
      availablePorts,
      totalPorts,
    });

    if (body.assignedServers.length > 0) {
      await Promise.all(
        body.assignedServers.map(async (serverId) => {
          const server = await serverModel.findById(serverId);
          server.productId = product._id;
          await server.save();

          const digitalProducts = await digitalProductModel.find({
            serverId: serverId,
          });
          product.availablePortsId.push(
            ...digitalProducts
              .filter(
                (dp) =>
                  dp.isListed &&
                  dp.userId === null &&
                  !dp.isArchived &&
                  dp.isOnline
              )
              .map((dp) => dp._id)
          );
          await product.save();
          digitalProducts.forEach(async (digitalProduct) => {
            digitalProduct.prices = body.prices;
            digitalProduct.productId = product._id;
            await digitalProduct.save();
          });
        })
      );
    }

    return res.status(201).json({
      message: "Product created successfully",
      data: product,
      error: false,
    });
  } catch (error) {
    console.error("Error creating product:", error);
    return res
      .status(500)
      .json({ data: null, error: true, message: "Internal Server Error" });
  }
};

const getSingleProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const product = await productModel.findById(id).populate("assignedServers");

    if (!product) {
      return res
        .status(404)
        .json({ data: null, error: true, message: "Product not found" });
    }

    return res.json({
      message: "Product fetched successfully",
      data: product,
      error: false,
    });
  } catch (error) {
    console.error("Error fetching product:", error);
    return res
      .status(500)
      .json({ data: null, error: true, message: "Internal Server Error" });
  }
};

// const updateProduct = async (request, res) => {
//   try {
//     console.log("this is the request :", request.body);
//     const body = request.body;

//     const { id } = request.params;

//     let availablePorts = 0;
//     let totalPorts = 0;

//     const currentProduct = await productModel.findById(id);
//     // currentProduct.assignedServers.forEach(async (serverId) => {
//     //   const server = await serverModel.findById(serverId);
//     //   server.productId = null;
//     //   await server.save();
//     // });
//     // currentProduct.assignedServers = [];
//     // await currentProduct.save();

//     const assignedServers = body.assignedServers.map(async (serverId) => {
//       const server = await serverModel
//         .findById(serverId)
//         .populate("digitalProducts");
//       server.productId = id;

//       const digitalProducts = await digitalProductModel.find({
//         serverId: serverId,
//       });
//       for (const digitalProduct of digitalProducts) {
//         digitalProduct.prices = body.pricing;
//         digitalProduct.productId = id;
//         await digitalProduct.save();
//       }
//       availablePorts += server.digitalProducts.filter(
//         (product) =>
//           product.isListed && product.userId === null && !product.isArchived
//       ).length;
//       totalPorts += server.digitalProducts.length;
//       currentProduct.availablePortsId = server.digitalProducts
//         .filter(
//           (product) =>
//             product.isListed && product.userId === null && !product.isArchived
//         )
//         .map((product) => product._id);
//       await server.save();
//     });

//     await Promise.all(assignedServers);

//     if (currentProduct) {
//       currentProduct.pricing = body.pricing;
//       currentProduct.name = body.name;
//       currentProduct.country = body.country;
//       currentProduct.carrier = body.carrier;
//       currentProduct.assignedServers = body.assignedServers;
//       currentProduct.availablePorts = availablePorts;
//       currentProduct.totalPorts = totalPorts;
//       currentProduct.status = body.status;
//       currentProduct.updatedAt = new Date();
//       await currentProduct.save();
//     } else {
//       return res
//         .status(404)
//         .json({ data: null, error: true, message: "Error updating product" });
//     }

//     return res.json({
//       message: "Product updated successfully",
//       data: currentProduct,
//       error: false,
//     });
//   } catch (error) {
//     console.error("Error updating product:", error);
//     return res
//       .status(500)
//       .json({ data: null, error: true, message: "Internal Server Error" });
//   }
// };

const updateProduct = async (request, res) => {
  try {
    console.log("this is the request :", request.body);
    const body = request.body;
    const { id } = request.params;

    let availablePorts = 0;
    let totalPorts = 0;
    const availablePortsIds = [];

    // if (body.assignedServers.length === 0) {
    //   return res.status(400).json({
    //     data: null,
    //     error: true,
    //     message: "Product must have at least one server",
    //   });
    // }

    const currentProduct = await productModel
      .findById(id)
      .populate("assignedPorts.portId");
    if (!currentProduct) {
      return res.status(404).json({
        data: null,
        error: true,
        message: "Product not found",
      });
    }

    let assignedPortsServers = [];

    currentProduct.assignedPorts.forEach((port) => {
      assignedPortsServers.push(port.portId.map((p) => p.serverId));
    });

    // Convert ObjectIds to strings
    const portIds = assignedPortsServers.map((id) => id.toString());

    // Check if all portIds exist in assignedServers
    const allExist = portIds.map((id) => body.assignedServers.includes(id));
    console.log("allExist", allExist);

    if (allExist.length > 0 && !allExist.includes(true)) {
      return res.status(400).json({
        data: null,
        error: true,
        message: "Can not remove assigned ports server from product",
      });
    }

    if (body.assignedServers && body.assignedServers.length > 0) {
      const servers = await serverModel
        .find({ productId: id })
        .populate("digitalProducts");

      servers.forEach(async (server) => {
        server.productId = null;
        server.digitalProducts.forEach(async (digitalProduct) => {
          digitalProduct.productId = null;
          await digitalProduct.save();
        });
        await server.save();
      });

      // Process each server sequentially to avoid parallel saves
      for (const serverId of body.assignedServers) {
        const server = await serverModel
          .findById(serverId)
          .populate("digitalProducts");
        if (!server) continue;

        server.productId = id;
        await server.save();

        // Update digital products
        const digitalProducts = await digitalProductModel.find({
          serverId: serverId,
        });

        for (const digitalProduct of digitalProducts) {
          digitalProduct.prices = body.pricing;
          digitalProduct.productId = id;
          await digitalProduct.save();
        }

        // Calculate available ports
        const availableDigitalProducts = server.digitalProducts.filter(
          (product) =>
            product.isListed &&
            product.userId === null &&
            !product.isArchived &&
            product.isOnline
        );

        availablePorts += availableDigitalProducts.length;
        totalPorts += server.digitalProducts.length;
        availablePortsIds.push(...availableDigitalProducts.map((p) => p._id));
      }
    }
    // Update the product
    currentProduct.pricing = body.pricing;
    currentProduct.name = body.name;
    currentProduct.country = body.country;
    currentProduct.carrier = body.carrier;
    currentProduct.assignedServers = body.assignedServers || [];
    currentProduct.availablePorts = availablePorts;
    currentProduct.availablePortsId = availablePortsIds;
    currentProduct.totalPorts = totalPorts;
    currentProduct.status = body.status;
    currentProduct.updatedAt = new Date();

    await currentProduct.save();

    return res.json({
      message: "Product updated successfully",
      data: currentProduct,
      error: false,
    });
  } catch (error) {
    console.error("Error updating product:", error);
    return res.status(500).json({
      data: null,
      error: true,
      message: "Internal Server Error",
    });
  }
};

const deleteProduct = async (request, res) => {
  try {
    const { id } = request.params;

    const product = await productModel.findById(id);
    const servers = await serverModel.find({ productId: id });

    if (!product) {
      return res
        .status(404)
        .json({ data: null, error: true, message: "Product not found" });
    }

    if (product.assignedPorts.length > 0) {
      return res.status(400).json({
        data: null,
        error: true,
        message: "Product has assigned ports",
      });
    }

    for (const server of servers) {
      server.productId = null;
      await server.save();
    }

    await productModel.findByIdAndDelete(id);

    return res.json({
      data: null,
      error: false,
      message: "Product deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting product:", error);
    return res
      .status(500)
      .json({ data: null, error: true, message: "Internal Server Error" });
  }
};

module.exports = {
  getDigitalProducts,
  createDigitalProducts,
  updateDigitalProducts,
  archiveDigitalProducts,
  getProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getSingleProduct,
};
