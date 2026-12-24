const fs=require('node:fs');
module.exports=(p)=>new File([fs.readFileSync(p)],p.split('/').pop());
