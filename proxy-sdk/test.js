const ProxySDK = require("./index.js");

const auth = {
  baseURL: "http://203.0.113.1:38080",
  username: "proxy",
  password: "proxy",
};

(async () => {
  try {
    // ✅ List all modems
    // const modems = await ProxySDK.listModems();
    // console.log("\nModems:", JSON.stringify(modems, null, 2));
    // // ✅ List all active ports
    // const ports = await ProxySDK.listActivePorts();
    // console.log("\nActive Ports:", JSON.stringify(ports, null, 2));
    // // ✅ Get modem status (by nickname)
    // const status = await ProxySDK.getModemStatus("351561160393498");
    // console.log("\nModem Status:", JSON.stringify(status, null, 2));
    // // ✅ Reset modem IP (by IMEI or nickname)
   
    // const reset = await ProxySDK.resetIP(auth, imei);
    // console.log("\nReset IP Result:", JSON.stringify(reset, null, 2));
    // ✅ Reboot modem (by NICK)
    // const imei = "351561160393498";
    // const reboot = await ProxySDK.rebootModem(imei);
    // console.log("\nReboot Result:", JSON.stringify(reboot, null, 2));
    // Bandwidth report
    // const bandwidth = await ProxySDK.getPortBandwidth("portbHDHBklk");
    // console.log("\nBandwidth:", bandwidth);
    // Rotation log
    // const rotations = await ProxySDK.getIPRotationLog(auth, imei);
    // console.log("\nIP Rotation Log:", rotations);
    // Apply modem settings
    const imei = "351640466767264";
    const name = "random1024";
    const rotationTime = 1;
    const auth = {
      baseURL: "http://203.0.113.1:38080",
      username: "proxy",
      password: "proxy",
    };  
    const setRotationTime = await ProxySDK.setRotationTime(auth, imei,name, rotationTime);
    console.log("\nSet Rotation Time:", setRotationTime);
    const applyModem = await ProxySDK.applyModemSettings(auth, imei);
    console.log("\nApply Modem Settings:", applyModem);
    // Apply port settings
    // const applyPort = await ProxySDK.applyPortSettings("portbHDHBklk");
    // console.log("\nApply Port Settings:", applyPort);
    // Purge port
    // const purge = await ProxySDK.purgePort("portTest1234");
    // console.log("\nPurge Port:", purge);
    // Store port object
    // const data = {
    //   portID: "newport113",
    //   IMEI: "351561160393498",
    //   portName: "TestPort321",
    //   http_port: 8222,
    //   socks_port: 5850,
    //   proxy_login: "demo",
    //   proxy_password: "REDACTED",
    // };
    // const storeRes = await ProxySDK.storePort(data);
    // console.log("\nStore Port:", storeRes);
    // const applyPort = await ProxySDK.applyPortSettings("newport113");
    // console.log("\nApply Port Settings:", applyPort);
    // Get top hosts
    // const topHosts = await ProxySDK.getTopHosts("portTest1234");
    // console.log("\nTop Hosts:", topHosts);
  } catch (err) {
    console.error("❌ Error:", err);
  }
})();
