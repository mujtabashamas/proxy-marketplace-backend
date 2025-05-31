const express = require("express");
const router = express.Router();

const {
    getAnalytics, 
    getDigitalProducts, 
    createDigitalProducts, 
    updateDigitalProducts, 
    archiveDigitalProducts,
    getUsersBalance, 
    updateUserBalance,
    getModem, deleteModem, resetByUsb, rebootModem,
    archieveModem, applySettings, getPayment,
    getPortInfo, createPort, deletePort, resetIP,
    assignPorts, getAssignPorts, archievePort,
    getProducts, createProduct,
    getSingleProduct, updateProduct, deleteProduct,
    getServers, createServer, updateServer, deleteServer,
    getUnassignedServers, syncAllServers, createServerPort,
    getSetting, updateSetting,
    getTransactions, getTransfer,
    getUsers, updateUser, createUser, deleteUser
} = require('../controllers/admin.controller.js');

router.get('/analytics', getAnalytics);

router.get('/digital-product', getDigitalProducts);
router.post('/digital-product', createDigitalProducts);
router.put('/digital-product', updateDigitalProducts);
router.patch('/digital-product', archiveDigitalProducts);

router.get('/get-users-balance', getUsersBalance);
router.post('/get-users-balance', updateUserBalance);

router.get('/modem', getModem);
router.delete('/modem', deleteModem);
router.post('/modem/reset-by-usb', resetByUsb);
router.post('/modem/reboot', rebootModem);
router.post('/modem/archieve', archieveModem);
router.post('/modem/apply-settings', applySettings);

router.get('/payment', getPayment);

router.get('/port', getPortInfo);
router.post('/port', createPort);
router.delete('/port', deletePort);
router.post('/port/reset-ip', resetIP)
router.post('/port/assign', assignPorts);
router.get('/port/assign', getAssignPorts);
router.post('/port/archieve', archievePort);

router.post('/product', createProduct);
router.get('/product', getProducts);
router.get('/product/:id', getSingleProduct);
router.post('/product/:id', updateProduct);
router.delete('/product/:id', deleteProduct);

router.get('/server', getServers);
router.post('/server', createServer);
router.put('/server', updateServer);
router.delete('/server', deleteServer);
router.get('/server/unassigned-servers', getUnassignedServers);
router.get('/server/sync-all', syncAllServers);
router.post('/server/ports', createServerPort);

router.get('/setting', getSetting);
router.patch('/setting', updateSetting);

router.get('/transaction', getTransactions);

router.get('/transfer', getTransfer);

router.get('/user', getUsers)
router.post('/user', createUser)
router.put('/user', updateUser)
router.delete('/user', deleteUser)

module.exports = router;