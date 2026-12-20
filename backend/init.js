import { openDatabase } from './database.js';
const db = openDatabase();
console.log('Database initialized. Tables:', db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('users','tasks') ORDER BY name").all().map(x => x.name).join(', '));
db.close();
