import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
export class LocalD1 {
  constructor(filename=':memory:'){
    this.db=new DatabaseSync(filename);
    this.db.exec('CREATE TABLE IF NOT EXISTS _preview_migrations (name TEXT PRIMARY KEY)');
    for(const file of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()){
      if(this.db.prepare('SELECT name FROM _preview_migrations WHERE name = ?').get(file))continue;
      this.db.exec(readFileSync(`drizzle/${file}`,'utf8'));
      this.db.prepare('INSERT INTO _preview_migrations (name) VALUES (?)').run(file);
    }
  }
  prepare(sql){
    const statement=this.db.prepare(sql);let values=[];
    return {bind(...args){values=args;return this;},async first(){return statement.get(...values)||null;},async all(){return {results:statement.all(...values)};},async run(){return {meta:{changes:statement.run(...values).changes}};}};
  }
  async batch(statements){
    this.db.exec('BEGIN');
    try{const result=[];for(const statement of statements)result.push(await statement.run());this.db.exec('COMMIT');return result;}
    catch(error){this.db.exec('ROLLBACK');throw error;}
  }
  close(){this.db.close();}
}
