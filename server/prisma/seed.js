import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });
dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env.local'), override: false });
if (!process.env.DATABASE_URL) {
  console.error('Seed stopped: set DATABASE_URL to your rotated Neon pooled connection string in the project-root .env.');
  process.exit(1);
}
if (process.env.DATABASE_URL?.startsWith('postgres://') || process.env.DATABASE_URL?.startsWith('postgresql://')) {
  const runtimeUrl = new URL(process.env.DATABASE_URL);
  if (!runtimeUrl.searchParams.has('sslmode')) runtimeUrl.searchParams.set('sslmode', 'require');
  process.env.DATABASE_URL = runtimeUrl.toString();
}
import { PrismaClient } from '@prisma/client';
const prisma = new PrismaClient();
const state = { innings:1, inningsId:1, legalBalls:0, runs:0, wickets:0, target:null, battingTeam:'Metro Strikers', bowlingTeam:'Harbour Hawks', batters:['Rohan Mehta','Dev Patel'], lineup:['Rohan Mehta','Dev Patel','Ishan Kapoor','Arjun Rao'], batterIndex:0, bowlers:['Kabir Singh','Amir Shah','Noah Reed'], bowlerId:'Kabir Singh', bowlerIndex:0, striker:0, partnership:0, cycle:1 };
try { await prisma.$queryRaw`SELECT 1`; } catch (error) { console.error(`Seed stopped: Neon connection failed (${error.errorCode || error.code || error.name}). Check rotated DATABASE_URL and network access.`); await prisma.$disconnect(); process.exit(1); }
try {
  for (const [id,name,shortName,players] of [['metro','Metro Strikers','MTS',['Rohan Mehta','Dev Patel','Ishan Kapoor','Arjun Rao']],['harbour','Harbour Hawks','HBH',['Amir Shah','Noah Reed','Liam Jones','Kabir Singh']]]) {
    await prisma.team.upsert({where:{id},update:{},create:{id,name,shortName,players:{create:players.map((name,i)=>({id:`${id}-${i+1}`,name}))}}});
  }
  await prisma.match.upsert({ where:{id:'demo'}, update:{}, create:{id:'demo',homeTeamId:'metro',awayTeamId:'harbour',state} });
  console.log('Demo match seeded.');
} catch(error) {
  console.error(`Seed stopped: Neon schema or connection unavailable (${error.errorCode || error.code || error.name}). Run npm run db:migrate first; verify Neon URLs if migration already succeeded.`);
  process.exitCode=1;
} finally { await prisma.$disconnect(); }
