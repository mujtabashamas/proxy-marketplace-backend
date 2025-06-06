const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const dotenv = require("dotenv");
const mongoConnect = require("./service/mongoConnect.js");
var logger = require('morgan')

const authRoute = require("./routes/auth.js");
const proxiesRoute = require("./routes/proxies.js");
const productsRoute = require("./routes/products.js");
const adminRoute = require("./routes/admin.js");
const billingRoute = require("./routes/billing.js");
const userRoute = require("./routes/user.js");
const cronRoute = require("./routes/cron.js");

const settings = require("./models/setting.model");

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3001;

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || "http://localhost:3000",
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());
app.use(logger('dev'));

app.get("/", (req, res) => {
  res.send("Hello World!");
});

app.get("/api", (req, res) => {
  res.json({
    status: "success",
    message: "Server is running",
  });
});

mongoConnect()
  .then(async () => {
    console.log("✅ MongoDB Connected");

    await settings.updateOne({
      $set: {
        syncAll: false,
      },
    });

    require("./service/cron.service");

    app.use("/api/auth", authRoute);
    app.use("/api/proxies", proxiesRoute);
    app.use("/api/products", productsRoute);
    app.use("/api/admin", adminRoute);
    app.use("/api/billing", billingRoute);
    app.use("/api/user", userRoute);
    app.use("/api/cron", cronRoute);

    app.listen(PORT, () => {
      console.log(`🚀 Server running at http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error("❌ Failed to connect to MongoDB:", err.message);
    process.exit(1);
  });
