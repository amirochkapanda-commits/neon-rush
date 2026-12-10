'use strict';
const express=require('express'),cors=require('cors'),helmet=require('helmet'),rateLimit=require('express-rate-limit');
const bcrypt=require('bcryptjs'),{Pool}=require('pg'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const app=express(),PORT=Number(process.env.PORT||10000),ORIGIN=(process.env.ONE_ORIGIN||'').replace(/\/$/,'');
const pool=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false},max:5,connectionTimeoutMillis:5000}):null;
app.set('trust proxy',1);
const COOKIE='one_session',RESEND=process.env.RESEND_API_KEY||'',FROM=process.env.EMAIL_FROM||'';
app.disable('x-powered-by');app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({origin:(o,cb)=>!o||o===ORIGIN?cb(null,true):cb(new Error('Origin not allowed')),credentials:true,methods:['GET','POST','PUT','DELETE','OPTIONS'],allowedHeaders:['Content-Type']}));
app.use(express.json({limit:'1mb',strict:true}));
const authLimit=rateLimit({windowMs:900000,limit:12,standardHeaders:'draft-7',legacyHeaders:false});
const syncLimit=rateLimit({windowMs:60000,limit:30,standardHeaders:'draft-7',legacyHeaders:false});
const fail=(r,s,e)=>r.status(s).json({ok:false,error:e});
function ready(r){if(!pool)return fail(r,503,'database_not_configured'),false;if(!ORIGIN)return fail(r,503,'origin_not_configured'),false;return true}
function origin(req,res,next){if(req.get('origin')!==ORIGIN)return fail(res,403,'origin_not_allowed');next()}
function cookie(req){const p=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='));return p?decodeURIComponent(p.slice(COOKIE.length+1)):''}
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const token=()=>crypto.randomBytes(32).toString('base64url');
function setCookie(res,t){res.setHeader('Set-Cookie',COOKIE+'='+encodeURIComponent(t)+'; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=1209600')}
function clearCookie(res){res.setHeader('Set-Cookie',COOKIE+'=; Path=/; HttpOnly; Secure; SameSite=None; Max-Age=0')}
function emailOf(x){if(typeof x!=='string')return '';const v=x.trim().toLowerCase();return v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)?v:''}
function passwordOk(x){return typeof x==='string'&&x.length>=12&&Buffer.byteLength(x,'utf8')<=72}
async function mail(to,subject,html){
 if(!RESEND||!FROM)throw Error('email_not_configured');
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+RESEND,'Content-Type':'application/json'},body:JSON.stringify({from:FROM,to:[to],subject,html})});
 if(!r.ok)throw Error('email_delivery_failed');
}
async function emailToken(uid,purpose,email){
 const t=token();await pool.query('DELETE FROM one_email_tokens WHERE user_id=$1 AND purpose=$2',[uid,purpose]);
 await pool.query('INSERT INTO one_email_tokens(id,user_id,token_hash,purpose,expires_at) VALUES($1,$2,$3,$4,NOW()+$5::interval)',
 [crypto.randomUUID(),uid,hash(t),purpose,purpose==='verify'?'24 hours':'30 minutes']);
 const url=ORIGIN+'/account.html?'+purpose+'='+encodeURIComponent(t);
 await mail(email,purpose==='verify'?'Verify your ONE email':'Reset your ONE password',
 '<p>Open this one-time link to continue:</p><p><a href="'+url+'">Continue to ONE</a></p><p>If you did not request this, ignore this message.</p>');
}
async function auth(req,res,next){
 if(!ready(res))return;const t=cookie(req);if(!t)return fail(res,401,'not_authenticated');
 try{const q=await pool.query('SELECT u.id,u.email,u.email_verified_at FROM one_sessions s JOIN one_users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()',[hash(t)]);
 if(!q.rowCount){clearCookie(res);return fail(res,401,'session_expired')}req.user=q.rows[0];next()}catch(e){next(e)}
}
function validData(d){
 if(!d||typeof d!=='object'||Array.isArray(d)||!d.days||typeof d.days!=='object'||Array.isArray(d.days))return false;
 const entries=Object.entries(d.days);if(entries.length>2000)return false;
 for(const [date,day] of entries){
  if(!/^\\d{4}-\\d{2}-\\d{2}$/.test(date)||!day||typeof day!=='object'||Array.isArray(day))return false;
  if(typeof day.main!=='string'||day.main.length>140||typeof day.reflection!=='string'||day.reflection.length>700)return false;
  if(typeof day.mainDone!=='boolean'||!Array.isArray(day.tasks)||!Array.isArray(day.steps)||day.tasks.length>100||day.steps.length>100)return false;
  for(const list of [day.tasks,day.steps])for(const item of list){if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.text!=='string'||item.text.length>100||typeof item.done!=='boolean')return false}
  if(day.focus!==undefined&&(!Number.isFinite(day.focus)||day.focus<0||day.focus>100000))return false;
  if(day.focusSessions!==undefined){if(!Array.isArray(day.focusSessions)||day.focusSessions.length>100)return false;for(const session of day.focusSessions){if(!session||!Number.isFinite(session.at)||!Number.isFinite(session.minutes)||session.minutes<1||session.minutes>120)return false}}
 }
 return true
}
app.get('/api/health',async(req,res)=>{let db=false;if(pool)try{await pool.query('SELECT 1');db=true}catch(_){}res.json({ok:true,database:db,email:!!(RESEND&&FROM),configured:db&&!!ORIGIN})});
app.post('/api/auth/register',authLimit,origin,async(req,res,next)=>{
 if(!ready(res))return;const email=emailOf(req.body&&req.body.email),pw=req.body&&req.body.password;
 if(!email||!passwordOk(pw))return fail(res,400,'invalid_email_or_password');if(!RESEND||!FROM)return fail(res,503,'email_not_configured');
 try{const id=crypto.randomUUID(),ph=await bcrypt.hash(pw,12);await pool.query('INSERT INTO one_users(id,email,password_hash) VALUES($1,$2,$3)',[id,email,ph]);
 try{await emailToken(id,'verify',email)}catch(e){await pool.query('DELETE FROM one_users WHERE id=$1',[id]);throw e}
 res.status(202).json({ok:true,message:'Verification instructions sent if registration can be completed.'})
 }catch(e){if(e.code==='23505')return res.status(202).json({ok:true,message:'If registration can be completed, a verification email has been sent.'});next(e)}
});
app.post('/api/auth/verify-email',authLimit,origin,async(req,res,next)=>{
 if(!ready(res))return;const t=req.body&&req.body.token;if(typeof t!=='string'||t.length<20)return fail(res,400,'invalid_or_expired_token');
 const c=await pool.connect();try{await c.query('BEGIN');const q=await c.query("SELECT user_id FROM one_email_tokens WHERE token_hash=$1 AND purpose='verify' AND expires_at>NOW() FOR UPDATE",[hash(t)]);
 if(!q.rowCount){await c.query('ROLLBACK');return fail(res,400,'invalid_or_expired_token')}
 await c.query('UPDATE one_users SET email_verified_at=NOW() WHERE id=$1',[q.rows[0].user_id]);await c.query('DELETE FROM one_email_tokens WHERE user_id=$1',[q.rows[0].user_id]);await c.query('COMMIT');res.json({ok:true})
 }catch(e){await c.query('ROLLBACK');next(e)}finally{c.release()}
});
app.post('/api/auth/login',authLimit,origin,async(req,res,next)=>{
 if(!ready(res))return;const email=emailOf(req.body&&req.body.email),pw=req.body&&req.body.password;if(!email||typeof pw!=='string')return fail(res,400,'invalid_credentials');
 try{const q=await pool.query('SELECT id,email,password_hash,email_verified_at FROM one_users WHERE email=$1',[email]),u=q.rows[0];
 if(!u||!(await bcrypt.compare(pw,u.password_hash)))return fail(res,401,'invalid_credentials');if(!u.email_verified_at)return fail(res,403,'email_not_verified');
 const t=token();await pool.query('INSERT INTO one_sessions(id,user_id,token_hash,expires_at) VALUES($1,$2,$3,NOW()+INTERVAL \'14 days\')',[crypto.randomUUID(),u.id,hash(t)]);setCookie(res,t);res.json({ok:true,user:{email:u.email}})
 }catch(e){next(e)}
});
app.post('/api/auth/logout',origin,async(req,res,next)=>{if(!ready(res))return;try{const t=cookie(req);if(t)await pool.query('DELETE FROM one_sessions WHERE token_hash=$1',[hash(t)]);clearCookie(res);res.json({ok:true})}catch(e){next(e)}});
app.get('/api/me',auth,(req,res)=>res.json({ok:true,user:{email:req.user.email}}));
app.post('/api/auth/recovery',authLimit,origin,async(req,res,next)=>{
 if(!ready(res))return;const email=emailOf(req.body&&req.body.email);if(!email)return fail(res,400,'invalid_email');if(!RESEND||!FROM)return fail(res,503,'email_not_configured');
 try{const q=await pool.query('SELECT id,email FROM one_users WHERE email=$1',[email]);if(q.rowCount)await emailToken(q.rows[0].id,'recover',q.rows[0].email);res.status(202).json({ok:true,message:'If the account exists, recovery instructions have been sent.'})}catch(e){next(e)}
});
app.post('/api/auth/reset-password',authLimit,origin,async(req,res,next)=>{
 if(!ready(res))return;const t=req.body&&req.body.token,pw=req.body&&req.body.password;if(typeof t!=='string'||t.length<20||!passwordOk(pw))return fail(res,400,'invalid_or_expired_token');
 const c=await pool.connect();try{await c.query('BEGIN');const q=await c.query("SELECT user_id FROM one_email_tokens WHERE token_hash=$1 AND purpose='recover' AND expires_at>NOW() FOR UPDATE",[hash(t)]);
 if(!q.rowCount){await c.query('ROLLBACK');return fail(res,400,'invalid_or_expired_token')}const uid=q.rows[0].user_id,ph=await bcrypt.hash(pw,12);
 await c.query('UPDATE one_users SET password_hash=$1 WHERE id=$2',[ph,uid]);await c.query('DELETE FROM one_email_tokens WHERE user_id=$1',[uid]);await c.query('DELETE FROM one_sessions WHERE user_id=$1',[uid]);await c.query('COMMIT');res.json({ok:true})
 }catch(e){await c.query('ROLLBACK');next(e)}finally{c.release()}
});
app.get('/api/sync',syncLimit,auth,async(req,res,next)=>{try{const q=await pool.query('SELECT id,schema_version,data,created_at FROM one_cloud_backups WHERE user_id=$1 ORDER BY created_at DESC LIMIT 1',[req.user.id]);res.json({ok:true,backup:q.rows[0]||null})}catch(e){next(e)}});
app.put('/api/sync',syncLimit,origin,auth,async(req,res,next)=>{
 const data=req.body&&req.body.data;if(!validData(data))return fail(res,400,'invalid_backup');
 const c=await pool.connect();try{await c.query('BEGIN');await c.query('INSERT INTO one_cloud_backups(id,user_id,schema_version,data) VALUES($1,$2,2,$3::jsonb)',[crypto.randomUUID(),req.user.id,JSON.stringify(data)]);
 await c.query('DELETE FROM one_cloud_backups WHERE user_id=$1 AND id NOT IN (SELECT id FROM one_cloud_backups WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10)',[req.user.id]);await c.query('COMMIT');res.json({ok:true})
 }catch(e){await c.query('ROLLBACK');next(e)}finally{c.release()}
});
app.get('/api/backups',syncLimit,auth,async(req,res,next)=>{try{const q=await pool.query('SELECT id,schema_version,created_at FROM one_cloud_backups WHERE user_id=$1 ORDER BY created_at DESC LIMIT 10',[req.user.id]);res.json({ok:true,backups:q.rows})}catch(e){next(e)}});
app.post('/api/backups/:id/restore',syncLimit,origin,auth,async(req,res,next)=>{try{const q=await pool.query('SELECT id,schema_version,data FROM one_cloud_backups WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);if(!q.rowCount)return fail(res,404,'backup_not_found');res.json({ok:true,backup:q.rows[0]})}catch(e){next(e)}});
app.delete('/api/account',authLimit,origin,auth,async(req,res,next)=>{
 const pw=req.body&&req.body.password;if(typeof pw!=='string')return fail(res,400,'password_required');
 try{const q=await pool.query('SELECT password_hash FROM one_users WHERE id=$1',[req.user.id]);if(!q.rowCount||!(await bcrypt.compare(pw,q.rows[0].password_hash)))return fail(res,401,'invalid_credentials');
 await pool.query('DELETE FROM one_users WHERE id=$1',[req.user.id]);clearCookie(res);res.json({ok:true})
 }catch(e){next(e)}
});
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);const s=err&&err.message==='Origin not allowed'?403:500;res.status(s).json({ok:false,error:s===403?'origin_not_allowed':'server_error'})});
async function start(){if(pool){await pool.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'))}app.listen(PORT,'0.0.0.0',()=>process.stdout.write('ONE API listening on '+PORT+'\n'))}
start().catch(e=>{process.stderr.write('ONE API startup failed: '+e.message+'\n');process.exit(1)});
