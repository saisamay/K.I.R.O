'use strict';
const {onRequest}=require('firebase-functions/v2/https');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore}=require('firebase-admin/firestore');
const {createHandler}=require('./handler.cjs');
const {createStarterFactory}=require('./verified-starter-bootstrap.cjs');
const app=initializeApp();
exports.api=onRequest({maxInstances:4,concurrency:20,timeoutSeconds:30,region:'asia-south1'},createHandler({db:getFirestore(app),auth:getAuth(app),verifiedFactory:createStarterFactory()}));
