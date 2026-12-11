'use strict';
// These archives end up on the live site, so their content is pinned, not only their version number.
const fs=require('node:fs'),crypto=require('node:crypto');
const PINS={
 'pdfjs-dist@6.5.438':'sha512-vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==',
 'tesseract.js@6.0.1':'sha512-/sPvMvrCtgxnNRCjbTYbr7BRu0yfWDsMZQ2a/T5aN/L1t8wUQN6tTWv6p6FwzpoEBA0jrN2UD2SX4QQFRdoDbA==',
 'tesseract.js-core@6.0.0':'sha512-1Qncm/9oKM7xgrQXZXNB+NRh19qiXGhxlrR8EwFbK5SaUbPZnS5OMtP/ghtqfd23hsr1ZvZbZjeuAGcMxd/ooA=='
};
function verify(name,file){const got='sha512-'+crypto.createHash('sha512').update(fs.readFileSync(file)).digest('base64');if(!PINS[name]||got!==PINS[name])throw Error('Npm csomag ellenorzoosszege elter: '+name);}
module.exports={PINS,verify};
