const axios = require("axios");
const CONSTANTS = require("../constants");

const NOW_PAYMENTS_EMAIL = process.env.NOW_PAYMENTS_EMAIL;
const NOW_PAYMENTS_PASSWORD = process.env.NOW_PAYMENTS_PASSWORD;
const NOW_PAYMENTS_BASE_URL = "https://api.nowpayments.io/v1";
const NOW_PAYMENTS_API_KEY = process.env.NOW_PAYMENTS_API_KEY;
const NOW_PAYMENT_PARTNER_ID = CONSTANTS.NOW_PAYMENT_PARTNER_ID;
const NOW_PAYMENTS_IPN_SECRET = CONSTANTS.NOW_PAYMENTS_IPN_SECRET;
const NOW_PAYMENTS_IPN_URL = CONSTANTS.NOW_PAYMENTS_IPN_URL;

const getNowPaymentsToken = async () => {
  try {
    const resp = await axios.post(`${NOW_PAYMENTS_BASE_URL}/auth`, {
      email: NOW_PAYMENTS_EMAIL,
      password: NOW_PAYMENTS_PASSWORD,
    });
    const token = resp?.data?.token;
    if (!token) {
      return { data: null, message: "Token not returned", error: true };
    }
    return { data: token, message: "Token fetched successfully", error: false };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to get token", error: true };
  }
};

const createSubPartnerAccount = async (user, token) => {
  try {
    const resp = await axios.post(
      `${NOW_PAYMENTS_BASE_URL}/sub-partner/balance`,
      {
        name: `${user.fullName.slice(0, 20)}_${user._id.toString().slice(-8)}`,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    const accountId = resp?.data?.result?.id;
    if (!accountId) {
      return { data: null, message: "Account ID not returned", error: true };
    }
    return { data: accountId, message: "Account created", error: false };
  } catch (error) {
    console.error(error?.response?.data || error?.message);
    return {
      data: null,
      message: "Failed to create sub-partner account",
      error: true,
    };
  }
};

const getUserBalance = async (id) => {
  try {
    const resp = await axios.get(
      `${NOW_PAYMENTS_BASE_URL}/sub-partner/balance/${id}`,
      {
        headers: {
          "x-api-key": NOW_PAYMENTS_API_KEY,
        },
      }
    );

    console.log(resp?.data);
    const userBalance = resp?.data?.result?.data?.balances || [];

    return { data: userBalance, message: "User balance fetched", error: false };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to get user balance", error: true };
  }
};

const createTransfer = async (user, token, price) => {
  try {
    console.log(NOW_PAYMENT_PARTNER_ID);
    const resp = await axios.post(
      `${NOW_PAYMENTS_BASE_URL}/sub-partner/transfer`,
      {
        currency: "usdtbsc",
        amount: Number(price),
        from_id: user.nowPaymentAccountId,
        to_id: NOW_PAYMENT_PARTNER_ID,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );

    console.log(resp?.data);

    const transferResp = resp?.data?.result;
    if (!transferResp) {
      return { data: null, message: "Transfer not created", error: true };
    }

    return { data: transferResp, message: "Transfer created", error: false };
  } catch (error) {
    console.error(error?.response?.data || error);
    return {
      data: null,
      message: "Failed to create transfer",
      error: error.response?.data,
    };
  }
};

const getTransferStatus = async (transferId, token) => {
  try {
    const resp = await axios.get(
      `https://api.nowpayments.io/v1/sub-partner/transfer/${transferId}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      }
    );
    const transferResp = resp?.data?.result;
    if (!transferResp) {
      return { data: null, message: "Transfer not found", error: true };
    }
    return { data: transferResp, message: "Transfer fetched", error: false };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to get transfer", error: true };
  }
};

const createPayment = async (user, token, price) => {
  try {
    const resp = await axios.post(
      `${NOW_PAYMENTS_BASE_URL}/sub-partner/payment`,
      {
        currency: "usdtbsc",
        amount: price,
        sub_partner_id: user.nowPaymentAccountId,
        is_fixed_rate: false,
        is_fee_paid_by_user: false,
        // ipn_callback_url: `${APP_URL}/webhook/payment`,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "x-api-key": NOW_PAYMENTS_API_KEY,
          "Content-Type": "application/json",
        },
      }
    );
    const paymentResp = resp?.data?.result;
    if (!paymentResp) {
      return { data: null, message: "Payment not created", error: true };
    }
    return { data: paymentResp, message: "Payment created", error: false };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to create payment", error: true };
  }
};

const writeOffFromSubPartner = async (
  { sub_partner_id, amount, currency = "usdtbsc" },
  token
) => {
  try {
    const resp = await axios.post(
      `${NOW_PAYMENTS_BASE_URL}/sub-partner/write-off`,
      {
        currency,
        amount,
        sub_partner_id,
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      }
    );
    const writeOffResp = resp?.data?.result;
    if (!writeOffResp) {
      return { data: null, message: "Write-off not successful", error: true };
    }
    return {
      data: writeOffResp,
      message: "Write-off successful",
      error: false,
    };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to write off funds", error: true };
  }
};

// Get payment status by payment_id
const getPaymentStatus = async (paymentId) => {
  try {
    const resp = await axios.get(
      `${NOW_PAYMENTS_BASE_URL}/payment/${paymentId}`,
      {
        headers: {
          "x-api-key": NOW_PAYMENTS_API_KEY,
        },
      }
    );
    const paymentStatus = resp?.data;
    if (!paymentStatus) {
      return { data: null, message: "Payment status not found", error: true };
    }
    return {
      data: paymentStatus,
      message: "Payment status fetched",
      error: false,
    };
  } catch (error) {
    console.error(error?.response?.data || error.message);
    return { data: null, message: "Failed to get payment status", error: true };
  }
};

const createDirectPayment = async (paymentData) => {
  try {
    const resp = await axios.post(
      `${NOW_PAYMENTS_BASE_URL}/payment`,
      {
        price_amount: paymentData.price_amount,
        price_currency: paymentData.price_currency || 'usd',
        // pay_amount: paymentData.pay_amount,
        pay_currency: paymentData.pay_currency || 'usdtbsc',
        ipn_callback_url: NOW_PAYMENTS_IPN_URL,
        // is_fixed_rate: paymentData.is_fixed_rate || false,
        is_fee_paid_by_user: true
      },
      {
        headers: {
          'x-api-key': NOW_PAYMENTS_API_KEY,
          'Content-Type': 'application/json',
          // ...(paymentData.origin_ip && { 'origin-ip': paymentData.origin_ip })
        }
      }
    );

    const payment = resp?.data;
    if (!payment) {
      return { data: null, message: 'Failed to create direct payment', error: true };
    }

    return { data: payment, message: 'Direct payment created', error: false };
  } catch (error) {
    console.error('Direct payment error:', error?.response?.data || error.message);
    return {
      data: null,
      message: error.response?.data?.message || 'Failed to create direct payment',
      error: error.response?.data || true
    };
  }
};

module.exports = {
  getNowPaymentsToken,
  createSubPartnerAccount,
  getUserBalance,
  createTransfer,
  getTransferStatus,
  createPayment,
  writeOffFromSubPartner,
  getPaymentStatus,
  createDirectPayment,
};

