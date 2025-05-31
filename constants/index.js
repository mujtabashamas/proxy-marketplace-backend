const dotenv = require("dotenv");
dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET;
const MONGODB_URI = process.env.MONGODB_URI;

const NOW_PAYMENTS_API_KEY = process.env.NOW_PAYMENTS_API_KEY;
const NOW_PAYMENTS_EMAIL = process.env.NOW_PAYMENTS_EMAIL;
const NOW_PAYMENTS_PASSWORD = process.env.NOW_PAYMENTS_PASSWORD;
const NOW_PAYMENTS_IPN_SECRET = process.env.NOW_PAYMENTS_IPN_SECRET;
const NOW_PAYMENTS_IPN_URL = process.env.NOW_PAYMENTS_IPN_URL;

module.exports = {
  JWT_SECRET,
  MONGODB_URI,
  NOW_PAYMENTS_API_KEY,
  NOW_PAYMENTS_EMAIL,
  NOW_PAYMENTS_PASSWORD,
  NOW_PAYMENTS_IPN_SECRET,
  NOW_PAYMENTS_IPN_URL,
};