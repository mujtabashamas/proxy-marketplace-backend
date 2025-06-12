const CONSTANTS = require("../constants");
const cron = require("node-cron");

const syncAllServer = require("./tasks/sync-servers");
const syncSubscriptionEnd = require("./tasks/sync-subscription-end");

let serverSyncTaskRunning = false;

async function scheduleServerSyncTask() {
  // console.log("runnnnn on")
  if (!serverSyncTaskRunning) {
    serverSyncTaskRunning = true;
    await syncAllServer();
    serverSyncTaskRunning = false;
  }
}

// Schedule a job to run every 1 min
// cron.schedule('*/5 * * * *', scheduleServerSyncTask);
// scheduleServerSyncTask();

async function subscriptionEndTask() {
  await syncSubscriptionEnd();
}
