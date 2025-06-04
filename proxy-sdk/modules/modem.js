const axios = require("axios");
const qs = require("qs");

// Helper function to normalize baseURL by removing trailing slashes
function normalizeBaseUrl(url) {
  // add http if not present
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    url = "http://" + url;
  }

  return url ? url.replace(/\/+$/, "") : url;
}

async function listModems(auth) {
  try {
    const baseURL = normalizeBaseUrl(auth.baseURL);
    const response = await axios.get(`${baseURL}/apix/show_status_json`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });

    return {
      message: "Modems list fetched successfully",
      data: response.data,
      error: null,
    };
  } catch (error) {
    console.error("Error listing modems:", error.message);
    return {
      message: "Unable to fetch modem list",
      data: null,
      error: error.message,
    };
  }
}

async function listActivePorts(auth) {
  try {
    const baseURL = normalizeBaseUrl(auth.baseURL);
    const res = await axios.get(`${baseURL}/apix/list_ports_json`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });
    return {
      message: "Active ports fetched successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error listing active ports:", error.message);
    return {
      message: "Unable to fetch active ports",
      data: null,
      error: error.message,
    };
  }
}

async function getModemStatus(auth, arg) {
  try {
    const baseURL = normalizeBaseUrl(auth.baseURL);
    const res = await axios.get(
      `${baseURL}/apix/show_single_status_json?arg=${arg}`,
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
      }
    );
    return {
      message: "Modem status fetched successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error getting modem status:", error.message);
    return {
      message: "Unable to fetch modem status",
      data: null,
      error: error.message,
    };
  }
}

async function resetIP(auth, imei) {
  try {
    console.log("resetIP", imei);
    const baseURL = normalizeBaseUrl(auth.baseURL);
    const endpoint = `${baseURL}/apix/reset_modem_by_imei?IMEI=${imei}`;
    const res = await axios.get(endpoint, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });

    return {
      message: "IP reset successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error resetting IP:", error.message);
    return {
      message: "Failed to reset IP",
      data: null,
      error: error.message,
    };
  }
}

async function rebootModem(auth, imei) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  if (!imei) {
    return {
      message: "IMEI is required",
      data: null,
      error: "Missing IMEI",
    };
  }

  try {
    const basicAuth = Buffer.from(`${auth.username}:${auth.password}`).toString(
      "base64"
    );

    const response = await axios.get(
      `${baseURL}/modem/reboot?imei=${encodeURIComponent(imei)}`,
      {
        headers: {
          Authorization: `Basic ${basicAuth}`,
          Accept: "application/json",
        },
        timeout: 160000,
      }
    );
    // const url = `${baseURL}/modem/reboot?imei=${encodeURIComponent(imei)}`;
    // // add timeout 160 1secs
    // const res = await axios.get(url, {
    //   auth: {
    //     username: auth.username,
    //     password: auth.password,
    //   },
    //   timeout: 160000,
    // });

    return {
      message: "Modem reboot triggered",
      data: response.data,
      error: null,
    };
  } catch (error) {
    console.log(error);
    console.error("Error rebooting modem:", error.message);

    // Special handling if it's a 302 redirect (job created)
    if (error.response && error.response.status === 302) {
      const jobUrl = error.response.headers.location;
      return {
        message: "Modem reboot started (redirected)",
        data: { jobUrl },
        error: null,
      };
    }

    return {
      message: "Failed to reboot modem",
      data: null,
      error: error.message,
    };
  }
}

async function getPortBandwidth(auth, portID, start = null, end = null) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    let res;
    if (start && end) {
      res = await axios.get(
        `${baseURL}/apix/get_counters_port?PORTID=${portID}&START=${start}&END=${end}`,
        {
          auth: {
            username: auth.username,
            password: auth.password,
          },
        }
      );
    } else {
      res = await axios.get(
        `${baseURL}/apix/bandwidth_report_json?arg=${portID}`,
        {
          auth: {
            username: auth.username,
            password: auth.password,
          },
        }
      );
    }
    return {
      message: "Port bandwidth fetched successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error getting port bandwidth:", error.message);
    return {
      message: "Failed to fetch port bandwidth",
      data: null,
      error: error.message,
    };
  }
}

async function getIPRotationLog(auth, arg) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.get(`${baseURL}/apix/get_rotation_log?arg=${arg}`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });
    return {
      message: "IP rotation log fetched successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error getting IP rotation log:", error.message);
    return {
      message: "Failed to fetch IP rotation log",
      data: null,
      error: error.message,
    };
  }
}

async function applyModemSettings(auth, imei) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.post(
      `${baseURL}/modem/settings`,
      `imei=${encodeURIComponent(imei)}`, // Send as form data
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );
    return {
      message: "Modem settings applied successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.log(error);
    return {
      message: "Failed to apply modem settings",
      data: null,
      error: error.message,
    };
  }
}

async function applyPortSettings(auth, portID) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.get(`${baseURL}/apix/apply_port?arg=${portID}`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });
    return {
      message: "Port settings applied successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.log(error);
    // console.error("Error applying port settings:", error.message);
    return {
      message: "Failed to apply port settings",
      data: null,
      error: error.message,
    };
  }
}

async function purgePort(auth, portID) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.get(`${baseURL}/apix/purge_port?arg=${portID}`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });
    return {
      message: "Port purged successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error purging port:", error.message);
    return {
      message: "Failed to purge port",
      data: null,
      error: error.message,
    };
  }
}

async function storePort(auth, portData) {
  const baseURL = normalizeBaseUrl(auth.baseURL);

  console.log("portData", portData);
  console.log("baseURL", baseURL);
  console.log("auth", auth);

  try {
    const res = await axios.post(
      `${baseURL}/crud/store_port`,
      qs.stringify({ data: JSON.stringify(portData) }),
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }
    );

    return {
      message: "Port stored successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error storing port:", error.message);
    console.log(error);
    return {
      message: "Failed to store port",
      data: null,
      error: error.message,
    };
  }
}

async function getTopHosts(auth, portID) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    if (!portID) {
      return {
        message: "Port ID is required",
        data: null,
        error: "Missing Port ID",
      };
    }

    const res = await axios.get(`${baseURL}/apix/top_hosts?arg=${portID}`, {
      auth: {
        username: auth.username,
        password: auth.password,
      },
    });

    return {
      message: "Top hosts fetched successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error getting top hosts:", error.message);
    return {
      message: "Failed to fetch top hosts",
      data: null,
      error: error.message,
    };
  }
}

async function resetPortBandwidth(auth, portID) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    if (!portID) {
      return {
        message: "Port ID is required",
        data: null,
        error: "Missing Port ID",
      };
    }

    const res = await axios.get(
      `${baseURL}/apix/bandwidth_reset_counter?arg=${portID}`,
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
      }
    );

    return {
      message: "Bandwidth stats reset successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error resetting bandwidth stats:", error.message);
    return {
      message: "Failed to reset bandwidth stats",
      data: null,
      error: error.message,
    };
  }
}

async function resetModemByUsb(auth, imei) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.get(
      `${baseURL}/apix/usb_reset_modem_json?arg=${imei}`,
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
      }
    );
    return {
      message: "Modem reset by USB successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error resetting modem by USB:", error.message);
    return {
      message: "Failed to reset modem by USB",
      data: null,
      error: error.message,
    };
  }
}

async function setRotationTime(auth, imei, name, rotationTime) {
  const baseURL = normalizeBaseUrl(auth.baseURL);
  try {
    const res = await axios.post(
      `${baseURL}/crud/store_modem`,
      qs.stringify({
        data: JSON.stringify({
          IMEI: imei,
          name: name,
          AUTO_IP_ROTATION: rotationTime,
        }),
      }),
      {
        auth: {
          username: auth.username,
          password: auth.password,
        },
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
      }
    );
    return {
      message: "Rotation time set successfully",
      data: res.data,
      error: null,
    };
  } catch (error) {
    console.error("Error setting rotation time:", error.message);
    return {
      message: "Failed to set rotation time",
      data: null,
      error: error.message,
    };
  }
}

module.exports = {
  listModems,
  listActivePorts,
  getModemStatus,
  resetIP,
  rebootModem,
  getPortBandwidth,
  getIPRotationLog,
  applyModemSettings,
  applyPortSettings,
  purgePort,
  storePort,
  getTopHosts,
  resetPortBandwidth,
  resetModemByUsb,
  setRotationTime,
};
