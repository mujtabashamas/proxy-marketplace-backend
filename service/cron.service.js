const CONSTANTS = require("../constants");
const cron = require("node-cron");

const syncAllServer = require("./tasks/sync-servers");
const syncSubscriptionEnd = require("./tasks/sync-subscription-end");

let serverSyncTaskRunning = false;
let subscriptionSyncTaskRunning = false;

async function scheduleServerSyncTask() {
  // console.log("runnnnn on")
  if (!serverSyncTaskRunning) {
    serverSyncTaskRunning = true;
    await syncAllServer();
    serverSyncTaskRunning = false;
  }
}

async function scheduleSubscriptionSyncTask() {
  if (!subscriptionSyncTaskRunning) {
    subscriptionSyncTaskRunning = true;
    await syncSubscriptionEnd();
    subscriptionSyncTaskRunning = false;
  }
}

// Schedule a job to run every 5 min
// cron.schedule("*/5 * * * *", scheduleServerSyncTask);
// scheduleServerSyncTask();

// Schedule a job to run every 5 min
cron.schedule("*/5 * * * *", scheduleSubscriptionSyncTask);
scheduleSubscriptionSyncTask();
