const {loadConfig}=require('../src/platform/config');const {createDatabase}=require('../src/platform/database');
(async()=>{const config=loadConfig(),db=createDatabase(config);if(!db)throw new Error('DATABASE_URL is required');await db.migrate();console.log('Database migrations applied');await db.close()})().catch(error=>{console.error(error.message);process.exit(1)});
