const express = require("express");
const { getProducts } = require("../controllers/product.controller.js");
const authoirzation = require("../middlewares/authorization");

const router = express.Router();

router.get("/", authoirzation, getProducts);

module.exports = router;